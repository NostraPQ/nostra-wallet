// The website wallet's offline helper. It keeps a copy of the page and its files, so the wallet opens without a
// connection (it can show the locked wallet and its address; sending needs the node). It never stores anything
// from /api, and never touches the wallet file, which lives in IndexedDB.
const CACHE = 'nostra-wallet-shell-v3';
const SHELL = ['/', '/ui/kit.css', '/ui/style.css', '/ui/buttons.js', '/ui/js/app.js', '/ui/fonts/geist.woff2', '/ui/fonts/instrument.woff2', '/ui/favicon.svg', '/ui/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

// Network first, so updates arrive at once; the saved copy only when the network fails.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/local/')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? caches.match('/') : Response.error())));
});
