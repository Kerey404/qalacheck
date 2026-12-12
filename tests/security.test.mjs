import { zoneSvg } from '../lib/domain/sign.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import sharp from 'sharp';
import { clientIP, memoryCounter, rules } from '../lib/server/rate.ts';
import { manager, demo } from '../lib/server/auth.ts';
import { verifyReport } from '../lib/turnstile.ts';
import { commandSchema, validate } from '../lib/hoa/validate.ts';
import { checkedImage, checkedPdf } from '../lib/server/media.ts';
import { actPdf, workspace } from '../lib/hoa/server.ts';
import { readFileSync } from 'node:fs';
const origin = process.env.TEST_ORIGIN;
const court = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const sample = {
  court: { id: court },
  zones: [{ short_code: 'ESIL-042' }],
  tickets: [{ human_id: 1, code: 'ESIL-042', status: 'submitted' }],
  acts: [{ id: 'act', code: 'ESIL-042', document: other + '/' + crypto.randomUUID() + '.pdf' }],
};
test('production rejects anonymous dashboard and private endpoints even when demo was requested', async () => {
  assert.equal(process.env.NODE_ENV, 'production');
  assert.equal(demo(), false);
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  for (const [path, method] of [
    ['/hoa', 'GET'],
    ['/api/hoa', 'GET'],
    ['/api/hoa', 'POST'],
    ['/api/hoa/document?type=pdf&id=ESIL-042', 'GET'],
    ['/api/health', 'GET'],
  ]) {
    const response = await fetch(origin + path, { method, redirect: 'manual' });
    assert.ok([401, 403, 503].includes(response.status), path + ' ' + response.status);
    if (path.startsWith('/api/')) assert.equal(typeof (await response.json()).error.message, 'string');
  }
  const r = await fetch(origin + '/api/reports', {
    method: 'POST',
    headers: { 'x-qalacheck': 'resident' },
  });
  assert.equal(r.status, 503);
  assert.equal(await verifyReport(new Request(origin)), 503);
});
test('configured Supabase still requires a valid session and manager role', async (t) => {
  const saved = { ...process.env };
  t.after(() => {
    process.env = saved;
  });
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.invalid',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
  });
  const denied = (e) => e.status === 401;
  await assert.rejects(manager(new Headers()), denied);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  const headers = new Headers({ authorization: 'Bearer a.b.c' });
  await assert.rejects(manager(headers), denied);
  mock.mock.mockImplementation(async (url) =>
    Response.json(url.endsWith('/user') ? { id: court } : []),
  );
  await assert.rejects(manager(headers), (e) => e.status === 403);
  mock.mock.mockImplementation(async (url) =>
    Response.json(url.endsWith('/user') ? { id: court } : [{ courtyard_id: court }]),
  );
  const request = new Request(origin + '/api/hoa', { headers });
  await assert.rejects(workspace(request, other), (e) => e.status === 403);
  const docId = crypto.randomUUID();
  const path = court + '/' + crypto.randomUUID() + '.pdf';
  const board = { ...sample, acts: [{ id: docId, code: 'ESIL-042', document: path }] };
  let ttl;
  mock.mock.mockImplementation(async (url, opts) => {
    if (String(url).includes('/object/sign/') && opts.method === 'POST') {
      ttl = JSON.parse(opts.body).expiresIn;
      return Response.json({ signedURL: '/object/sign/hoa-acts/' + path + '?token=test' });
    }
    if (String(url).includes('?token=test')) return new Response('mock act');
    return new Response(null, { status: 403 });
  });
  assert.equal((await actPdf(board, docId)).toString(), 'mock act');
  assert.equal(ttl, 45);
});
test('IDOR: foreign ticket, repair, act, zone, merge and private storage key are denied', async () => {
  for (const cmd of [
    { kind: 'repair', number: 2 },
    { kind: 'review', number: 2, action: 'confirm' },
    { kind: 'act', code: 'SARY-076' },
    { kind: 'zone', create: false, zone: { short_code: 'SARY-076' } },
  ]) {
    assert.throws(
      () => validate(sample, cmd),
      (e) => e.status === 403,
    );
  }
  assert.throws(
    () => validate(sample, { kind: 'review', number: 1, action: 'merge', target: 2 }),
    (e) => e.status === 409,
  );
  await assert.rejects(actPdf(sample, 'act'), (e) => e.status === 403);
  await assert.rejects(actPdf(sample, 'other'), (e) => e.status === 403);
});
test('file contents, not just MIME and extension, determine admission', async () => {
  await assert.rejects(checkedPdf(new File(['plain text'], 'act.pdf', { type: 'application/pdf' })));
  for (const type of ['image/webp', 'image/jpeg']) {
    await assert.rejects(checkedImage(new File(['fake'], 'file', { type }), 320));
  }
  const jpg = await sharp('public/demo-before.svg').resize(120).jpeg().withMetadata().toBuffer();
  const out = await checkedImage(new File([jpg], 'photo.jpg', { type: 'image/jpeg' }), 320);
  const meta = await sharp(out).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.exif, undefined);
});
test('trusted proxy selection, independent server limit and oversized viewports', async () => {
  const old = process.env.QALACHECK_TRUST_PROXY;
  process.env.QALACHECK_TRUST_PROXY = 'xff';
  const h = new Headers({ 'cf-connecting-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2, 192.0.2.3' });
  assert.equal(clientIP(h), '192.0.2.3');
  process.env.QALACHECK_TRUST_PROXY = 'cloudflare';
  assert.equal(clientIP(h), '192.0.2.1');
  process.env.QALACHECK_TRUST_PROXY = old;
  const counter = memoryCounter();
  for (let i = 0; i < 6; i++) assert.equal(await counter.take('test', rules.report), i < 5);
  for (const bbox of ['-180,-90,180,90', '70.7,51,72.1,51.1', '71,50,71.1,50.1']) {
    assert.equal((await fetch(origin + '/api/map/viewport?bbox=' + bbox)).status, 400);
  }
});
test('unsafe names and oversized or out-of-bounds rings rejected', () => {
  const base = {
    kind: 'zone',
    create: true,
    zone: { name_ru: 'Площадка', name_kk: 'Алаң', category: 'playground', short_code: 'ESIL-042' },
  };
  const valid = [
    [71, 51],
    [71.2, 51],
    [71.2, 51.1],
    [71, 51],
  ];
  for (const points of [Array(201).fill([71, 51]), [[0, 0], ...valid]]) {
    assert.equal(
      commandSchema.safeParse({
        ...base,
        zone: { ...base.zone, geom: { type: 'Polygon', coordinates: [points] } },
      }).success,
      false,
    );
  }
  assert.equal(
    commandSchema.safeParse({
      ...base,
      zone: {
        ...base.zone,
        name_ru: '<script>alert(1)</script>',
        geom: { type: 'Polygon', coordinates: [valid] },
      },
    }).success,
    false,
  );
});
test('production CSP nonce, security headers and client bundle boundaries', async () => {
  const r = await fetch(origin + '/login');
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy');
  const nonce = csp.match(/'nonce-([^']+)'/)[1];
  const html = await r.text();
  assert.ok(html.includes('nonce="' + nonce + '"'));
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Войти/);
  assert.ok(
    !csp
      .split(';')
      .find((k) => k.includes('script-src'))
      .includes('unsafe-inline'),
  );
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  for (const file of globSync('.next/static/chunks/**/*.js'))
    assert.doesNotMatch(readFileSync(file, 'utf8'), /SUPABASE_SERVICE_ROLE_KEY|TURNSTILE_SECRET_KEY/);
});
test('PWA manifest, standalone assets, precache and bilingual offline page', async () => {
  const manifest = await (await fetch(origin + '/manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  const worker = await (await fetch(origin + '/sw.js')).text();
  assert.ok(worker.includes('resident-public-v1'));
  assert.ok(worker.includes('/offline.html'));
  assert.ok(worker.includes('/qala.svg'));
  const fallback = await (await fetch(origin + '/offline.html')).text();
  assert.match(fallback, /Нет подключения/);
  assert.match(fallback, /Интернет байланысы жоқ/);
  for (const icon of manifest.icons) {
    assert.ok(worker.includes(icon.src));
    const bytes = Buffer.from(await (await fetch(origin + icon.src)).arrayBuffer());
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes);
  }
});
test('SVG sign escapes legacy names as XML text', async () => {
  const label = '<script>alert(1)</script>';
  const svg = (
    await zoneSvg(
      { name_ru: label, name_kk: 'Қала & "аула"', short_code: 'ESIL-042' },
      'https://example.org',
    )
  ).toString();
  assert.ok(!svg.includes(label));
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(svg.includes('&amp; &quot;аула&quot;'));
});
test('resident startup chunks exclude the map engine, editor and PDF renderer', () => {
  const manifest = JSON.parse(readFileSync('.next/app-build-manifest.json', 'utf8')).pages;
  const page = manifest['/z/[short_code]/page'];
  assert.ok(page.length);
  for (const f of [...page, ...manifest['/layout']].filter((f) => f.endsWith('.js'))) {
    assert.doesNotMatch(
      readFileSync('.next/' + f, 'utf8'),
      /TerraDrawPolygonMode|MapLibreGLAdapter|MapLibre GL JS|@react-pdf|maplibregl-worker|MapLibre GL requires|FontStore/,
    );
  }
});
