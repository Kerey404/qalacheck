import 'server-only';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

import { mockBoard, updateMock, mockFolder } from './demo';
import { HoaError, type Board, type Command } from './types';
import { validate } from './validate';

import { manager, connection, demo } from '../server/auth';
import { checkedPdf, checkedImage, saveImage, maxPdf } from '../server/media';
import { bounded } from '../server/http';
import type { Photo } from '../resident';
import sharp from 'sharp';

export async function workspace(request: Request, court?: string) {
  const user = await manager(request.headers);
  if (!user) return { board: await mockBoard(court), user: null };
  if (court && !user.courts.includes(court)) throw new HoaError('forbidden', 403);
  const { base, key } = connection();
  const db = createClient(base, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: user.bearer } },
  });
  const { data, error } = await db
    .rpc('hoa_board', { p_court: court ?? null })
    .abortSignal(AbortSignal.timeout(9000));
  if (error)
    throw new HoaError(
      error.code === '42501' ? 'forbidden' : 'unavailable',
      error.code === '42501' ? 403 : 503,
    );
  if (!data?.court?.id || !user.courts.includes(data.court.id) || (court && data.court.id !== court))
    throw new HoaError('forbidden', 403);
  return { board: data as Board, user };
}
export function presentation(board: Board) {
  return {
    ...board,
    acts: board.acts.map((a) => ({ ...a, document: a.document ? 'available' : null })),
  };
}
function service() {
  const { base, service } = connection();
  return createClient(base, service, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
const bucket = () => service().storage.from('hoa-acts');
async function savePdf(court: string, file: File) {
  const bytes = await checkedPdf(file);
  const name = crypto.randomUUID() + '.pdf';
  const key = court + '/' + name;
  if (demo()) {
    await mkdir(mockFolder, { recursive: true });
    await writeFile(path.join(mockFolder, name), bytes);
  } else {
    const { error } = await bucket().upload(key, bytes, { contentType: 'application/pdf' });
    if (error) throw new HoaError('unavailable', 502);
  }
  return key;
}
export async function actPdf(board: Board, id: string) {
  const key = board.acts.find(
    (a) => a.id === id && board.zones.some((z) => z.short_code === a.code),
  )?.document;
  if (!key || !key.startsWith(board.court.id + '/') || !/^[-\w]+\/[a-f0-9-]{36}\.pdf$/.test(key))
    throw new HoaError('forbidden', 403);
  if (demo()) return readFile(path.join(mockFolder, key.split('/')[1]));
  const { data, error } = await bucket().createSignedUrl(key, 45, { download: true });
  if (error || !data || new URL(data.signedUrl).origin !== new URL(connection().base).origin)
    throw new HoaError('unavailable', 502);
  const response = await fetch(data.signedUrl, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new HoaError('unavailable', 502);
  return bounded(response, maxPdf);
}

export async function apply(
  request: Request,
  scope: Awaited<ReturnType<typeof workspace>>,
  cmd: Command,
  file?: File,
) {
  const { user, board } = scope;
  const id = board.court.id;
  validate(board, cmd);
  if (file && cmd.kind !== 'repair' && cmd.kind !== 'act') throw new HoaError('invalidCommand');
  let photo: Photo | undefined;
  if (cmd.kind === 'repair') {
    if (!file) throw new HoaError('invalidCommand');
    const full = await checkedImage(file, 1600);
    const thumb = await sharp(full)
      .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
      .webp()
      .toBuffer();
    const uuid = crypto.randomUUID();
    photo = {
      url_full: await saveImage(full, uuid),
      url_thumb: await saveImage(thumb, uuid),
      photo_type: 'after_repair',
      captured_at: cmd.captured_at,
      blur_score: cmd.blur_score,
    };
  }
  const document = file && cmd.kind === 'act' ? await savePdf(id, file) : null;
  try {
    if (!user) await updateMock(id, cmd, document, photo);
    else {
      const { error } = await service()
        .rpc('hoa_execute', { p_manager: user.id, p_court: id, p: { ...cmd, document, photo } })
        .abortSignal(AbortSignal.timeout(10000));
      if (error)
        throw new HoaError(
          error.code === '42501' ? 'forbidden' : 'conflict',
          error.code === '42501' ? 403 : 409,
        );
    }
  } catch (e) {
    if (document && e instanceof HoaError) {
      if (user) await bucket().remove([document]);
      else await unlink(path.join(mockFolder, document.split('/')[1]));
    }
    throw e;
  }
  return (await workspace(request, id)).board;
}
