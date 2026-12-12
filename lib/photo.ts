import { distance } from './resident';
import type { Place } from './model';
import tokens from '@/design-freeze/v4.0/tokens.json';

export type Evidence = { full: Blob; thumb: Blob; captured_at: string; blur_score: number };
export const blurThreshold = 85;

const stampTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Almaty',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'shortOffset',
});

export function laplacianVariance(data: Uint8ClampedArray, width: number, height: number) {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++)
    gray[i] = data[4 * i] * 0.299 + data[4 * i + 1] * 0.587 + data[4 * i + 2] * 0.114;
  let sum = 0,
    squares = 0,
    count = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i];
      sum += v;
      squares += v * v;
      count++;
    }
  return count ? Math.max(0, squares / count - (sum / count) ** 2) : 0;
}

function scaled(image: ImageBitmap | HTMLCanvasElement, size: number) {
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, size / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * ratio));
  canvas.height = Math.max(1, Math.round(image.height * ratio));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context;
}

async function encode(canvas: HTMLCanvasElement) {
  for (const quality of [0.86, 0.77, 0.66, 0.52, 0.38, 0.25, 0.15]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    );
    if (!blob || blob.type !== 'image/webp') throw new Error('format');
    if (blob.size <= 500 * 1024) return blob;
  }
  throw new Error('size');
}

export async function processPhoto(
  file: File,
  zone: Pick<Place, 'lng' | 'lat' | 'short_code'>,
): Promise<Evidence> {
  if (!['image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('format');
  const tags = await import('exifr')
    .then(async ({ parse }) =>
      parse(await file.arrayBuffer(), {
        gps: true,
        exif: true,
        pick: ['DateTimeOriginal', 'GPSLatitude', 'GPSLongitude', 'GPSLatitudeRef', 'GPSLongitudeRef'],
      }),
    )
    .catch(() => null);
  const exifDate = tags?.DateTimeOriginal;
  const original = exifDate instanceof Date && Number.isFinite(exifDate.getTime());
  const date = original ? exifDate : new Date();
  const gps = { lat: Number(tags?.latitude), lng: Number(tags?.longitude) };
  // Avoid publishing unrelated home coordinates from a gallery photo.
  const close = Number.isFinite(gps.lat) && Number.isFinite(gps.lng) && distance(gps, zone) <= 50;
  const point = close ? gps : zone;
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const small = scaled(image, 320);
    const { width: w, height: h } = small.canvas;
    const blur_score = Math.round(laplacianVariance(small.getImageData(0, 0, w, h).data, w, h));
    const full = scaled(image, 1600);
    const { width, height } = full.canvas;
    const size = Math.min(width / 35, height / 10);
    const { year, month, day, hour, minute, second, timeZoneName } = Object.fromEntries(
      stampTime.formatToParts(date).map(({ type, value }) => [type, value]),
    );
    const stamp = `${year}-${month}-${day} ${hour}:${minute}:${second} ${timeZoneName.replace('GMT', 'UTC')}`;
    await document.fonts.load('500 14px "JetBrains Mono Variable"').catch(() => []);
    full.font = '500 ' + size + 'px "JetBrains Mono Variable",monospace';
    full.fillStyle = tokens.color['brand-primary'];
    full.fillRect(0, height - size * 3.3, width, size * 3.3);
    full.fillStyle = tokens.color['bg-surface'];
    full.fillText((original ? 'EXIF  ' : '') + stamp, size * 0.65, height - size * 2);
    full.fillText(
      (close ? 'GPS  ' : zone.short_code + '  ') + point.lat.toFixed(4) + ', ' + point.lng.toFixed(4),
      size * 0.65,
      height - size * 0.6,
      width - size,
    );
    const [fullBlob, thumb] = await Promise.all([
      encode(full.canvas),
      encode(scaled(full.canvas, 320).canvas),
    ]);
    return { full: fullBlob, thumb, captured_at: date.toISOString(), blur_score };
  } finally {
    image.close();
  }
}
