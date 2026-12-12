import type { Place, Status, Zone } from './model';

export type Contract = {
  acceptance_date: string | null;
  warranty_months: number | null;
  contractor_name: string;
  contract_number: string | null;
};
export type HistoryEntry = {
  event_type: string;
  actor_role: 'resident' | 'hoa_manager' | 'system';
  actor_name?: string | null;
  created_at: string;
  note?: string | null;
};
export type Photo = {
  photo_type: 'defect' | 'overview' | 'after_repair';
  url_full: string;
  url_thumb: string;
  captured_at: string;
  blur_score: number;
};
export type Ticket = {
  human_id: number;
  description: string | null;
  status: Status;
  created_at: string;
  events: HistoryEntry[];
  photos: Photo[];
};
export type Nearby = Pick<Ticket, 'human_id' | 'description' | 'status'> & { distance_m: number };
export type ZoneCard = Place &
  Omit<Zone, 'geom'> & {
    contract: Contract | null;
    issues: Ticket[];
    demo?: boolean;
  };
export type Report = {
  requestId: string;
  device: string;
  code: string;
  target: number | null;
  description: string;
  seen: number[];
};
export type Submission = Report & { photos: Photo[] };
export type Receipt = { number: number } | { error: 'review' | 'limit' | 'invalid' };

export function warranty(contract: Contract | null, now = Date.now()) {
  if (!contract?.acceptance_date || !contract.warranty_months) return null;
  // Calendar dates in Astana (UTC+5). Clamp month ends, e.g. Feb 29 + 12 months.
  const day = 86400000;
  const today = Math.floor((now + 5 * 3600000) / day) * day;
  const start = Date.parse(contract.acceptance_date);
  const expiry = new Date(start);
  const targetDay = expiry.getUTCDate();
  expiry.setUTCMonth(expiry.getUTCMonth() + contract.warranty_months + 1, 0);
  expiry.setUTCDate(Math.min(expiry.getUTCDate(), targetDay));
  const remaining = Math.max(0, (expiry.getTime() - today) / day);
  return {
    end: expiry.toISOString().slice(0, 10),
    remaining,
    percent: Math.min(100, (remaining * day * 100) / (expiry.getTime() - start)),
    status: remaining === 0 ? 'expired' : remaining < 60 ? 'expiring_soon' : 'active',
  } as const;
}

export function distance(a: { lng: number; lat: number }, b: { lng: number; lat: number }) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
