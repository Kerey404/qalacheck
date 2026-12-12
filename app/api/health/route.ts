import 'server-only';
import { connection } from '@/lib/server/auth';
import { params, noParams } from '@/lib/domain/input';
import { failure, problem } from '@/lib/server/http';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    params(request, noParams);
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NODE_ENV !== 'production')
      return Response.json(
        { status: 'ok', database: 'local' },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    const { base, key } = connection();
    const r = await fetch(base + '/rest/v1/courtyards?select=id&limit=1', {
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}) },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok || !Array.isArray(await r.json())) return problem('database_unavailable', 503);
    return Response.json(
      { status: 'ok', database: 'ok' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return failure(e);
  }
}
