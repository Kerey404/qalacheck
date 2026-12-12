import { workspace, actPdf } from '@/lib/hoa/server';
import { HoaError } from '@/lib/hoa/types';
import { params, documentQuery, requestedCourt } from '@/lib/domain/input';
import { failure, problem } from '@/lib/server/http';
import { consume } from '@/lib/server/rate';

export async function GET(request: Request) {
  try {
    const { board } = await workspace(request, requestedCourt(request));
    const { id, type, lang } = params(request, documentQuery);
    if (!(await consume(request, 'documents'))) return problem('limit', 429);
    let bytes: Buffer;
    if (type === 'act') bytes = await actPdf(board, id);
    else if (type === 'claim')
      bytes = await (await import('@/lib/hoa/print')).claim(board, Number(id), lang);
    else if (type === 'pdf' || type === 'svg') {
      if (
        process.env.NODE_ENV === 'production' &&
        !process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://')
      )
        throw new HoaError('unavailable', 503);
      const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || request.url);
      if (!['https:', 'http:'].includes(origin.protocol)) throw new HoaError('invalidCommand');
      bytes = await (await import('@/lib/hoa/print')).sign(board, id, origin.origin, type);
    } else throw new HoaError('invalidCommand');
    const ext = type === 'svg' ? 'svg' : 'pdf';
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition':
          'attachment; filename="QalaCheck-' +
          type +
          '-' +
          id.replace(/[^A-Za-z0-9-]/g, '') +
          '.' +
          ext +
          '"',
        'Content-Type': ext === 'svg' ? 'image/svg+xml' : 'application/pdf',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
