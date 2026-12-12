import 'server-only';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { pointOnFeature } from '@turf/point-on-feature';
import { zones, places, issues } from '../fixtures';
import type { Submission, HistoryEntry, Photo } from '../resident';
import {
  activeAct,
  HoaError,
  statuses,
  type Act,
  type Board,
  type Command,
  type Court,
  type Plot,
  type Profile,
  type Case,
} from './types';
import { validate } from './validate';

const testRun = process.env.QALACHECK_TEST_RUN;
export const mockFolder =
  testRun && /^[0-9a-f-]{36}$/.test(testRun)
    ? path.join(process.cwd(), '.next', 'qa', testRun)
    : path.join(process.cwd(), '.qalacheck');
type Row = Submission & { number: number; created_at: string; lng?: number; lat?: number };
const courts: Court[] = places.map((p, i) => ({
  id: p.short_code,
  name: p.courtyard,
  address: p.address,
  lng: p.lng,
  lat: p.lat,
  manager: i === 0 ? 'А. Сериков' : 'Демо',
}));
type Changes = {
  profiles: Record<string, Profile>;
  zones: (Plot & { court: string })[];
  acts: Act[];
  reviews: {
    number: number;
    event: HistoryEntry;
    photo?: Photo;
    target?: number;
    status?: Case['status'];
  }[];
};

async function load<T>(name: string, initial: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path.join(mockFolder, name), 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return initial;
    throw e;
  }
}
export const rows = () => load<Row[]>('reports.json', []);
const changes = () => load<Changes>('hoa.json', { profiles: {}, zones: [], acts: [], reviews: [] });
export async function persist(name: string, value: unknown) {
  await mkdir(mockFolder, { recursive: true });
  const dest = path.join(mockFolder, name);
  const tmp = dest + '.' + crypto.randomUUID();
  await writeFile(tmp, JSON.stringify(value));
  await rename(tmp, dest);
}
let pending = Promise.resolve();
export function serial<T>(fn: () => Promise<T>) {
  const result = pending.then(fn);
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}

function plots(state: Changes) {
  const edited = new Set(state.zones.map((z) => z.short_code));
  return [
    ...zones.filter((z) => !edited.has(z.short_code)).map((z) => ({ ...z, court: z.short_code })),
    ...state.zones,
  ];
}
export function centre(z: Plot) {
  const [lng, lat] = pointOnFeature(z.geom).geometry.coordinates;
  return { lng, lat };
}
export async function catalog() {
  return plots(await changes()).map((z) => {
    const c = courts.find((c) => c.id === z.court)!;
    return { ...z, ...centre(z), address: c.address, courtyard: c.name };
  });
}

function seed(index: number): Case {
  return {
    ...issues[index],
    code: places[index].short_code,
    description:
      index === 0
        ? 'Разошлось резиновое тартановое покрытие под левыми качелями, виден край бетонного основания.'
        : 'Ржавая горка и сломанный борт песочницы в общем дворе двух домов.',
    photos: [],
    created_at: '2026-07-01T05:00:00Z',
    events:
      index === 0
        ? [
            {
              event_type: 'status_confirmed',
              actor_role: 'hoa_manager',
              actor_name: 'А. Сериков',
              note: 'Поломка подтверждена при осмотре',
              created_at: '2026-07-02T06:00:00Z',
            },
          ]
        : [],
  };
}
export async function mockBoard(id = courts[0].id, state?: Changes): Promise<Board> {
  const court = courts.find((c) => c.id === id);
  if (!court) throw new HoaError('forbidden', 403);
  state ??= await changes();
  const local = plots(state).filter((z) => z.court === id);
  const acts = state.acts.filter((a) => local.some((z) => z.short_code === a.code));
  if (id === courts[0].id)
    acts.push({
      id: 'seed',
      code: id,
      acceptance_date: '2026-06-10',
      warranty_months: 12,
      contractor_name: 'ТОО «Астана-Двор Строй»',
      contract_number: '№ 5789-Г',
      clause: 'п. 4.2 договора',
      document: null,
    });
  const tickets = [seed(courts.indexOf(court))];
  for (const r of await rows()) {
    if (r.target) {
      const ticket = tickets.find((t) => t.human_id === r.target);
      ticket?.photos.push(...r.photos);
      ticket?.events.push({
        event_type: 'photo_added',
        actor_role: 'resident',
        note: r.description,
        created_at: r.created_at,
      });
    } else {
      const z = local.find((z) => z.short_code === r.code);
      if (z)
        tickets.unshift({
          human_id: r.number,
          description: r.description,
          status: 'submitted',
          created_at: r.created_at,
          photos: r.photos,
          events: [],
          code: r.code,
          ...(r.lng == null || r.lat == null ? centre(z) : { lng: r.lng, lat: r.lat }),
        });
    }
  }
  for (const r of state.reviews) {
    const ticket = tickets.find((t) => t.human_id === r.number);
    if (!ticket) continue;
    if (r.photo) ticket.photos.push(r.photo);
    if (r.status) ticket.status = r.status;
    if (r.target) {
      const into = tickets.find((t) => t.human_id === r.target)!;
      into.photos.push(...ticket.photos);
      into.events.push({ ...r.event, note: '№' + ticket.human_id });
      tickets.splice(tickets.indexOf(ticket), 1);
    } else ticket.events.push(r.event);
  }
  for (const ticket of tickets) ticket.events.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return {
    demo: true,
    courts,
    court,
    profile: state.profiles[id] ?? null,
    zones: local,
    acts,
    tickets,
  };
}

export function updateMock(id: string, cmd: Command, document: string | null, photo?: Photo) {
  return serial(async () => {
    const state = await changes();
    const board = await mockBoard(id, state);
    validate(board, cmd);
    switch (cmd.kind) {
      case 'profile':
        state.profiles[id] = cmd.profile;
        break;
      case 'zone': {
        if (cmd.create && plots(state).some((z) => z.short_code === cmd.zone.short_code))
          throw new HoaError('conflict', 409);
        state.zones = state.zones.filter((z) => z.short_code !== cmd.zone.short_code);
        state.zones.push({ ...cmd.zone, court: id });
        break;
      }
      case 'act':
        state.acts.unshift({ ...cmd, id: crypto.randomUUID(), document });
        break;
      case 'repair':
        if (!photo) throw new HoaError('invalidCommand');
        state.reviews.push({
          number: cmd.number,
          photo,
          event: {
            event_type: 'after_repair_added',
            actor_role: 'hoa_manager',
            actor_name: board.court.manager,
            created_at: new Date().toISOString(),
          },
        });
        break;
      case 'review': {
        const status = statuses[cmd.action];
        const event_type = status
          ? 'status_' + status
          : cmd.action === 'request'
            ? 'overview_requested'
            : 'issues_merged';
        state.reviews.push({
          number: cmd.number,
          status,
          target: cmd.action === 'merge' ? cmd.target : undefined,
          event: {
            event_type,
            actor_name: board.court.manager,
            actor_role: 'hoa_manager',
            created_at: new Date().toISOString(),
          },
        });
      }
    }
    await persist('hoa.json', state);
  });
}

export function publicContract(board: Board, code: string) {
  const contract = activeAct(board.acts, code);
  if (!contract) return null;
  const { acceptance_date, warranty_months, contract_number, contractor_name } = contract;
  return { acceptance_date, warranty_months, contract_number, contractor_name };
}
