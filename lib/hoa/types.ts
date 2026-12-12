import type { Polygon } from 'geojson';
import type { Category, Status } from '../model';
import type { Ticket, Contract } from '../resident';

export type Court = {
  id: string;
  name: string;
  address: string;
  manager: string;
  lng: number;
  lat: number;
};
export type Profile = { name: string; bin: string; contact: string; signer: string };
export type Act = Contract & { id: string; code: string; clause: string; document: string | null };
export type Plot = {
  short_code: string;
  name_ru: string;
  name_kk: string;
  category: Category;
  geom: Polygon;
};
export type Case = Ticket & { code: string; lng: number; lat: number };
export type Board = {
  demo: boolean;
  courts: Court[];
  court: Court;
  profile: Profile | null;
  zones: Plot[];
  tickets: Case[];
  acts: Act[];
};
export type Action = 'confirm' | 'request' | 'start' | 'resolve' | 'merge';
export const transitions: Record<Action, Status[]> = {
  confirm: ['submitted'],
  request: ['submitted', 'confirmed', 'in_progress'],
  start: ['submitted', 'confirmed'],
  resolve: ['confirmed', 'in_progress'],
  merge: ['submitted', 'confirmed', 'in_progress'],
};
export const statuses: Partial<Record<Action, Status>> = {
  confirm: 'confirmed',
  start: 'in_progress',
  resolve: 'resolved',
};
export function activeAct(acts: Act[], code: string) {
  return (
    acts
      .filter((a) => a.code === code)
      .sort((a, b) => (b.acceptance_date ?? '').localeCompare(a.acceptance_date ?? ''))[0] ?? null
  );
}
export function zoneTitle(zone: Plot, lang: string) {
  return lang === 'kk' ? zone.name_kk : zone.name_ru;
}
export type Command =
  | { kind: 'repair'; number: number; captured_at: string; blur_score: number }
  | { kind: 'review'; number: number; action: Action; target?: number }
  | { kind: 'zone'; create: boolean; zone: Plot }
  | { kind: 'profile'; profile: Profile }
  | {
      kind: 'act';
      code: string;
      contractor_name: string;
      contract_number: string;
      clause: string;
      acceptance_date: string;
      warranty_months: number;
    };
export type ApiError =
  | 'forbidden'
  | 'invalidCommand'
  | 'conflict'
  | 'badPdf'
  | 'unavailable'
  | 'badShape'
  | 'lostPhoto';
export class HoaError extends Error {
  constructor(
    public key: ApiError,
    public status = 400,
  ) {
    super(key);
  }
}
