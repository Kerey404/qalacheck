import test from 'node:test';
import assert from 'node:assert/strict';
import ru from '../messages/ru.json' with { type: 'json' };
import kk from '../messages/kk.json' with { type: 'json' };

const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:3000';
const api = (path) => fetch(origin + '/api/map/' + path);
async function viewport(box) {
  const response = await api('viewport?bbox=' + box);
  assert.equal(response.status, 200);
  return response.json();
}

test('all translation keys match', () => {
  assert.deepEqual(Object.keys(ru).sort(), Object.keys(kk).sort());
  for (const value of [...Object.values(ru), ...Object.values(kk)]) assert.ok(value.trim());
});
test('default and cookie locale', async () => {
  assert.match(await (await fetch(origin)).text(), /<html lang="ru"/);
  assert.match(
    await (await fetch(origin, { headers: { cookie: 'NEXT_LOCALE=kk' } })).text(),
    /<html lang="kk"/,
  );
});
test('missing courtyard has localized recovery actions and no manager navigation', async () => {
  for (const lang of ['ru', 'kk']) {
    const res = await fetch(origin + '/z/UNKNOWN-999', { headers: { cookie: 'NEXT_LOCALE=' + lang } });
    const page = (await res.text()).split('<script>')[0];
    const messages = lang === 'ru' ? ru : kk;
    assert.ok(page.includes(messages.missingCourt));
    assert.ok(page.includes(messages.otherCode));
    assert.ok(page.includes(messages.openMap));
    assert.doesNotMatch(page, /href="\/hoa/);
  }
});
test('residents can open a specific public issue history by link', async () => {
  for (const messages of [ru, kk]) {
    const headers = { cookie: 'NEXT_LOCALE=' + (messages === ru ? 'ru' : 'kk') };
    const res = await fetch(origin + '/z/ESIL-042?issue=1', { headers });
    assert.equal(res.status, 200);
    const page = (await res.text()).split('<script>')[0];
    assert.ok(page.includes(messages.history));
    assert.ok(page.includes(messages.status_confirmed));
    assert.doesNotMatch(page, /href="\/hoa/);
    const missing = await fetch(origin + '/z/ESIL-042?issue=99', { headers });
    assert.ok((await missing.text()).split('<script>')[0].includes(messages.historyUnavailable));
  }
});

test('requires a valid viewport', async () => {
  for (const box of ['', '0,0,1', '3,4,1,2', '0,,2,2', '0,0,0,0', '0,0,200,110', 'NaN,1,2,3']) {
    assert.equal((await api('viewport?bbox=' + box)).status, 400);
  }
});
test('seed pins and independent act flag', async () => {
  for (const [box, code, status, act] of [
    ['71.425,51.116,71.426,51.117', 'ESIL-042', 'confirmed', true],
    ['71.422,51.174,71.423,51.175', 'SARY-076', 'submitted', false],
  ]) {
    const { issues, zones } = await viewport(box);
    assert.deepEqual(
      zones.map((z) => z.short_code),
      [code],
    );
    assert.equal(zones[0].geom.type, 'Polygon');
    assert.deepEqual(
      issues.map((i) => [i.short_code, i.status, i.has_warranty_act]),
      [[code, status, act]],
    );
  }
});
test('polygon overlaps even when pin is outside', async () => {
  const { zones, issues } = await viewport('71.4251,51.1162,71.4253,51.1164');
  assert.equal(zones.length, 1);
  assert.equal(issues.length, 0);
});
test('central Esil viewport shows the new demo zones with matching issue cards', async () => {
  const { zones, issues } = await viewport('71.4243,51.1156,71.4267,51.1173');
  for (const [code, category, status, act] of [
    ['ESIL-043', 'path', 'resolved', true],
    ['ESIL-044', 'landscaping', 'in_progress', true],
    ['ESIL-045', 'playground', 'submitted', false],
  ]) {
    assert.ok(zones.some((zone) => zone.short_code === code && zone.category === category));
    assert.ok(
      issues.some(
        (issue) =>
          issue.short_code === code &&
          issue.category === category &&
          issue.status === status &&
          issue.has_warranty_act === act,
      ),
    );
    const response = await fetch(origin + '/api/zones/' + code);
    assert.equal(response.status, 200);
    const card = await response.json();
    assert.equal(Boolean(card.contract?.acceptance_date), act);
    assert.equal(card.issues[0].status, status);
  }
});
test('search by name, address and short code', async () => {
  for (const [query, code] of [
    ['арман', 'ESIL-042'],
    ['Республики', 'SARY-076'],
    ['sary-076', 'SARY-076'],
  ]) {
    const result = await (await api('search?q=' + encodeURIComponent(query))).json();
    assert.equal(result[0].short_code, code);
  }
});
test('local health and strict query parameters', async () => {
  assert.deepEqual(await (await fetch(origin + '/api/health')).json(), {
    status: 'ok',
    database: 'local',
  });
  for (const p of ['/api/map/search?q=a&q=b', '/api/zones/ESIL-042?foo=1', '/api/health?key=x']) {
    const res = await fetch(origin + p);
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.deepEqual(Object.keys(data.error).sort(), ['code', 'message']);
  }
});
