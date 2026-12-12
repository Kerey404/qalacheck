import 'server-only';
import { createHash } from 'node:crypto';
import { params, noParams, report } from '@/lib/domain/input';
import { serviceHeaders } from '@/lib/server/auth';
import { checkedImage, saveImage } from '@/lib/server/media';
import { consume } from '@/lib/server/rate';
import { acceptWrite, failure, multipart, problem } from '@/lib/server/http';
import { base, search, nearby } from '@/lib/data';
import { saveMock, mockPreflight } from '@/lib/mock-reports';
import { verifyReport } from '@/lib/turnstile';
import type { Photo, Receipt, Report } from '@/lib/resident';
export async function POST(request: Request) {
  try {
    params(request, noParams);
    acceptWrite(request, 'resident');
    if (
      process.env.NODE_ENV === 'production' &&
      (!process.env.TURNSTILE_SECRET_KEY || !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)
    )
      return problem('verification', 503);
    if (!(await consume(request, 'requests'))) return problem('limit', 429);
    const denied = await verifyReport(request);
    if (denied) return problem('verification', denied);
    const form = await multipart(request, 2100000, [
      'report',
      'defect',
      'defectThumb',
      'overview',
      'overviewThumb',
    ]);
    const raw = form.get('report');
    if (typeof raw !== 'string' || raw.length > 8192) return problem('invalid', 400);
    const fields = report.parse(JSON.parse(raw));
    const { requestId, device, code, target, description, seen } = fields;
    const input: Report = {
      requestId,
      device: createHash('sha256').update(device).digest('hex'),
      code,
      target,
      description,
      seen,
    };
    const uploads = [];
    for (const type of ['defect', 'overview'] as const) {
      const meta = fields[type];
      if (!meta && !form.has(type) && !form.has(type + 'Thumb')) continue;
      if (!meta) return problem('invalid', 400);
      const full = await checkedImage(form.get(type), 1600);
      const thumb = await checkedImage(form.get(type + 'Thumb'), 320);
      uploads.push({ full, thumb, photo_type: type, ...meta });
    }
    const receipt = await preflight(input);
    if (receipt) return 'number' in receipt ? Response.json(receipt) : problem(receipt.error, 429);
    const place = (await search(input.code)).find((p) => p.short_code === input.code);
    if (!place) return problem('invalid', 400);
    const candidates = await nearby(place);
    // Do not upload if an offline draft requires a fresh decision. Replays
    // must still reach the idempotent receipt check after a lost response.
    if (
      input.target
        ? !candidates.some((i) => i.human_id === input.target)
        : candidates.some((i) => !input.seen.includes(i.human_id))
    ) {
      return problem('review', 409);
    }
    if (!(await consume(request, 'report'))) return problem('limit', 429);
    const photos: Photo[] = await Promise.all(
      uploads.map(async ({ full, thumb, ...meta }) => {
        const [url_full, url_thumb] = await Promise.all([
          saveImage(full, input.requestId),
          saveImage(thumb, input.requestId),
        ]);
        return { ...meta, url_full, url_thumb };
      }),
    );
    const payload = { ...input, photos };
    let result: Receipt;
    if (base) {
      const response = await fetch(base + '/rest/v1/rpc/submit_resident_report', {
        method: 'POST',
        headers: { ...serviceHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ p: payload }),
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error('submit');
      result = await response.json();
    } else result = await saveMock(payload);
    return 'error' in result
      ? problem(result.error, result.error === 'limit' ? 429 : 409)
      : Response.json(result);
  } catch (e) {
    return failure(e);
  }
}

async function preflight(input: Report): Promise<Receipt | null> {
  if (!base) return mockPreflight(input);
  const response = await fetch(
    base + '/rest/v1/resident_receipts?select=human_id&request_id=eq.' + input.requestId,
    { headers: serviceHeaders(), cache: 'no-store', signal: AbortSignal.timeout(8000) },
  );
  if (!response.ok) throw new Error('receipt');
  const [row] = await response.json();
  if (row) return { number: row.human_id };
  const since = new Date(Date.now() - 3600000).toISOString();
  const recent = await fetch(
    base +
      '/rest/v1/resident_receipts?select=human_id&device_hash=eq.' +
      input.device +
      '&created_at=gt.' +
      since +
      '&limit=5',
    { headers: serviceHeaders(), cache: 'no-store', signal: AbortSignal.timeout(8000) },
  );
  if (!recent.ok) throw new Error('rate');
  return (await recent.json()).length >= 5 ? { error: 'limit' } : null;
}
