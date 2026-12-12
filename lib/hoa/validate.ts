import { z } from 'zod';
import { booleanValid } from '@turf/boolean-valid';
import { kinks } from '@turf/kinks';

import { categories } from '../model';
import { HoaError, transitions, type Board, type Command } from './types';

import { text, zoneCode as code, id as number, photoMeta } from '../domain/input';
const shape = z.strictObject({
  type: z.literal('Polygon'),
  coordinates: z
    .array(
      z
        .array(z.tuple([z.number().min(70.7).max(72.1), z.number().min(50.7).max(51.6)]))
        .min(4)
        .max(200),
    )
    .length(1),
});
export const commandSchema = z.discriminatedUnion('kind', [
  photoMeta.extend({ kind: z.literal('repair'), number }),
  z.strictObject({
    kind: z.literal('review'),
    number,
    action: z.enum(['confirm', 'request', 'start', 'resolve', 'merge']),
    target: number.optional(),
  }),
  z.strictObject({
    kind: z.literal('zone'),
    create: z.boolean(),
    zone: z.strictObject({
      short_code: code,
      name_ru: text,
      name_kk: text,
      category: z.enum(categories),
      geom: shape,
    }),
  }),
  z.strictObject({
    kind: z.literal('act'),
    code,
    contractor_name: text,
    contract_number: text,
    clause: text,
    acceptance_date: z.iso
      .date()
      .refine(
        (d) => d >= '1900-01-01' && d <= new Date(Date.now() + 18000000).toISOString().slice(0, 10),
      ),
    warranty_months: number.max(1200),
  }),
  z.strictObject({
    kind: z.literal('profile'),
    profile: z.strictObject({
      name: text,
      bin: z.string().regex(/^\d{12}$/),
      contact: text,
      signer: text,
    }),
  }),
]);
export function validate(board: Board, cmd: Command) {
  if (
    cmd.kind === 'repair' &&
    !board.tickets.some(
      (t) => t.human_id === cmd.number && board.zones.some((z) => z.short_code === t.code),
    )
  )
    throw new HoaError('forbidden', 403);
  if (cmd.kind === 'review') {
    const ticket = board.tickets.find((t) => t.human_id === cmd.number);
    if (!ticket || !board.zones.some((zone) => zone.short_code === ticket.code))
      throw new HoaError('forbidden', 403);
    if (!transitions[cmd.action].includes(ticket.status)) throw new HoaError('conflict', 409);
    if (
      cmd.action === 'merge' &&
      !board.tickets.some(
        (t) =>
          t.human_id === cmd.target &&
          t.code === ticket.code &&
          t.status !== 'resolved' &&
          t.human_id !== cmd.number,
      )
    )
      throw new HoaError('conflict', 409);
  }
  if (cmd.kind === 'zone') {
    const { geom, short_code } = cmd.zone;
    if (cmd.create === board.zones.some((z) => z.short_code === short_code))
      throw cmd.create ? new HoaError('conflict', 409) : new HoaError('forbidden', 403);
    const ring = geom.coordinates[0];
    const area = ring.slice(1).reduce((sum, [x, y], i) => sum + (x - ring[i][0]) * (y + ring[i][1]), 0);
    if (
      new Set(ring.slice(1).map((p) => p.join(','))).size !== ring.length - 1 ||
      !booleanValid(geom) ||
      kinks(geom).features.length ||
      !area
    )
      throw new HoaError('badShape');
  }
  if (cmd.kind === 'act' && !board.zones.some((z) => z.short_code === cmd.code))
    throw new HoaError('forbidden', 403);
}
