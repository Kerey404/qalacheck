import 'server-only';
import { createHmac, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { connection, serviceHeaders } from './auth';
import { HoaError } from '../hoa/types';

type Rule = { count: number; seconds: number };
export const rules = {
  requests: { count: 60, seconds: 60 },
  report: { count: 5, seconds: 3600 },
  login: { count: 10, seconds: 600 },
  documents: { count: 20, seconds: 60 },
};
type Scope = keyof typeof rules;
type Counter = { take: (key: string, rule: Rule) => Promise<boolean> };
export function clientIP(headers: Headers) {
  const mode = process.env.QALACHECK_TRUST_PROXY;
  const hops = Number(process.env.QALACHECK_PROXY_HOPS || 1);
  let value: string | undefined;
  if (mode === 'cloudflare') value = headers.get('cf-connecting-ip')?.trim();
  else if (mode === 'xff' && Number.isInteger(hops) && hops >= 1 && hops <= 10)
    value = headers.get('x-forwarded-for')?.split(',').at(-hops)?.trim();
  else if (!mode && process.env.NODE_ENV !== 'production') return '127.0.0.1';
  if (!value || value.includes('%') || !isIP(value)) throw new HoaError('unavailable', 503);
  return isIP(value) === 6 ? new URL('http://[' + value + ']/').hostname : value;
}
export function memoryCounter(): Counter {
  const buckets = new Map<string, number[]>();
  return {
    async take(key, { count, seconds }) {
      const now = Date.now();
      if (buckets.size >= 10000) {
        for (const [k, v] of buckets) if (v.at(-1)! <= now) buckets.delete(k);
        if (buckets.size >= 10000 && !buckets.has(key)) return false;
      }
      const hits = (buckets.get(key) ?? []).filter((t) => t > now);
      if (hits.length >= count) return false;
      buckets.set(key, [...hits, now + seconds * 1000]);
      return true;
    },
  };
}
const pg: Counter = {
  async take(key, { count, seconds }) {
    const r = await fetch(connection().base + '/rest/v1/rpc/take_ip_slot', {
      method: 'POST',
      headers: { ...serviceHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify({ p_key: key, p_limit: count, p_seconds: seconds }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new HoaError('unavailable', 503);
    return (await r.json()) === true;
  },
};
const host = globalThis as typeof globalThis & { qalaRate?: Counter; qalaSalt?: string };
export async function consume(request: Request, scope: Scope) {
  const remote =
    !!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.NODE_ENV === 'production';
  const secret = remote ? connection().service : (host.qalaSalt ??= randomUUID());
  const hash = createHmac('sha256', secret)
    .update('ip:' + scope + ':' + clientIP(request.headers))
    .digest('hex');
  const store = remote ? pg : (host.qalaRate ??= memoryCounter());
  return store.take(hash, rules[scope]);
}
