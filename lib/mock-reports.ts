import 'server-only';
import { booleanIntersects } from '@turf/boolean-intersects';
import { catalog, rows, mockBoard, publicContract, persist, serial } from './hoa/demo';
import { distance, type Nearby, type Receipt, type Submission, type ZoneCard } from './resident';
import type { Bounds, Place, ViewportData } from './model';
export { mockFolder } from './hoa/demo';

export async function mockSearch(q: string): Promise<Place[]> {
  return (await catalog())
    .filter((p) =>
      [p.courtyard, p.address, p.short_code].join(' ').toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => Number(b.short_code === q.toUpperCase()) - Number(a.short_code === q.toUpperCase()))
    .slice(0, 8)
    .map(({ courtyard, address, short_code, lng, lat }) => ({
      courtyard,
      address,
      short_code,
      lng,
      lat,
    }));
}
export async function mockViewport([w, s, e, n]: Bounds): Promise<ViewportData> {
  const all = await catalog();
  const zones = all.filter((z) =>
    booleanIntersects(z.geom, {
      type: 'Polygon',
      coordinates: [
        [
          [w, s],
          [e, s],
          [e, n],
          [w, n],
          [w, s],
        ],
      ],
    }),
  );
  const issues: ViewportData['issues'] = [];
  for (const id of new Set(all.map((z) => z.court))) {
    const board = await mockBoard(id);
    for (const { human_id, status, lng, lat, code } of board.tickets) {
      if (lng < w || lng > e || lat < s || lat > n) continue;
      const category = board.zones.find((z) => z.short_code === code)!.category;
      issues.push({
        human_id,
        status,
        lng,
        lat,
        short_code: code,
        category,
        has_warranty_act: !!publicContract(board, code)?.acceptance_date,
      });
    }
  }
  return { zones: zones.slice(0, 500), issues: issues.slice(0, 500) };
}
export async function mockZone(code: string): Promise<ZoneCard | null> {
  const z = (await catalog()).find((p) => p.short_code === code);
  if (!z) return null;
  const board = await mockBoard(z.court);
  return {
    ...z,
    contract: publicContract(board, code),
    issues: board.tickets.filter((t) => t.code === code),
    demo: true,
  };
}
export async function mockNearby(code: string): Promise<Nearby[]> {
  const all = await catalog();
  const point = all.find((z) => z.short_code === code);
  if (!point) return [];
  const result: Nearby[] = [];
  for (const court of new Set(all.map((z) => z.court))) {
    for (const ticket of (await mockBoard(court)).tickets) {
      const distance_m = distance(point, ticket);
      const { human_id, status, description } = ticket;
      if (distance_m <= 15 && status !== 'resolved')
        result.push({ human_id, status, description, distance_m });
    }
  }
  return result.sort((a, b) => a.distance_m - b.distance_m).slice(0, 5);
}
export function saveMock(input: Submission): Promise<Receipt> {
  return serial(async (): Promise<Receipt> => {
    const previous = await mockPreflight(input);
    if (previous) return previous;
    const place = (await catalog()).find((p) => p.short_code === input.code);
    if (!place) return { error: 'invalid' };
    const nearby = await mockNearby(input.code);
    if (
      input.target
        ? !nearby.some((n) => n.human_id === input.target)
        : nearby.some((n) => !input.seen.includes(n.human_id))
    )
      return { error: 'review' };
    const records = await rows();
    const number = input.target ?? 3 + records.filter((r) => !r.target).length;
    records.push({
      ...input,
      lng: place.lng,
      lat: place.lat,
      number,
      created_at: new Date().toISOString(),
    });
    await persist('reports.json', records);
    return { number };
  });
}
export async function mockPreflight(
  input: Pick<Submission, 'requestId' | 'device'>,
): Promise<Receipt | null> {
  const records = await rows();
  const prior = records.find((r) => r.requestId === input.requestId);
  if (prior) return { number: prior.number };
  if (
    records.filter((r) => r.device === input.device && Date.parse(r.created_at) > Date.now() - 3600000)
      .length >= 5
  )
    return { error: 'limit' };
  return null;
}
