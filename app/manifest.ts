import type { MetadataRoute } from 'next';
import tokens from '@/design-freeze/v4.0/tokens.json';

const { color } = tokens;

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'QalaCheck',
    short_name: 'QalaCheck',
    id: '/',
    scope: '/',
    lang: 'ru',
    description:
      'Дворы Астаны · Қала аулалары. Заявки на ремонт и гарантии · Жөндеу өтінімдері мен кепілдіктер.',
    categories: ['utilities', 'navigation'],
    start_url: '/',
    display: 'standalone',
    theme_color: color['brand-primary'],
    background_color: color['bg-canvas'],
    icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
  };
}
