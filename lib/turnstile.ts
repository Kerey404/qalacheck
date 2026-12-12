import 'server-only';
// Server only. A Supabase-backed installation must never silently disable verification.
export async function verifyReport(request: Request): Promise<403 | 503 | null> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') || !secret || !siteKey)
  )
    return 503;
  if (!secret && !siteKey && !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) return null;
  if (!secret || !siteKey) return 503;
  const token = request.headers.get('x-turnstile-token')?.trim();
  if (!token || token.length > 2048) return 403;
  try {
    const expected = new URL(process.env.NEXT_PUBLIC_APP_URL || request.url).hostname;
    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    });
    if (!result.ok) return 503;
    const data = await result.json();
    return data.success === true && data.action === 'resident_report' && data.hostname === expected
      ? null
      : 403;
  } catch {
    return 503;
  }
}
