import 'server-only';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { zoneSvg, signContent } from '../domain/sign';
import {
  Document,
  Font,
  Image as PdfImage,
  Page,
  Text,
  View,
  renderToBuffer,
} from '@react-pdf/renderer';
import QR from 'qrcode';
import sharp from 'sharp';
import tokens from '@/design-freeze/v4.0/tokens.json';
import { base } from '../data';
import { mockFolder } from './demo';
import { activeAct, HoaError, zoneTitle, type Board } from './types';
import { warranty } from '../resident';

import { bounded } from '../server/http';
const safeText = (value: string) =>
  value
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replaceAll('<', '‹')
    .replaceAll('>', '›');
const c = tokens.color;
const ink = c['brand-primary'],
  muted = c['ink-secondary'],
  rule = c['border-strong'];
const root = path.join(process.cwd(), 'node_modules', '@expo-google-fonts');
const font = path.join(root, 'inter', '400Regular', 'Inter_400Regular.ttf');
const bold = path.join(root, 'inter', '600SemiBold', 'Inter_600SemiBold.ttf');
const mono = path.join(root, 'jetbrains-mono', '500Medium', 'JetBrainsMono_500Medium.ttf');
Font.register({ family: 'Inter', fonts: [{ src: font }, { src: bold, fontWeight: 600 }] });
Font.register({ family: 'JetBrains', src: mono });
const page = { fontFamily: 'Inter', fontSize: 11, color: ink, padding: 48 };
const metadata = { fontFamily: 'JetBrains', fontSize: 10, color: muted };
const title = { fontWeight: 600 as const, fontSize: 22, marginBottom: 12 };

export async function sign(board: Board, code: string, origin: string, format: 'pdf' | 'svg') {
  if (!/^[A-Z0-9]{2,16}-[A-Z0-9]{1,16}$/.test(code)) throw new HoaError('invalidCommand');
  const zone = board.zones.find((z) => z.short_code === code);
  if (!zone) throw new HoaError('forbidden', 403);
  if (format === 'svg') return zoneSvg(zone, origin);
  const { url, top, bottom, kk, ru, options } = signContent(code, origin);
  const png = await QR.toDataURL(url, { ...options, width: 1200 });
  return renderToBuffer(
    <Document title={'QalaCheck · ' + code}>
      <Page size="A4" style={{ ...page, textAlign: 'center', alignItems: 'center' }}>
        <Text style={{ ...title, fontSize: 20, marginTop: 8, marginBottom: 42 }}>QalaCheck</Text>
        <Text style={{ ...title, fontSize: 27 }}>{top}</Text>
        <Text style={{ ...title, fontSize: 27 }}>{bottom}</Text>
        <PdfImage src={png} style={{ width: 360, height: 360, marginVertical: 14 }} />
        <Text
          style={{
            fontFamily: 'JetBrains',
            fontSize: Math.min(38, 750 / code.length),
            marginBottom: 35,
          }}
        >
          {code}
        </Text>
        <Text style={{ fontSize: 15, marginBottom: 9 }}>{kk}</Text>
        <Text style={{ fontSize: 15 }}>{ru}</Text>
        <Text style={{ ...metadata, marginTop: 42, fontSize: Math.min(11, 740 / url.length) }}>
          {url}
        </Text>
      </Page>
    </Document>,
  );
}

async function evidence(url: string) {
  let image: Buffer;
  if (!base && /^\/api\/photos\/[a-f0-9]{64}\.webp$/.test(url)) {
    image = await readFile(path.join(mockFolder, path.basename(url)));
  } else if (
    base &&
    url === base + '/storage/v1/object/public/issue-photos/' + url.slice(url.lastIndexOf('/') + 1) &&
    /^[a-f0-9]{64}\.webp$/.test(url.slice(url.lastIndexOf('/') + 1))
  ) {
    const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new HoaError('lostPhoto', 502);
    image = await bounded(r, 512000);
  } else throw new HoaError('lostPhoto');
  return sharp(image, { limitInputPixels: 1600 * 1600 })
    .resize({ width: 1300, height: 1450, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 87 })
    .toBuffer();
}

