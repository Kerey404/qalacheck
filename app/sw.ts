import {
  Serwist,
  NetworkFirst,
  NetworkOnly,
  ExpirationPlugin,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [
    {
      // Never cache a duplicate check, a viewport or a submission.
      matcher: ({ request, url }) =>
        url.origin === self.location.origin &&
        !url.search &&
        ((request.mode === 'navigate' &&
          (url.pathname === '/' || /^\/z\/[A-Z0-9-]+$/i.test(url.pathname))) ||
          /^\/api\/zones\/[A-Z0-9-]+$/i.test(url.pathname)),
      handler: new NetworkFirst({
        cacheName: 'resident-public-v1',
        networkTimeoutSeconds: 4,
        plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 86400 })],
      }),
    },
    { matcher: ({ request }) => request.mode === 'navigate', handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [{ url: '/offline.html', matcher: ({ request }) => request.mode === 'navigate' }],
  },
}).addEventListeners();
