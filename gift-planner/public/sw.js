// Offline support for the installed app. The app's own files are cached
// when the service worker installs; after that each request is answered
// from the cache straight away and refreshed from the network in the
// background, so the next visit gets any update. Bump VERSION when the list
// of files changes. Other sites (Anthropic, stores) are never cached.
const VERSION = 'gift-planner-v3';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'favicon.svg', 'css/app.css',
  'js/app.js', 'js/atlas.js', 'js/calendar.js', 'js/connect.js', 'js/ctx.js', 'js/dates.js', 'js/decor.js',
  'js/forms.js', 'js/icons.js', 'js/ideas.js', 'js/live.js', 'js/shop.js', 'js/store.js', 'js/theme.js',
  'js/ui.js', 'js/views.js', 'js/views-more.js', 'js/history.js', 'js/spending.js', 'js/santa.js', 'js/lists.js',
  'vendor/fonts/fraunces-normal.woff2', 'vendor/fonts/fraunces-italic.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('gift-planner-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.respondWith(caches.open(VERSION).then(async cache => {
    const key = req.mode === 'navigate' ? './' : req;
    const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const fresh = fetch(req).then(res => {
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    }).catch(() => cached || Response.error());
    if (cached) { event.waitUntil(fresh.catch(() => {})); return cached; }
    return fresh;
  }));
});
