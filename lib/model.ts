import type { Polygon } from 'geojson';

export const categories = ['playground', 'path', 'landscaping'] as const;
export type Category = (typeof categories)[number];
export type Status = 'submitted' | 'confirmed' | 'in_progress' | 'resolved';
export type Issue = {
  human_id: number;
  short_code: string | null;
  status: Status;
  has_warranty_act: boolean;
  category: Category;
  lng: number;
  lat: number;
};
export type Zone = {
  short_code: string;
  category: Category;
  name_ru: string;
  name_kk: string;
  courtyard: string;
  address: string;
  geom: Polygon;
};
export type Place = Pick<Zone, 'short_code' | 'courtyard' | 'address'> & { lng: number; lat: number };
export type ViewportData = { zones: Zone[]; issues: Issue[] };
export type Bounds = [west: number, south: number, east: number, north: number];
export const home: [number, number] = [71.4255, 51.1165];

export function parseBounds(value: string | null): Bounds | null {
  const parts = value?.split(',');
  if (!parts || parts.length !== 4 || parts.some((s) => !/^-?\d+(?:\.\d+)?$/.test(s.trim())))
    return null;
  const [w, s, e, n] = parts.map(Number);
  return w >= 70.7 &&
    e <= 72.1 &&
    s >= 50.7 &&
    n <= 51.6 &&
    w < e &&
    s < n &&
    e - w <= 0.85 &&
    n - s <= 0.55
    ? [w, s, e, n]
    : null;
}
