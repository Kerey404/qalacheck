import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const origin = process.env.TEST_ORIGIN;
test('mock HTTP submission, photos, duplicates and rate limit', { skip: !origin }, async () => {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  assert.ok(
    (await fetch(origin + '/api/zones/SARY-076')).headers.get('x-test-run'),
    'Only run against an isolated mock test server',
  );
  const zone = async () => (await fetch(origin + '/api/zones/SARY-076')).json();
  const before = await zone();
  assert.equal(before.demo, true);
  assert.equal(before.contract, null);
  assert.equal((await fetch(origin + '/api/zones/NONE-000')).status, 404);
  const nearby = await (await fetch(origin + '/api/zones/SARY-076?nearby')).json();
  assert.equal(nearby.length, 1);
  const device = crypto.randomUUID();
  const full = await sharp('public/demo-before.svg').webp().toBuffer();
  const thumb = await sharp(full).resize(320).webp().toBuffer();
  const meta = { captured_at: new Date().toISOString(), blur_score: 149 };
  async function submit(changes = {}, photo = full) {
    const data = new FormData();
    data.append(
      'report',
      JSON.stringify({
        requestId: crypto.randomUUID(),
        device,
        code: 'SARY-076',
        target: null,
        seen: [2],
        description: 'QA',
        defect: meta,
        ...changes,
      }),
    );
    if (photo) data.append('defect', new Blob([photo], { type: 'image/webp' }), 'full.webp');
    data.append('defectThumb', new Blob([thumb], { type: 'image/webp' }), 'thumb.webp');
    return fetch(origin + '/api/reports', {
      method: 'POST',
      body: data,
      headers: { 'x-qalacheck': 'resident' },
    });
  }
  assert.equal((await submit({}, null)).status, 400);
  assert.equal((await submit({}, Buffer.from('not an image'))).status, 400);
  assert.equal((await submit({}, Buffer.alloc(512001))).status, 400);
  assert.equal((await submit({ target: 1 })).status, 409);
  assert.equal((await submit({ seen: [] })).status, 409);
  const requestId = crypto.randomUUID();
  const receipt = await (await submit({ requestId })).json();
  assert.ok(receipt.number, JSON.stringify(receipt));
  assert.deepEqual(await (await submit({ requestId })).json(), receipt);
  assert.equal((await submit({})).status, 409);
  const target = receipt.number;
  assert.equal((await submit({ target })).status, 200);
  const card = await zone();
  const item = card.issues.find((i) => i.human_id === target);
  assert.equal(card.issues.length, 2);
  assert.equal(item.photos.length, 2);
  assert.equal(item.events[0].event_type, 'photo_added');
  const response = await fetch(origin + item.photos[0].url_thumb);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width, 320);
  const map = await (await fetch(origin + '/api/map/viewport?bbox=71.422,51.174,71.423,51.175')).json();
  assert.equal(map.issues.find((i) => i.human_id === target).has_warranty_act, false);
  for (let i = 0; i < 3; i++) assert.equal((await submit({ target })).status, 200);
  assert.equal((await submit({ target })).status, 429);
  assert.equal((await submit({ target, device: crypto.randomUUID() })).status, 429);
});
