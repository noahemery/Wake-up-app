// Keeps a copy of the app on the phone, so the alarm opens fast and works with no connection.
//
// Everything is served from the saved copy, and a new version is saved whole before it
// replaces the old one, so a slow connection can't mix files from two versions.
// CHANGE `APP` ON EVERY RELEASE, or phones keep the old version. Change `LIB` when lib/ changes.
const APP = 'app-v2', LIB = 'lib-v1';
const APP_FILES = ['./', 'style.css', 'app.js', 'pushups.js', 'icon.png'];
const LIB_FILES = ['lib/html5-qrcode.min.js', 'lib/fonts/nunito-latin-wght-normal.woff2'];

async function save(name, files) {
  const cache = await caches.open(name);
  await cache.addAll(files.map((f) => new Request(f, { cache: 'reload' })));
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(Promise.all([save(APP, APP_FILES), save(LIB, LIB_FILES)]));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => /^(app|lib)-v/.test(k) && k !== APP && k !== LIB).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const inLib = url.pathname.includes('/lib/');
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith((async () => {
    const cache = await caches.open(inLib ? LIB : APP);
    const saved = await cache.match(key, { ignoreSearch: true });
    if (saved) return saved;
    const res = await fetch(e.request);
    if (inLib && res.status === 200) cache.put(e.request, res.clone()); // the push-up model is saved on first use
    return res;
  })());
});
