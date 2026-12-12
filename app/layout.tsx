import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import './resident.css';
import tokens from '@/design-freeze/v4.0/tokens.json';

export const metadata: Metadata = {
  title: 'QalaCheck',
  applicationName: 'QalaCheck',
  appleWebApp: { capable: true, title: 'QalaCheck', statusBarStyle: 'default' },
  icons: { icon: '/qala.svg', apple: '/icon-192.png' },
};
export const viewport: Viewport = { viewportFit: 'cover', themeColor: tokens.color['brand-primary'] };

export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={await getLocale()}>
      <body className="bg-bg-canvas font-sans text-body text-ink-primary">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
