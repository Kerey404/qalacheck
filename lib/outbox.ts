import Dexie, { type Table } from 'dexie';
import type { Report } from './resident';
import type { Evidence } from './photo';

export type Draft = Report & {
  defect: Evidence;
  overview?: Evidence;
  state: 'pending' | 'review' | 'limit' | 'invalid' | 'draft' | 'verification';
};
const db = new Dexie('qalacheck-resident');
db.version(1).stores({ reports: 'requestId,state,code' });
export const reports: Table<Draft, string> = db.table('reports');

export function deviceId() {
  let id = localStorage.getItem('qalacheck.device');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('qalacheck.device', id);
  }
  return id;
}

const active = new Map<string, Promise<number | Draft['state']>>();
function challenge() {
  return new Promise<string | null>((resolve) => {
    const event = new CustomEvent('qalacheck:verify', { detail: resolve, cancelable: true });
    if (window.dispatchEvent(event)) resolve(null);
  });
}
async function upload(draft: Draft): Promise<number | Draft['state']> {
  if (!navigator.onLine) return 'pending';
  const headers: Record<string, string> = { 'x-qalacheck': 'resident' };
  if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) {
    const token = await challenge();
    if (!token) {
      await reports.update(draft.requestId, { state: 'verification' });
      return 'verification';
    }
    if (!(await reports.get(draft.requestId))) return 'draft';
    headers['x-turnstile-token'] = token;
  }
  const form = new FormData();
  const { defect, overview, requestId, device, code, target, description, seen } = draft;
  const fields = { requestId, device, code, target, description, seen };
  for (const type of ['defect', 'overview'] as const) {
    const item = draft[type];
    if (!item) continue;
    form.append(type, item.full, type + '.webp');
    form.append(type + 'Thumb', item.thumb, type + '-thumb.webp');
  }
  const meta = (photo?: Evidence) =>
    photo && { captured_at: photo.captured_at, blur_score: photo.blur_score };
  form.append('report', JSON.stringify({ ...fields, defect: meta(defect), overview: meta(overview) }));
  try {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(45000),
    });
    if (response.ok) {
      const { number } = await response.json();
      if (!Number.isSafeInteger(number)) return 'pending';
      await reports.delete(draft.requestId);
      window.dispatchEvent(new Event('qalacheck:sent'));
      return number;
    }
    const state =
      response.status === 403 || response.status === 503
        ? 'verification'
        : response.status === 409
          ? 'review'
          : response.status === 429
            ? 'limit'
            : response.status === 400
              ? 'invalid'
              : 'pending';
    await reports.update(draft.requestId, { state });
    return state;
  } catch {
    return 'pending';
  }
}

export function send(draft: Draft) {
  const existing = active.get(draft.requestId);
  if (existing) return existing;
  const job = upload(draft).finally(() => active.delete(draft.requestId));
  active.set(draft.requestId, job);
  return job;
}
export async function flush() {
  for (const draft of await reports.where('state').equals('pending').toArray()) {
    if ((await reports.get(draft.requestId))?.state !== 'pending') continue;
    if ((await send(draft)) === 'verification') break;
  }
}
