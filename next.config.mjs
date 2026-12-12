import withSerwistInit from '@serwist/next';
import createNextIntlPlugin from 'next-intl/plugin';
import { fileURLToPath } from 'node:url';

const withIntl = createNextIntlPlugin();
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV !== 'production',
  reloadOnOnline: false,
  cacheOnNavigation: false,
  globPublicPatterns: ['offline.html', 'qala.svg', 'icon-*.png', 'demo-*.svg'],
});

export default withSerwist(
  withIntl({
    outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
    devIndicators: false,
    async headers() {
      return [
        {
          source: '/:path*',
          headers: Object.entries({
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
            'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self), payment=()',
            ...(process.env.NODE_ENV === 'production'
              ? { 'Strict-Transport-Security': 'max-age=31536000' }
              : {}),
          }).map(([key, value]) => ({ key, value })),
        },
      ];
    },
    outputFileTracingIncludes: {
      '/api/hoa/document': [
        './node_modules/@expo-google-fonts/inter/400Regular/*.ttf',
        './node_modules/@expo-google-fonts/inter/600SemiBold/*.ttf',
        './node_modules/@expo-google-fonts/jetbrains-mono/500Medium/*.ttf',
      ],
    },
  }),
);
