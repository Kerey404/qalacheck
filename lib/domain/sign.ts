import 'server-only';
import QR from 'qrcode';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import tokens from '@/design-freeze/v4.0/tokens.json';
import type { Plot } from '../hoa/types';
const c = tokens.color;
const ink = c['brand-primary'];
const root = path.join(process.cwd(), 'node_modules', '@expo-google-fonts');
const bold = path.join(root, 'inter', '600SemiBold', 'Inter_600SemiBold.ttf');
const mono = path.join(root, 'jetbrains-mono', '500Medium', 'JetBrainsMono_500Medium.ttf');

export function signContent(code: string, origin: string) {
  const url = origin + '/z/' + encodeURIComponent(code);
  const top = 'Ақау туралы хабарлаңыз';
  const bottom = 'Сообщите о поломке';
  const kk = 'QR-кодты сканерлеңіз немесе аймақ кодын енгізіңіз';
  const ru = 'Сканируйте QR или введите код зоны';
  const options = {
    errorCorrectionLevel: 'M' as const,
    margin: 4,
    color: { dark: ink, light: c['bg-surface'] },
  };

  return { url, top, bottom, kk, ru, options };
}
export async function zoneSvg(zone: Plot, origin: string) {
  const code = zone.short_code;
  const { url, top, bottom, kk, ru, options } = signContent(code, origin);
  const qr = await QR.toString(url, { ...options, type: 'svg' });
  const clean = (s: string) =>
    s
      .normalize('NFC')
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const [sans, codeFont] = await Promise.all([readFile(bold, 'base64'), readFile(mono, 'base64')]);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 595 842">
      <title>${clean(zone.name_ru)} / ${clean(zone.name_kk)}</title>
      <style>@font-face{font-family:Inter;src:url(data:font/ttf;base64,${sans})}@font-face{font-family:JetBrains;src:url(data:font/ttf;base64,${codeFont})}</style>
      <rect width="595" height="842" fill="${c['bg-surface']}"/>
      <g text-anchor="middle" fill="${ink}" font-family="Inter, sans-serif">
      <text x="297" y="76" font-size="20">QalaCheck</text>
      <text x="297" y="148" font-size="27">${top}</text><text x="297" y="188" font-size="27">${bottom}</text>
      ${qr.replace('<svg ', '<svg x="117" y="215" width="360" height="360" ')}
      <text x="297" y="626" font-family="JetBrains, monospace" font-size="${Math.min(38, 750 / code.length)}">${clean(code)}</text>
      <text x="297" y="695" font-size="15">${kk}</text><text x="297" y="724" font-size="15">${ru}</text>
      <text x="297" y="786" font-size="${Math.min(12, 740 / url.length)}">${clean(url)}</text></g></svg>`);
}
