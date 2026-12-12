import 'server-only';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { mockFolder } from '../hoa/demo';
import { base } from '../data';
import { serviceHeaders } from './auth';
import { HoaError } from '../hoa/types';

export const maxPdf = 15 * 1024 * 1024;
export async function checkedPdf(file: File) {
  if (file.type !== 'application/pdf' || !file.size || file.size > maxPdf) throw new HoaError('badPdf');
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || !bytes.subarray(-1024).includes('%%EOF'))
    throw new HoaError('badPdf');
  const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib');
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    if (!pdf.getPageCount() || pdf.getPageCount() > 500) throw new Error();
    for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
      if (
        obj instanceof PDFDict &&
        ['OpenAction', 'AA', 'JS', 'JavaScript', 'EmbeddedFiles', 'RichMediaContent', 'Launch'].some(
          (name) => obj.has(PDFName.of(name)),
        )
      )
        throw new Error();
    }
  } catch {
    throw new HoaError('badPdf');
  }
  return bytes;
}
export async function checkedImage(file: FormDataEntryValue | null, limit: 320 | 1600) {
  if (!(file instanceof File) || !file.size || file.size > 512000) throw new HoaError('invalidCommand');
  const b = Buffer.from(await file.arrayBuffer());
  const webp =
    file.type === 'image/webp' &&
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.toString('latin1', 8, 12) === 'WEBP';
  const jpeg = file.type === 'image/jpeg' && b.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (!webp && !jpeg) throw new HoaError('invalidCommand');
  try {
    const image = sharp(b, { limitInputPixels: limit ** 2, failOn: 'warning' });
    const meta = await image.metadata();
    if (
      meta.format !== (webp ? 'webp' : 'jpeg') ||
      meta.width > limit ||
      meta.height > limit ||
      (meta.pages ?? 1) > 1
    )
      throw new Error();
    for (const quality of [86, 62]) {
      const bytes = await image.clone().rotate().webp({ quality }).toBuffer();
      if (bytes.length <= 512000) return bytes;
    }
  } catch {
    throw new HoaError('invalidCommand');
  }
  throw new HoaError('invalidCommand');
}
export async function saveImage(bytes: Buffer, requestId: string) {
  const name = createHash('sha256').update(requestId).update(bytes).digest('hex') + '.webp';
  if (!bytes.length || bytes.length > 512000) throw new HoaError('invalidCommand');
  if (!base) {
    if (process.env.NODE_ENV === 'production') throw new HoaError('unavailable', 503);
    await mkdir(mockFolder, { recursive: true });
    await writeFile(path.join(mockFolder, name), bytes);
    return '/api/photos/' + name;
  }
  const bucket = base + '/storage/v1/object';
  const r = await fetch(bucket + '/issue-photos/' + name, {
    method: 'POST',
    headers: { ...serviceHeaders(), 'Content-Type': 'image/webp', 'x-upsert': 'true' },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!r.ok) throw new HoaError('unavailable', 503);
  return bucket + '/public/issue-photos/' + name;
}
