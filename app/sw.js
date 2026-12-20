// Keeps a copy of the app itself on the phone, so it opens without internet. Patient data never passes through here.
// The server fills in the version and the file list.
const NAME = 'app-__VERSION__', FILES = '__FILES__';

addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((n) => n !== NAME).map((n) => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(url.pathname)) return;
  e.respondWith(caches.open(NAME).then((c) => c.match(url.pathname)).then((hit) => hit ?? fetch(e.request)));
});
