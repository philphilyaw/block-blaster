/* Dev placeholder service worker (replaced by scripts/stamp-sw.mjs in production builds) */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