export async function claim(board: Board, number: number, lang: 'ru' | 'kk') {
  const item = board.tickets.find((t) => t.human_id === number);
  if (!item) throw new HoaError('forbidden', 403);
  const zone = board.zones.find((z) => z.short_code === item.code);
  if (!zone) throw new HoaError('forbidden', 403);
  const act = activeAct(board.acts, item.code);
  const org = board.profile;
  const l = (ru: string, kk: string) => (lang === 'kk' ? kk : ru);
  const draft =
    board.demo ||
    !org ||
    !act?.acceptance_date ||
    !act.clause ||
    !act.contract_number ||
    !act.warranty_months;
  const stamp = new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Almaty', dateStyle: 'medium' });
  const heading = l('Претензия по гарантии', 'Кепілдік бойынша талап');
  const fields = [
    [l('Кому', 'Кімге'), act?.contractor_name],
    [l('От кого', 'Кімнен'), org?.name ?? board.court.name],
    [l('БИН', 'БСН'), org?.bin],
    [l('Контакты', 'Байланыс'), org?.contact],
    [l('Объект', 'Нысан'), board.court.address + ' · ' + zoneTitle(zone, lang)],
    [
      l('Договор и пункт', 'Шарт және тармақ'),
      [act?.contract_number, act?.clause].filter(Boolean).join(' · '),
    ],
    [l('Дата приёмки', 'Қабылдау күні'), act?.acceptance_date],
    [l('Гарантия до', 'Кепілдік мерзімі'), warranty(act)?.end],
  ];
  const gps = item.lat.toFixed(5) + ', ' + item.lng.toFixed(5);
  const photos = item.photos.filter((p) => p.photo_type !== 'after_repair');
  if (photos.length > 40) throw new HoaError('lostPhoto', 413);
  const files = [];
  for (const photo of photos) {
    try {
      files.push(await evidence(photo.url_full));
    } catch {
      throw new HoaError('lostPhoto', 502);
    }
  }
  const header = (
    <View
      fixed
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderBottom: '1pt solid ' + rule,
        paddingBottom: 12,
        marginBottom: 26,
      }}
    >
      <Text style={{ fontWeight: 600 }}>QalaCheck {draft ? l('  /  Черновик', '  /  Жоба') : ''}</Text>
      <Text style={metadata}>
        {safeText(item.code)} / №{number} / {stamp.format(new Date())}
      </Text>
    </View>
  );
  const footer = (
    <Text
      fixed
      style={{ ...metadata, position: 'absolute', bottom: 28, right: 48 }}
      render={({ pageNumber, totalPages }) => pageNumber + ' / ' + totalPages}
    />
  );
  return renderToBuffer(
    <Document title={heading + ' №' + number} language={lang}>
      <Page size="A4" style={page}>
        {header}
        <Text style={title}>{heading}</Text>
        {fields.map(([key, value]) => (
          <View
            key={key}
            wrap={false}
            style={{ flexDirection: 'row', borderBottom: '0.6pt solid ' + rule, paddingVertical: 7 }}
          >
            <Text style={{ width: 130, color: muted }}>{key}</Text>
            <Text
              style={{
                flex: 1,
                fontFamily: [fields[2][0], fields[6][0], fields[7][0]].includes(key)
                  ? 'JetBrains'
                  : 'Inter',
              }}
            >
              {safeText(value || '________________')}
            </Text>
          </View>
        ))}
        <Text style={{ fontSize: 13, fontWeight: 600, marginTop: 23, marginBottom: 8 }}>
          {l('Описание неисправности', 'Ақаудың сипаттамасы')}
        </Text>
        <Text style={{ lineHeight: 1.5 }}>{safeText(item.description || '—')}</Text>
        <Text style={{ ...metadata, marginTop: 10 }}>
          GPS · {gps} / {stamp.format(new Date(item.created_at))}
        </Text>
        <View wrap={false}>
          <Text style={{ lineHeight: 1.55, marginVertical: 18 }}>
            {l(
              'Просим осмотреть указанный объект, устранить выявленную неисправность в рамках гарантийных обязательств по договору и письменно сообщить о сроках и результатах работ.',
              'Көрсетілген нысанды қарап, шарттағы кепілдік міндеттемелері аясында анықталған ақауды жоюды және жұмыстың мерзімі мен нәтижесі туралы жазбаша хабарлауды сұраймыз.',
            )}
          </Text>
          <Text>
            {l('Приложено фотографий', 'Қоса берілген фото саны')} · {photos.length}
          </Text>
          <Text style={{ marginTop: 36 }}>
            {safeText(org?.signer || board.court.manager)} ____________________
          </Text>
        </View>
        {footer}
      </Page>
      {files.map((src, i) => (
        <Page key={i} size="A4" style={page}>
          {header}
          <Text style={title}>
            {l('Фотоприложение', 'Фотоқосымша')} {i + 1}
          </Text>
          <PdfImage src={src} style={{ width: 499, height: 555, objectFit: 'contain' }} />
          <Text style={{ ...metadata, marginTop: 12 }}>
            {l('Точка заявки', 'Өтінім нүктесі')} · GPS {gps} /{' '}
            {stamp.format(new Date(photos[i].captured_at))}
          </Text>
          {footer}
        </Page>
      ))}
    </Document>,
  );
}
