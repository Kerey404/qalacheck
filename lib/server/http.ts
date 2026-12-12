import 'server-only';
import { z } from 'zod';
import { HoaError } from '../hoa/types';

export function problem(code: string, status: number) {
  const message =
    status === 401
      ? 'Authentication required'
      : status === 403
        ? 'Access denied'
        : status === 404
          ? 'Not found'
          : status === 409
            ? 'Conflict'
            : status === 413
              ? 'Request too large'
              : status === 429
                ? 'Rate limit exceeded'
                : status >= 500
                  ? 'Service unavailable'
                  : 'Invalid request';
  if (status >= 500 || status === 401 || status === 403 || status === 429)
    console.warn(
      JSON.stringify({ event: 'request_rejected', code, status, at: new Date().toISOString() }),
    );
  return Response.json(
    { error: { code, message } },
    { status, headers: { 'Cache-Control': 'private, no-store' } },
  );
}
export function failure(error: unknown) {
  if (error instanceof HoaError) return problem(error.key, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return problem('invalidCommand', 400);
  return problem('unavailable', 503);
}
export function acceptWrite(r: Request, role: string) {
  const origin = r.headers.get('origin');
  const allowed = process.env.NEXT_PUBLIC_APP_URL?.trim() || r.url;
  const sameOrigin =
    origin === new URL(allowed).origin ||
    (!process.env.NEXT_PUBLIC_APP_URL &&
      origin === new URL(r.url).protocol + '//' + r.headers.get('host'));
  if (
    r.headers.get('x-qalacheck') !== role ||
    (origin && !sameOrigin) ||
    r.headers.get('sec-fetch-site') === 'cross-site'
  )
    throw new HoaError('forbidden', 403);
}
export async function bounded(body: Request | Response, max: number) {
  const size = Number(body.headers.get('content-length'));
  if (!Number.isSafeInteger(size) || size < 0) throw new HoaError('invalidCommand');
  if (size > max) throw new HoaError('invalidCommand', 413);
  const reader = body.body?.getReader();
  if (!reader) throw new HoaError('invalidCommand');
  let length = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > max) {
      await reader.cancel();
      throw new HoaError('invalidCommand', 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
export async function multipart(request: Request, max: number, keys: string[]) {
  const content = request.headers.get('content-type');
  if (!content?.startsWith('multipart/form-data;')) throw new HoaError('invalidCommand');
  const body = await bounded(request, max);
  const data = await new Response(new Uint8Array(body), { headers: { 'content-type': content } })
    .formData()
    .catch(() => {
      throw new HoaError('invalidCommand');
    });
  for (const key of data.keys())
    if (!keys.includes(key) || data.getAll(key).length !== 1) throw new HoaError('invalidCommand');
  return data;
}
