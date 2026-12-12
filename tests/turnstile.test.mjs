import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyReport } from '../lib/turnstile.ts';

const request = (token = '') =>
  new Request('https://example.org/api/reports', { headers: { 'x-turnstile-token': token } });
test('Turnstile only allows keyless local demo and rejects incomplete configuration', async () => {
  process.env.NODE_ENV = 'test';
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(await verifyReport(request()), null);
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.org';
  assert.equal(await verifyReport(request()), 503);
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site';
  assert.equal(await verifyReport(request()), 503);
});
test('Turnstile checks response, action and canonical hostname before accepting a report', async (t) => {
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site';
  process.env.TURNSTILE_SECRET_KEY = 'secret';
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.org';
  let payload = { success: true, hostname: 'app.example.org', action: 'resident_report' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(payload));
  for (const token of ['', 'a'.repeat(2049)]) assert.equal(await verifyReport(request(token)), 403);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await verifyReport(request('ticket')), null);
  const [url, opts] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(opts.method, 'POST');
  assert.deepEqual(Object.fromEntries(opts.body), { secret: 'secret', response: 'ticket' });
  for (const change of [{ action: 'other' }, { hostname: 'example.org' }, { success: false }]) {
    fetch.mock.mockImplementation(async () => Response.json({ ...payload, ...change }));
    assert.equal(await verifyReport(request('ticket')), 403);
  }
  fetch.mock.mockImplementation(async () => {
    throw new Error('offline');
  });
  assert.equal(await verifyReport(request('ticket')), 503);
});
