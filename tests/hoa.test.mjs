import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import jsQR from 'jsqr';

const origin = process.env.TEST_ORIGIN;
const get = (p) => fetch(origin + p);
async function guard() {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  assert.ok((await get('/api/zones/SARY-076')).headers.get('x-test-run'));
  assert.equal((await (await get('/api/hoa')).json()).demo, true);
}
const send = async (command, file, court = 'ESIL-042') => {
  const body = new FormData();
  body.set('command', JSON.stringify(command));
  if (file) body.set('document', new Blob([file], { type: 'application/pdf' }), 'act.pdf');
  return fetch(origin + '/api/hoa?court=' + court, {
    method: 'POST',
    body,
    headers: { 'x-qalacheck': 'hoa' },
  });
};
async function doc(type, id, court = 'ESIL-042', lang = 'ru') {
  const r = await get('/api/hoa/document?' + new URLSearchParams({ court, type, id, lang }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-disposition'), /^attachment/);
  return Buffer.from(await r.arrayBuffer());
}
test('manager access, new polygon, resident visibility and status log', { skip: !origin }, async () => {
  await guard();
  assert.equal((await get('/api/hoa?court=OTHER')).status, 403);
  assert.equal((await send({ kind: 'review', action: 'confirm', number: 2 })).status, 403);
  const zone = {
    short_code: 'QA-113',
    name_ru: 'Пешеходная дорожка',
    name_kk: 'Жаяу жол',
    category: 'path',
    geom: {
      type: 'Polygon',
      coordinates: [
        [
          [71.427, 51.116],
          [71.4275, 51.116],
          [71.4275, 51.1164],
          [71.427, 51.1164],
          [71.427, 51.116],
        ],
      ],
    },
  };
  const create = { kind: 'zone', zone, create: true };
  const [a, b, c, d] = zone.geom.coordinates[0];
  const invalidZone = { ...zone, geom: { type: 'Polygon', coordinates: [[a, c, b, d, a]] } };
  assert.equal((await send({ ...create, zone: invalidZone })).status, 400);
  assert.equal((await send(create)).status, 200);
  assert.equal((await send(create)).status, 409);
  assert.equal(
    (await send({ ...create, create: false, zone: { ...zone, name_ru: 'Дорожка' } })).status,
    200,
  );
  const card = await (await get('/api/zones/QA-113')).json();
  assert.equal(card.name_ru, 'Дорожка');
  const map = await (await get('/api/map/viewport?bbox=71.4269,51.1159,71.428,51.1166')).json();
  assert.equal(map.zones[0].short_code, 'QA-113');
  for (const action of ['request', 'start', 'resolve']) {
    assert.equal((await send({ kind: 'review', action, number: 1 })).status, 200);
  }
  const original = await (await get('/api/zones/ESIL-042')).json();
  assert.equal(original.issues[0].status, 'resolved');
  assert.equal(original.issues[0].events.at(-1).actor_role, 'hoa_manager');
  assert.equal((await (await get('/api/zones/ESIL-042?nearby')).json()).length, 0);
});
test(
  'printable signs, protected PDF act, claim with embedded evidence',
  { skip: !origin },
  async () => {
    await guard();
    const pdf = await doc('pdf', 'ESIL-042');
    const sign = await PDFDocument.load(pdf);
    assert.equal(sign.getPageCount(), 1);
    assert.equal(Math.round(sign.getPage(0).getHeight()), 842);
    await writeFile('.next/qr.pdf', pdf);
    const svg = await doc('svg', 'ESIL-042');
    const { data, info } = await sharp(svg)
      .resize(595, 842)
      .extract({ left: 117, top: 215, width: 360, height: 360 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    assert.equal(new URL(decoded.data).pathname, '/z/ESIL-042');
    const profile = { name: 'ОСИ «Тест»', bin: '000000000000', signer: 'Тест', contact: 'Астана' };
    const act = {
      kind: 'act',
      code: 'SARY-076',
      contractor_name: 'ТОО «Тест»',
      contract_number: '111',
      clause: 'п. 4',
      acceptance_date: '2026-06-10',
      warranty_months: 24,
    };
    const court = act.code;
    assert.equal((await send({ kind: 'profile', profile }, undefined, court)).status, 200);
    assert.equal((await send(act, Buffer.from('not a pdf'), court)).status, 400);
    const r = await send(act, pdf, court);
    assert.equal(r.status, 200);
    const board = await r.json();
    const id = board.acts[0].id;
    assert.deepEqual(await doc('act', id, court), pdf);
    assert.equal((await get('/api/hoa/document?court=ESIL-042&type=act&id=' + id)).status, 403);
    const claim = await doc('claim', '3', court, 'kk');
    await writeFile('.next/claim-kk.pdf', claim);
    await writeFile('.next/claim-ru.pdf', await doc('claim', '1'));
    assert.equal((await PDFDocument.load(claim)).getPageCount(), 6);
    const resident = await (await get('/api/zones/SARY-076')).json();
    assert.equal(resident.contract.warranty_months, 24);
    assert.equal(resident.contract.document, undefined);
    assert.equal(
      (await send({ kind: 'review', number: 3, action: 'merge', target: 2 }, undefined, court)).status,
      200,
    );
    const merged = await (await get('/api/zones/SARY-076')).json();
    assert.equal(merged.issues.length, 1);
    assert.equal(merged.issues[0].photos.length, 5);
    const repair = new FormData();
    repair.set(
      'command',
      JSON.stringify({
        kind: 'repair',
        number: 2,
        captured_at: new Date().toISOString(),
        blur_score: 66,
      }),
    );
    repair.set(
      'photo',
      new Blob([await sharp('public/demo-after.svg').webp().toBuffer()], { type: 'image/webp' }),
      'after.webp',
    );
    const upload = await fetch(origin + '/api/hoa?court=' + court, {
      method: 'POST',
      headers: { 'x-qalacheck': 'hoa' },
      body: repair,
    });
    assert.equal(upload.status, 200);
    const updated = await (await get('/api/zones/SARY-076')).json();
    const pair = updated.issues[0].photos;
    assert.ok(pair.some((p) => p.photo_type === 'defect'));
    assert.equal(pair.at(-1).photo_type, 'after_repair');
    assert.equal((await get(pair.at(-1).url_thumb)).status, 200);
    assert.equal(updated.issues[0].events.at(-1).event_type, 'after_repair_added');
  },
);
