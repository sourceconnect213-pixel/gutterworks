// A.D. Engineering Main Admin — offline-ready app shell.
// Pages and scripts: network first (always the newest version), the saved copy only when there is no signal.
// Never cached: the database / login / photo storage (Supabase) — admin data is always live.
const CACHE = 'ad-main-admin-v2';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './apple-touch-icon.png', '../config.js', '../admin/supabase.js', '../admin/logo-mark.png',
  './quote.html', './quote.js', './quote-doc.js', './quote-logo.jpg', './quote-title.png', './fonts/ADBonum-Regular.ttf', './fonts/ADBonum-Bold.ttf',
  '../vendor/jspdf/jspdf.umd.min.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;          // Supabase, fonts: straight to the network
  e.respondWith(fetch(req).then(res => {
    if (res.ok && SHELL.some(p => new URL(p, self.registration.scope).href === url.href.split('?')[0]))
      caches.open(CACHE).then(c => c.put(req, res.clone()));
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
