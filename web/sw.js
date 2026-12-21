// The website wallet's offline helper. It keeps a copy of the page and its files, so the wallet opens without a
// connection (it can show the locked wallet and its address; sending needs the node). It never stores anything
// from /api, and never touches the wallet file, which lives in IndexedDB.
const CACHE = 'nostra-wallet-shell-v6'; // v6 (19c): drops every copy older versions kept
const SHELL = ['/', '/ui/kit.css', '/ui/style.css', '/ui/buttons.js', '/ui/js/app.js', '/ui/js/boot-theme.js', '/ui/js/load.js', '/ui/fonts/geist.woff2', '/ui/fonts/instrument.woff2', '/ui/favicon.svg', '/ui/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

// The saved copy passes only if its bytes have exactly the hash the page asked for (sha256/384/512-<base64>).
const ALG = { sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512' };
async function same(res, integrity) {
  const tokens = integrity.trim().split(/\s+/).map(t => t.match(/^(sha256|sha384|sha512)-([A-Za-z0-9+/=]+)/)).filter(Boolean);
  if (!tokens.length) return false;
  const body = await res.clone().arrayBuffer();
  for (const [, alg, want] of tokens) {
    const got = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest(ALG[alg], body))));
    if (got === want) return true;
  }
  return false;
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/local/')) return;
  const net = () => fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  });
  // A file the page names by its hash (every script and style sheet in index.html): the saved copy is used at once
  // when it has exactly that hash, so it can never be an old one. That makes a second visit open without waiting on
  // the network for the code. A copy with another hash, or none, goes to the network as below.
  if (e.request.integrity) {
    e.respondWith((async () => {
      const kept = await caches.match(e.request, { ignoreSearch: true });
      if (kept && await same(kept, e.request.integrity).catch(() => false)) return kept;
      return net().catch(() => kept ?? Response.error());
    })());
    return;
  }
  // Everything else (the page itself, the key worker, pictures, fonts): network first, so updates arrive at once; the saved
  // copy only when the network fails. A file asked for by its version (?v=…, like the key worker) gets only the copy of that
  // very version, never another one's (report WL-05, 20 Dec).
  const exact = url.searchParams.has('v');
  e.respondWith(net().catch(async () => (await caches.match(e.request, { ignoreSearch: !exact })) ?? (e.request.mode === 'navigate' ? caches.match('/') : Response.error())));
});
