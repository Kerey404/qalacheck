import { z } from 'zod';
import { parseBounds } from '../model';
export const zoneCode = z.string().regex(/^[A-Z0-9]{2,16}-[A-Z0-9]{1,16}$/);
export const id = z.number().int().positive().max(2147483647);
export const text = z
  .string()
  .trim()
  .min(1)
  .max(140)
  .regex(/^[^<>\p{Cc}\p{Cf}]+$/u);
export const court = z.union([z.uuid(), z.string().regex(/^[A-Z0-9-]{1,33}$/)]).optional();
export const requestedCourt = (r: Request) =>
  court.parse(new URL(r.url).searchParams.get('court') ?? undefined);
export const workspaceQuery = z.strictObject({ court });
export const documentQuery = z
  .strictObject({
    court,
    type: z.enum(['pdf', 'svg', 'claim', 'act']),
    lang: z.enum(['ru', 'kk']).default('ru'),
    id: z.string().max(36),
  })
  .refine((q) =>
    q.type === 'claim'
      ? /^[1-9]\d{0,9}$/.test(q.id) && id.safeParse(Number(q.id)).success
      : q.type === 'act'
        ? z.uuid().safeParse(q.id)
        : zoneCode.safeParse(q.id).success,
  );
export const viewportQuery = z.strictObject({
  bbox: z
    .string()
    .max(100)
    .transform(
      (s, ctx) =>
        parseBounds(s) ?? (ctx.addIssue({ code: 'custom', message: 'invalid_bbox' }), z.NEVER),
    ),
});
export const searchQuery = z.strictObject({
  q: z
    .string()
    .trim()
    .max(100)
    .regex(/^[^<>\p{Cc}]*$/u)
    .default(''),
});
export const photoMeta = z.strictObject({
  captured_at: z.iso.datetime({ offset: true }),
  blur_score: z.number().min(0).max(2000000),
});
export const report = z.strictObject({
  requestId: z.uuidv4(),
  device: z.uuidv4(),
  code: zoneCode,
  target: id.nullable(),
  description: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((v) => !/[\p{Cc}\p{Cf}]/u.test(v.replace(/[\n\r\t]/g, ''))),
  seen: z.array(id).max(5),
  defect: photoMeta,
  overview: photoMeta.optional(),
});
export function params<T>(request: Request, schema: z.ZodType<T>): T {
  const q = new URL(request.url).searchParams;
  if (new Set(q.keys()).size !== q.size) throw new z.ZodError([]);
  return schema.parse(Object.fromEntries(q));
}
export const noParams = z.strictObject({});
export const managerLogin = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});
