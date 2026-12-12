import { NextResponse, type NextRequest } from 'next/server';
import { manager } from '@/lib/server/auth';
import { HoaError } from '@/lib/hoa/types';

function policy(nonce: string) {
  const origins = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_MAP_STYLE_URL]
    .filter((x): x is string => !!x && x.startsWith('https://') && URL.canParse(x))
    .map((s) => new URL(s).origin);
  const maps = [
    'https://tiles.openfreemap.org',
    'https://api.maptiler.com',
    'https://server.arcgisonline.com',
    ...origins,
  ].join(' ');
  const cf = 'https://challenges.cloudflare.com';
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' 'nonce-" + nonce + "' " + cf,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: " + maps,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    'frame-src ' + cf,
    "connect-src 'self' blob: data: " + maps + ' ' + cf,
  ].join('; ');
}
export async function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  const csp = policy(btoa(crypto.randomUUID()));
  if (process.env.NODE_ENV === 'production') headers.set('Content-Security-Policy', csp);
  const path = req.nextUrl.pathname;
  let res = NextResponse.next({ request: { headers } });
  if (path === '/hoa' || path.startsWith('/hoa/')) {
    try {
      await manager(req.headers);
    } catch (e) {
      const status = e instanceof HoaError ? e.status : 503;
      const title =
        status === 503
          ? 'Сервис недоступен / Қызмет қолжетімсіз'
          : 'Требуется доступ ОСИ / МИБ рұқсаты қажет';
      res = new NextResponse(
        '<!doctype html><html lang="ru"><meta charset="utf-8"><title>QalaCheck</title><h1>' +
          title +
          '</h1><a href="/login">Войти / Кіру</a></html>',
        { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
      );
    }
    res.headers.set('Cache-Control', 'private, no-store');
  }
  if (process.env.NODE_ENV === 'production') res.headers.set('Content-Security-Policy', csp);
  return res;
}
export const config = {
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image|sw.js|favicon.ico|icon-.*png|qala.svg|demo-.*svg).*)'],
};
