import 'server-only';
import { NextResponse } from 'next/server';
import { cookieName, connection, manager } from '@/lib/server/auth';
import { consume } from '@/lib/server/rate';
import { acceptWrite, bounded, failure, problem } from '@/lib/server/http';
import { managerLogin, noParams, params } from '@/lib/domain/input';
import { z } from 'zod';
function session(token: string, age: number) {
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: age,
  });
  return res;
}
export async function POST(request: Request) {
  try {
    acceptWrite(request, 'hoa');
    params(request, noParams);
    const { base, key } = connection();
    if (!(await consume(request, 'login'))) return problem('limit', 429);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
      return problem('invalid', 400);
    const credentials = managerLogin.parse(JSON.parse((await bounded(request, 2048)).toString('utf8')));
    const r = await fetch(base + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) return problem('loginFailed', r.status >= 500 ? 503 : 401);
    const { access_token, expires_in } = z
      .object({ access_token: z.string().max(4000), expires_in: z.number().int().positive() })
      .parse(await r.json());
    await manager(new Headers({ authorization: 'Bearer ' + access_token }));
    return session(access_token, Math.min(3600, expires_in));
  } catch (e) {
    return failure(e);
  }
}
export function DELETE(request: Request) {
  try {
    acceptWrite(request, 'hoa');
    params(request, noParams);
    return session('', 0);
  } catch (e) {
    return failure(e);
  }
}
