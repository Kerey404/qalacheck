import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import { warranty, distance } from '../lib/resident.ts';
import { processPhoto, laplacianVariance } from '../lib/photo.ts';
import { reports, send, flush } from '../lib/outbox.ts';

const zone = { short_code: 'ESIL-042', lng: 71.4255, lat: 51.1165 };
test('warranty calendar and the 60-day boundary in Astana', () => {
  const contract = { acceptance_date: '2024-02-29', warranty_months: 12 };
  assert.equal(warranty(null), null);
  assert.equal(warranty({ ...contract, acceptance_date: null }), null);
  assert.equal(warranty(contract, Date.parse('2024-12-30')).end, '2025-02-28');
  assert.equal(warranty(contract, Date.parse('2024-12-30')).status, 'active');
  assert.equal(warranty(contract, Date.parse('2024-12-30T19:00Z')).status, 'expiring_soon');
  assert.equal(warranty(contract, Date.parse('2025-02-28')).status, 'expired');
});
test('15m spatial threshold', () => {
  assert.ok(distance(zone, { ...zone, lat: zone.lat + 0.00013 }) < 15);
  assert.ok(distance(zone, { ...zone, lat: zone.lat + 0.00014 }) > 15);
});
test('Laplacian variance flags a flat frame', () => {
  assert.equal(laplacianVariance(new Uint8ClampedArray(256), 8, 8), 0);
});
async function photo(stamps = []) {
  globalThis.document = {
    createElement() {
      const canvas = createCanvas(1, 1);
      const context = canvas.getContext('2d');
      const fillText = context.fillText.bind(context);
      context.fillText = (text, ...args) => {
        stamps.push(text);
        fillText(text, ...args);
      };
      return canvas;
    },
    fonts: { load: async () => [] },
  };
  globalThis.createImageBitmap = async (file) => {
    const image = await loadImage(Buffer.from(await file.arrayBuffer()));
    image.close = () => {};
    return image;
  };
  const jpg = await sharp('public/demo-before.svg').resize(1900).jpeg().toBuffer();
  return processPhoto(new File([jpg], 'sample.jpg', { type: 'image/jpeg' }), zone);
}
test('JPEG to WebP with an Astana time stamp and bounded thumbnail', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-12T21:34:56Z') });
  const stamps = [];
  const image = await photo(stamps);
  assert.equal(stamps[0], '2026-12-13 02:34:56 UTC+5');
  assert.equal(image.captured_at, '2026-12-12T21:34:56.000Z');
  assert.ok(image.blur_score > 85);
  for (const [blob, size] of [
    [image.full, 1600],
    [image.thumb, 320],
  ]) {
    assert.ok(blob.size <= 512000);
    const info = await sharp(Buffer.from(await blob.arrayBuffer())).metadata();
    assert.equal(info.width, size);
    assert.equal(info.format, 'webp');
    assert.equal(info.exif, undefined);
  }
  await assert.rejects(processPhoto(new File(['x'], 'x.gif', { type: 'image/gif' }), zone));
  await assert.rejects(
    processPhoto(new File([new Uint8Array(5242881)], 'big.jpg', { type: 'image/jpeg' }), zone),
  );
});
test('Dexie keeps offline photos, pauses on conflicts and retries once', async (t) => {
  const record = {
    requestId: crypto.randomUUID(),
    device: crypto.randomUUID(),
    code: zone.short_code,
    state: 'pending',
    target: null,
    seen: [1],
    description: 'Test',
    defect: await photo(),
  };
  globalThis.window = new EventTarget();
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  await reports.put(record);
  assert.equal(await send(record), 'pending');
  assert.equal((await reports.get(record.requestId)).defect.full.size, record.defect.full.size);
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 409 }));
  await flush();
  assert.equal((await reports.get(record.requestId)).state, 'review');
  await flush();
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => Response.json({ number: 42 }));
  await reports.put(record);
  await Promise.all([send(record), send(record)]);
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(await reports.count(), 0);
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'local-test';
  t.after(() => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  });
  await reports.put(record);
  assert.equal(await send(record), 'verification');
  assert.equal(mock.mock.callCount(), 2);
  assert.equal((await reports.get(record.requestId)).state, 'verification');
  const solve = (e) => {
    e.preventDefault();
    e.detail('fresh-response');
  };
  window.addEventListener('qalacheck:verify', solve);
  mock.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  assert.equal(await send(record), 'verification');
  assert.equal(mock.mock.calls.at(-1).arguments[1].headers['x-turnstile-token'], 'fresh-response');
  assert.ok(!JSON.stringify(await reports.get(record.requestId)).includes('fresh-response'));
  mock.mock.mockImplementation(async () => Response.json({ number: 43 }));
  assert.equal(await send(record), 43);
  assert.equal(await reports.count(), 0);
});
