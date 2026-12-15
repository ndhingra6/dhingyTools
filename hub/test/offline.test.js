// The installable app: offline-files.js is current, the manifest is valid,
// every tool loads the install script, and sw.js caches and answers the
// right requests (tested with a small fake browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, listFiles, render, current } from '../scripts/offline-files.mjs';

test('offline-files.js lists every file of the site (run `npm run offline` if this fails)', async () => {
  const urls = await listFiles();
  assert.equal(await current(), render(urls), 'offline-files.js is out of date: run `cd hub && npm run offline` and commit it');
  assert.equal(urls[0], './');
  for (const u of ['manifest.webmanifest', 'hub/shopping.html', 'hub/js/install.js', 'friend-atlas/public/', 'friend-atlas/public/data/us-cities.json']) {
    assert.ok(urls.includes(u), `${u} should be saved for offline use`);
  }
  for (const u of urls) {
    assert.ok(!/(^|\/)(server|test|node_modules|downloads)\//.test(u), `${u} should not be saved`);
    assert.ok(!u.endsWith('index.html'), `${u}: folders are listed without index.html`);
  }
});

test('the manifest is valid and its icons and shortcuts exist', async () => {
  const m = JSON.parse(await readFile(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some(i => i.sizes === '192x192'));
  assert.ok(m.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  const urls = await listFiles();
  for (const i of m.icons) await access(path.join(ROOT, i.src));
  for (const s of m.shortcuts) assert.ok(urls.includes(s.url), `shortcut ${s.url} should be a saved page`);
  const home = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(home, /<link rel="manifest" href="manifest.webmanifest">/);
  assert.match(home, /<script type="module" src="hub\/js\/install.js"><\/script>/);
});

test('every tool page loads the install script', async () => {
  for (const ent of await readdir(ROOT, { withFileTypes: true })) {
    const page = path.join(ROOT, ent.name, 'public', 'index.html');
    let html;
    try { html = await readFile(page, 'utf8'); } catch { continue; }
    if (/http-equiv="refresh"/.test(html)) continue; // a redirect page
    assert.match(html, /<script type="module" src="\.\.\/\.\.\/hub\/js\/install\.js"><\/script>/, `${ent.name}/public/index.html should load ../../hub/js/install.js`);
  }
  assert.match(await readFile(path.join(ROOT, 'hub', 'shopping.html'), 'utf8'), /src="js\/install.js"/);
});

// --- sw.js in a fake browser ---------------------------------------------
const SITE = 'https://example.github.io/dhingyTools/';

class BasicResponse extends Response {
  get type() { return 'basic'; }
  clone() { return Object.setPrototypeOf(super.clone(), BasicResponse.prototype); }
}

function fakeCaches() {
  const stores = new Map();
  const keyOf = k => (typeof k === 'string' ? k : k.url);
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async put(k, res) { m.set(keyOf(k), res); },
      async match(k, opts = {}) {
        const key = keyOf(k);
        let res = m.get(key);
        if (!res && opts.ignoreSearch) {
          const bare = key.split('?')[0];
          for (const [kk, v] of m) if (kk.split('?')[0] === bare) { res = v; break; }
        }
        return res ? res.clone() : undefined;
      },
    };
  };
  return {
    stores, open,
    async keys() { return [...stores.keys()]; },
    async delete(n) { return stores.delete(n); },
    async has(n) { return stores.has(n); },
  };
}

async function loadWorker() {
  const handlers = {};
  const net = { online: true, body: url => `fresh ${url}`, calls: [] };
  const caches = fakeCaches();
  const self = {
    location: new URL('sw.js', SITE),
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const ctx = {
    self, caches, URL, Request, Response, Headers, Promise, console: { warn() {}, log() {} }, setTimeout, clearTimeout, Date,
    fetch: async req => {
      const url = typeof req === 'string' ? req : req.url;
      net.calls.push(url);
      if (!net.online) throw new TypeError('Failed to fetch');
      return new BasicResponse(net.body(url), { status: 200, headers: { 'Content-Type': 'text/html' } });
    },
  };
  ctx.importScripts = async () => {};
  vm.createContext(ctx);
  vm.runInContext(await readFile(path.join(ROOT, 'offline-files.js'), 'utf8'), ctx);
  vm.runInContext((await readFile(path.join(ROOT, 'sw.js'), 'utf8')).replace(/^importScripts\(.*\);$/m, ''), ctx);
  return { handlers, net, caches, files: ctx.self.OFFLINE_FILES, version: ctx.self.OFFLINE_VERSION };
}

const until = () => {
  const waits = [];
  return { waitUntil: p => waits.push(p), done: () => Promise.all(waits) };
};

async function install(w) {
  const ev = until();
  w.handlers.install(ev);
  await ev.done();
  const ev2 = until();
  w.handlers.activate(ev2);
  await ev2.done();
}

async function request(w, url, { mode = 'cors', method = 'GET' } = {}) {
  const ev = { request: { url: new URL(url, SITE).href, mode, method, headers: new Headers() }, ...until() };
  let answer = null;
  ev.respondWith = p => { answer = p; };
  w.handlers.fetch(ev);
  if (!answer) return null;
  const res = await answer;
  await ev.done();
  return res;
}

test('installing saves every listed file', async () => {
  const w = await loadWorker();
  await install(w);
  const saved = w.caches.stores.get('dhingytools-' + w.version);
  assert.equal(saved.size, w.files.length);
  assert.ok(saved.has(SITE));
  assert.ok(saved.has(SITE + 'pantry/public/js/app.js'));
});

test('offline, tools open from the saved copy, including links with a query string', async () => {
  const w = await loadWorker();
  await install(w);
  w.net.online = false;
  assert.equal(await (await request(w, SITE, { mode: 'navigate' })).text(), `fresh ${SITE}`);
  const page = await request(w, 'group-availability/public/index.html?e=abc123', { mode: 'navigate' });
  assert.equal(await page.text(), `fresh ${SITE}group-availability/public/`);
  const js = await request(w, 'budget-sleuth/public/js/app.js');
  assert.equal(await js.text(), `fresh ${SITE}budget-sleuth/public/js/app.js`);
});

test('online, the network answers first and the saved copy is updated', async () => {
  const w = await loadWorker();
  await install(w);
  w.net.body = url => `v2 ${url}`;
  const res = await request(w, 'meal-planner/public/js/app.js');
  assert.equal(await res.text(), `v2 ${SITE}meal-planner/public/js/app.js`);
  w.net.online = false;
  const again = await request(w, 'meal-planner/public/js/app.js');
  assert.equal(await again.text(), `v2 ${SITE}meal-planner/public/js/app.js`);
});

test('a page never saved shows the offline page; other files fail as normal', async () => {
  const w = await loadWorker();
  w.net.online = false;
  const page = await request(w, 'not-saved/', { mode: 'navigate' });
  assert.equal(page.status, 503);
  assert.match(await page.text(), /You're offline/);
  const js = await request(w, 'not-saved.js');
  assert.equal(js.type, 'error');
});

test('other sites, servers, downloads and non-GET requests are left alone', async () => {
  const w = await loadWorker();
  await install(w);
  assert.equal(await request(w, 'https://party-planner.onrender.com/api/parties/x'), null);
  assert.equal(await request(w, 'https://a.basemaps.cartocdn.com/light_all/4/3/6.png'), null);
  assert.equal(await request(w, 'https://example.github.io/other-site/'), null);
  assert.equal(await request(w, 'group-availability/public/api/events/x'), null);
  assert.equal(await request(w, 'api/events'), null);
  assert.equal(await request(w, 'downloads/friend-atlas.zip'), null);
  assert.equal(await request(w, 'party-planner/public/', { method: 'POST' }), null);
});

test('a new list of files replaces the old saved copy when it activates', async () => {
  const w = await loadWorker();
  await w.caches.open('dhingytools-oldversion');
  await w.caches.open('gift-planner-v3');
  await install(w);
  const names = await w.caches.keys();
  assert.ok(!names.includes('dhingytools-oldversion'));
  assert.ok(names.includes('gift-planner-v3'), "Gift Planner's own cache is left alone");
  assert.ok(names.includes('dhingytools-' + w.version));
});
