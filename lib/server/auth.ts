import 'server-only';
import { z } from 'zod';
import { HoaError } from '../hoa/types';
export const cookieName = process.env.NODE_ENV === 'production' ? '__Host-qala' : 'qala';
export function demo() {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.QALACHECK_DEMO_MODE === 'true' &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  );
}
export function connection() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (
    !base ||
    !key ||
    !service ||
    !z.url().safeParse(base).success ||
    new URL(base).origin !== base ||
    !['http:', 'https:'].includes(new URL(base).protocol) ||
    (process.env.NODE_ENV === 'production' && !base.startsWith('https://'))
  )
    throw new HoaError('unavailable', 503);
  return { base, key, service };
}
export function serviceHeaders() {
  const { service } = connection();
  return {
    apikey: service,
    ...(service.startsWith('eyJ') ? { Authorization: 'Bearer ' + service } : {}),
  };
}
export async function manager(headers: Headers) {
  if (demo()) return null;
  const { base, key } = connection();
  const cookie = headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  const bearer = headers.get('authorization') ?? (cookie ? 'Bearer ' + cookie : '');
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(bearer) || bearer.length > 8192)
    throw new HoaError('forbidden', 401);
  const options = {
    headers: { apikey: key, Authorization: bearer },
    cache: 'no-store' as const,
    redirect: 'error' as const,
    signal: AbortSignal.timeout(7000),
  };
  const res = await fetch(base + '/auth/v1/user', options);
  if (!res.ok) throw new HoaError('forbidden', res.status >= 500 ? 503 : 401);
  const id = z.uuid().safeParse((await res.json())?.id);
  if (!id.success) throw new HoaError('forbidden', 401);
  const member = await fetch(
    base +
      '/rest/v1/hoa_memberships?select=courtyard_id&user_id=eq.' +
      id.data +
      '&role=eq.hoa_manager',
    options,
  );
  if (!member.ok) throw new HoaError('forbidden', member.status >= 500 ? 503 : 403);
  const rows = z.array(z.object({ courtyard_id: z.uuid() })).safeParse(await member.json());
  if (!rows.success || !rows.data.length) throw new HoaError('forbidden', 403);
  return { bearer, id: id.data, courts: rows.data.map((c) => c.courtyard_id) };
}
