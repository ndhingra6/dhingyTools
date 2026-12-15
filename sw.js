// dhingyTools service worker: lets the installed app open every tool with
// no connection.
//
// - When it installs, it saves every file in offline-files.js (the home
//   page, every tool's public/ folder and the hub code).
// - Online, every request goes to the network first, so you always get the
//   newest version of the site, and the saved copy is updated as it goes.
//   If the network fails, or takes more than a few seconds, the saved copy
//   is used instead.
// - When the home page opens online, all saved files are checked for
//   updates in the background, at most every 12 hours, so tools you haven't
//   opened lately are up to date the next time you're offline.
// - Only this site's own files are saved. Anything on another site (map
//   tiles, fonts, the optional Friend Atlas, Group Availability and Party
//   Planner servers), anything under /api/, anything that isn't a GET and
//   downloads/ are passed straight through and never saved.
//
// offline-files.js is generated: run `cd hub && npm run offline` after
// adding or removing files. A new list installs a fresh copy by itself.
importScripts('offline-files.js');

const PREFIX = 'dhingytools-';
const CACHE = PREFIX + self.OFFLINE_VERSION;
const META = PREFIX + 'meta';
const BASE = new URL('./', self.location.href);
const NETWORK_WAIT_MS = 4000;
const REFRESH_EVERY_MS = 12 * 60 * 60 * 1000;

const OFFLINE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Offline</title>
<style>body{font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f6f3;color:#1d2420;text-align:center;padding:24px}
a{color:#3f7d6e;font-weight:600}@media (prefers-color-scheme:dark){body{background:#151b19;color:#e8eeeb}a{color:#7cc0ad}}</style></head>
<body><div><h1>You're offline</h1><p>This page hasn't been saved on this device yet.<br>Open it once with a connection and it will work offline after that.</p>
<p><a href="${BASE.pathname}">Back to dhingyTools</a></p></div></body></html>`;

// Which requests this worker handles. Everything else goes to the network
// untouched, exactly as if there were no service worker.
function handles(request) {
  if (request.method !== 'GET' || request.headers.has('range')) return false;
  const url = new URL(request.url);
  if (url.origin !== BASE.origin || !url.pathname.startsWith(BASE.pathname)) return false;
  const rest = url.pathname.slice(BASE.pathname.length);
  if (rest.startsWith('downloads/') || /(^|\/)api\//.test(rest)) return false;
  return true;
}

// The key a response is saved under. Pages are saved without their query
// string (event and party links carry it) and "x/index.html" as "x/".
function keyFor(request) {
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate') {
    url.search = '';
    if (url.pathname.endsWith('/index.html')) url.pathname = url.pathname.slice(0, -'index.html'.length);
  }
  return url.href;
}

// A navigation can't be answered with a response that followed a redirect,
// so save a clean copy.
async function cleanCopy(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

async function save(cache, key, res) {
  if (res.ok && res.type === 'basic') await cache.put(key, await cleanCopy(res));
}

async function fetchAll(cacheMode) {
  const cache = await caches.open(CACHE);
  const results = await Promise.allSettled(self.OFFLINE_FILES.map(async file => {
    const url = new URL(file, BASE).href;
    const res = await fetch(new Request(url, { cache: cacheMode, credentials: 'same-origin' }));
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    await save(cache, url, res);
  }));
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) console.warn(`dhingyTools: ${failed.length} file(s) not saved for offline use`, failed.map(f => String(f.reason)));
  const meta = await caches.open(META);
  await meta.put('last-refresh', new Response(String(Date.now())));
  return failed.length;
}

self.addEventListener('install', event => {
  event.waitUntil(fetchAll('reload').then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== META).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function refreshIfDue() {
  const meta = await caches.open(META);
  const last = Number(await (await meta.match('last-refresh'))?.text() || 0);
  if (Date.now() - last < REFRESH_EVERY_MS) return;
  await fetchAll('no-cache');
}

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'refresh') event.waitUntil(refreshIfDue());
});

async function respond(event) {
  const req = event.request;
  const key = keyFor(req);
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key) || await cache.match(key, { ignoreSearch: true });

  const network = fetch(req).then(async res => {
    if (res.ok) await save(cache, key, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  if (!cached) {
    return network.catch(() => req.mode === 'navigate'
      ? new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
      : Response.error());
  }
  let timer;
  const slow = new Promise(resolve => { timer = setTimeout(() => resolve(null), NETWORK_WAIT_MS); });
  const res = await Promise.race([network.catch(() => null), slow]);
  clearTimeout(timer);
  // A server error or no answer in time: use the saved copy.
  return res && res.status < 500 ? res : cached;
}

self.addEventListener('fetch', event => {
  if (handles(event.request)) event.respondWith(respond(event));
});
