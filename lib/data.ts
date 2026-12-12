import 'server-only';
import type { Bounds, Issue, Place, Zone } from './model';

import { mockViewport, mockSearch, mockZone, mockNearby } from './mock-reports';
import type { ZoneCard, Nearby } from './resident';

function ensureLocal() {
  if (process.env.NODE_ENV === 'production') throw new Error('configuration');
}
export const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '');

async function rpc<T>(name: string, params: Record<string, string | number>): Promise<T[]> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('Missing Supabase anon key');
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}),
    },
    body: JSON.stringify(params),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response.json();
}

export async function viewport(bounds: Bounds) {
  if (!base) {
    ensureLocal();
    return mockViewport(bounds);
  }
  const [min_lng, min_lat, max_lng, max_lat] = bounds;
  const box = { min_lng, min_lat, max_lng, max_lat };
  const [issues, zones] = await Promise.all([
    rpc<Issue>('get_issues_in_bbox', box),
    rpc<Zone>('get_zones_in_bbox', box),
  ]);
  return { issues, zones };
}

export function search(q: string) {
  if (!base) ensureLocal();
  return base ? rpc<Place>('search_map_zones', { q }) : mockSearch(q);
}

export async function getZone(code: string) {
  if (!/^[a-z0-9-]{1,100}$/i.test(code)) return null;
  if (!base) {
    ensureLocal();
    return mockZone(code.toUpperCase());
  }
  const [zone] = await rpc<ZoneCard>('get_zone_card', { p_code: code.toUpperCase() });
  return zone ?? null;
}

export async function nearby(place: Place) {
  if (!base) {
    ensureLocal();
    return mockNearby(place.short_code);
  }
  return rpc<Nearby>('get_nearby_open_issues', {
    p_lng: place.lng,
    p_lat: place.lat,
    radius_meters: 15,
  });
}
