import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createGeocoder } from '../server/geocode.js';

// Minimal HTTP client that keeps one session cookie, like a browser tab.
function client(base) {
  let cookie = '';
  return async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, body: json, headers: res.headers };
  };
}

function startServer(options) {
  const db = openDatabase(':memory:');
  const geocoder = {
    calls: 0,
    async geocode(a) {
      this.calls++;
      if (a.city === 'Nowhere') return null;
      if (a.city === 'Down') { const { GeocodeUnavailableError } = await import('../server/geocode.js'); throw new GeocodeUnavailableError('x'); }
      return { lat: 30.27, lng: -97.74, label: 'Austin, TX', state: 'TX', city: 'Austin', zip: '78701', source: 'census' };
    },
  };
  const app = createApp({ db, geocoder, options });
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, db, geocoder, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

let ctx;
before(async () => { ctx = await startServer({ registration: 'first-user' }); });
after(() => ctx.server.close());

test('first-user registration, login, logout', async () => {
  const alice = client(ctx.base);
  let r = await alice('GET', '/api/session');
  assert.deepEqual(r.body, { mode: 'server', user: null, registrationOpen: true });

  r = await alice('POST', '/api/auth/register', { username: 'alice', password: 'short' });
  assert.equal(r.status, 400);

  r = await alice('POST', '/api/auth/register', { username: 'alice', password: 'correct horse battery' });
  assert.equal(r.status, 201);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);

  r = await alice('GET', '/api/session');
  assert.equal(r.body.user.username, 'alice');
  assert.equal(r.body.registrationOpen, false);

  // Registration is now closed for everyone else.
  const mallory = client(ctx.base);
  r = await mallory('POST', '/api/auth/register', { username: 'mallory', password: 'password123' });
  assert.equal(r.status, 403);

  r = await alice('POST', '/api/auth/logout', {});
  assert.equal(r.status, 200);
  r = await alice('GET', '/api/friends');
  assert.equal(r.status, 401);

  r = await alice('POST', '/api/auth/login', { username: 'ALICE', password: 'wrong password' });
  assert.equal(r.status, 401);
  r = await alice('POST', '/api/auth/login', { username: 'ALICE', password: 'correct horse battery' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.username, 'alice');
});

test('friends CRUD, validation and import', async () => {
  const alice = client(ctx.base);
  await alice('POST', '/api/auth/login', { username: 'alice', password: 'correct horse battery' });

  let r = await alice('POST', '/api/friends', { name: '' });
  assert.equal(r.status, 400);
  assert.equal(r.body.fields.name, 'Name is required');

  r = await alice('POST', '/api/friends', {
    name: 'Bob Jones', occupation: 'Nurse', university: 'UT Austin', phone: '(512) 555-0100',
    street: '1100 Congress Ave', city: 'Austin', state: 'TX', zip: '78701', notes: 'College roommate',
    lat: 30.27, lng: -97.74, locationSource: 'geocoded', userId: 999,
  });
  assert.equal(r.status, 201);
  const bob = r.body.friend;
  assert.equal(bob.name, 'Bob Jones');
  assert.equal(bob.lat, 30.27);
  assert.ok(bob.id);

  r = await alice('PUT', `/api/friends/${bob.id}`, { ...bob, occupation: 'Doctor' });
  assert.equal(r.body.friend.occupation, 'Doctor');

  r = await alice('PUT', '/api/friends/does-not-exist', { name: 'X' });
  assert.equal(r.status, 404);

  r = await alice('POST', '/api/friends/import', { friends: [{ name: 'Cara' }, { name: '' }, { name: 'Dan', state: 'CA' }] });
  assert.deepEqual([r.body.imported, r.body.skipped], [2, 1]);

  r = await alice('GET', '/api/friends');
  assert.deepEqual(r.body.friends.map((f) => f.name), ['Bob Jones', 'Cara', 'Dan']);

  r = await alice('DELETE', `/api/friends/${bob.id}`);
  assert.equal(r.status, 200);
  r = await alice('DELETE', `/api/friends/${bob.id}`);
  assert.equal(r.status, 404);
});

test('users cannot see or change each other\'s friends', async () => {
  const open = await startServer({ registration: 'open' });
  try {
    const a = client(open.base);
    const b = client(open.base);
    await a('POST', '/api/auth/register', { username: 'anna', password: 'password-anna' });
    await b('POST', '/api/auth/register', { username: 'bert', password: 'password-bert' });
    const { body } = await a('POST', '/api/friends', { name: 'Secret Friend' });
    const id = body.friend.id;

    assert.deepEqual((await b('GET', '/api/friends')).body.friends, []);
    assert.equal((await b('PUT', `/api/friends/${id}`, { name: 'Hacked' })).status, 404);
    assert.equal((await b('DELETE', `/api/friends/${id}`)).status, 404);
    assert.equal((await a('GET', '/api/friends')).body.friends[0].name, 'Secret Friend');

    assert.equal((await b('POST', '/api/auth/register', { username: 'ANNA', password: 'password-x1' })).status, 409);
  } finally {
    open.server.close();
  }
});

test('cross-site requests and anonymous access are rejected', async () => {
  const alice = client(ctx.base);
  await alice('POST', '/api/auth/login', { username: 'alice', password: 'correct horse battery' });
  const r = await alice('POST', '/api/friends', { name: 'X' }, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);

  const anon = client(ctx.base);
  assert.equal((await anon('GET', '/api/friends')).status, 401);
  assert.equal((await anon('GET', '/api/geocode?city=Austin')).status, 401);
  assert.equal((await anon('GET', '/api/nope')).status, 404);
});

test('geocode endpoint', async () => {
  const alice = client(ctx.base);
  await alice('POST', '/api/auth/login', { username: 'alice', password: 'correct horse battery' });
  let r = await alice('GET', '/api/geocode?street=1100+Congress+Ave&city=Austin&state=TX');
  assert.equal(r.body.result.state, 'TX');
  r = await alice('GET', '/api/geocode?city=Nowhere');
  assert.equal(r.body.result, null);
  r = await alice('GET', '/api/geocode?city=Down');
  assert.equal(r.status, 502);
});

test('login is throttled after repeated failures', async () => {
  const s = await startServer({ registration: 'open' });
  try {
    const c = client(s.base);
    await c('POST', '/api/auth/register', { username: 'carl', password: 'password-carl' });
    for (let i = 0; i < 10; i++) await c('POST', '/api/auth/login', { username: 'carl', password: `bad-${i}` });
    const r = await c('POST', '/api/auth/login', { username: 'carl', password: 'password-carl' });
    assert.equal(r.status, 429);
  } finally {
    s.server.close();
  }
});

test('security headers and static files', async () => {
  const res = await fetch(`${ctx.base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.match(await res.text(), /Friend Atlas/);
});

test('server geocoder: Census first, Nominatim fallback, caching', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(new URL(url).host);
    const u = new URL(url);
    if (u.host.includes('census')) return Response.json({ result: { addressMatches: [] } });
    if (u.searchParams.get('street')) return Response.json([]);
    return Response.json([{ lat: '30.1', lon: '-97.1', display_name: 'Austin', address: { 'ISO3166-2-lvl4': 'US-TX' } }]);
  };
  const store = new Map();
  const g = createGeocoder({ fetch: fakeFetch, minIntervalMs: 0, cache: { get: (k) => store.get(k), put: (k, v) => store.set(k, v) } });
  const r = await g.geocode({ street: '1 Nope St', city: 'Austin', state: 'TX', zip: '' });
  assert.equal(r.approximate, true);
  assert.equal(r.state, 'TX');
  assert.deepEqual(calls, ['geocoding.geo.census.gov', 'nominatim.openstreetmap.org', 'nominatim.openstreetmap.org']);
  await g.geocode({ street: '1 Nope St', city: 'Austin', state: 'TX', zip: '' });
  assert.equal(calls.length, 3, 'second lookup is served from cache');

  const down = createGeocoder({ fetch: async () => { throw new Error('offline'); }, minIntervalMs: 0 });
  await assert.rejects(down.geocode({ city: 'Austin' }), /unavailable/);
});
