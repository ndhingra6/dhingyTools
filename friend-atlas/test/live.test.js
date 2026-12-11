import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { parseLocation, parseBasicAuth, trackerId, buildSetup } from '../server/live.js';

function client(base) {
  let cookie = '';
  return async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    let json = null;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { status: res.status, body: json, headers: res.headers };
  };
}

const basic = (u, p) => ({ Authorization: `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}` });
const phone = (base) => (setup, body, auth = basic(setup.username, setup.password)) => fetch(`${base}/api/owntracks`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...auth },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

let server, base;
before(async () => {
  const db = openDatabase(':memory:');
  const app = createApp({ db, geocoder: { geocode: async () => null }, options: { registration: 'open' } });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('parseLocation accepts OwnTracks location messages only', () => {
  const now = Date.UTC(2026, 0, 1);
  const p = parseLocation({ _type: 'location', lat: 40.7128, lon: -74.006, tst: now / 1000 - 60, acc: 12.4, batt: 81, vel: 0, tid: 'JD' }, now);
  assert.deepEqual(p, { lat: 40.7128, lng: -74.006, accuracy: 12, battery: 81, velocity: 0, reportedAt: now - 60000, receivedAt: now });
  assert.equal(parseLocation({ _type: 'transition', lat: 1, lon: 1, tst: 1 }, now), null);
  assert.equal(parseLocation({ _type: 'location', lat: 91, lon: 1, tst: 1 }, now), null);
  assert.equal(parseLocation({ _type: 'location', lat: 1, lon: 1 }, now), null);
  assert.equal(parseLocation(null, now), null);
  // A phone clock that runs ahead is clamped to ours.
  assert.equal(parseLocation({ _type: 'location', lat: 1, lon: 1, tst: now / 1000 + 3600 }, now).reportedAt, now);
});

test('helpers', () => {
  assert.deepEqual(parseBasicAuth(`Basic ${Buffer.from('fa-1:p:w').toString('base64')}`), { user: 'fa-1', password: 'p:w' });
  assert.equal(parseBasicAuth('Bearer x'), null);
  assert.equal(trackerId('Jane Doe'), 'JD');
  assert.equal(trackerId('  '), 'FA');
  const local = buildSetup({ baseUrl: 'http://localhost:3000', deviceUser: 'u', secret: 's', friendName: 'Al' });
  assert.equal(local.url, 'http://localhost:3000/api/owntracks');
  assert.equal(local.warnings.length, 1);
  const prod = buildSetup({ baseUrl: 'https://friends.example.com/', deviceUser: 'u', secret: 's', friendName: 'Al' });
  assert.deepEqual(prod.warnings, []);
  const inline = decodeURIComponent(prod.link.split('inline=')[1]);
  const cfg = JSON.parse(Buffer.from(inline, 'base64').toString('utf8'));
  assert.equal(cfg._type, 'configuration');
  assert.equal(cfg.mode, 3);
  assert.equal(cfg.url, 'https://friends.example.com/api/owntracks');
  assert.equal(cfg.username, 'u');
  assert.equal(cfg.password, 's');
});

test('live share lifecycle: create, report, read, isolate, revoke', async () => {
  const alice = client(base);
  const bob = client(base);
  const send = phone(base);
  await alice('POST', '/api/auth/register', { username: 'alice', password: 'password-alice' });
  await bob('POST', '/api/auth/register', { username: 'bob', password: 'password-bob' });
  const { body: { friend } } = await alice('POST', '/api/friends', { name: 'Jane Doe', city: 'Denver', state: 'CO' });

  let r = await bob('POST', `/api/friends/${friend.id}/live-share`, {});
  assert.equal(r.status, 404, "another account can't share someone else's friend");

  r = await alice('POST', `/api/friends/${friend.id}/live-share`, {});
  assert.equal(r.status, 201);
  const setup = r.body.setup;
  assert.match(setup.url, /\/api\/owntracks$/);
  assert.match(setup.link, /^owntracks:\/\/\/config\?inline=/);
  assert.equal(setup.tid, 'JD');
  assert.equal(r.body.share.position, null);

  // Wrong password, unknown device, no auth.
  let p = await send(setup, { _type: 'location', lat: 1, lon: 1, tst: 1 }, basic(setup.username, 'nope'));
  assert.equal(p.status, 401);
  assert.match(p.headers.get('www-authenticate'), /^Basic/);
  p = await send(setup, { _type: 'location', lat: 1, lon: 1, tst: 1 }, {});
  assert.equal(p.status, 401);

  // Non-location messages and empty bodies are accepted and ignored.
  p = await send(setup, { _type: 'lwt', tst: 1 });
  assert.equal(p.status, 200);
  assert.deepEqual(await p.json(), []);
  p = await send(setup, '');
  assert.equal(p.status, 200);

  const tst = Math.floor(Date.now() / 1000);
  p = await send(setup, { _type: 'location', lat: 39.7392, lon: -104.9903, tst, acc: 25, batt: 64, tid: 'JD' });
  assert.equal(p.status, 200);
  assert.deepEqual(await p.json(), []);

  // An older queued report must not overwrite the newer one.
  await send(setup, { _type: 'location', lat: 10, lon: 10, tst: tst - 600 });

  r = await alice('GET', '/api/live');
  assert.equal(r.status, 200);
  assert.equal(r.body.shares.length, 1);
  const pos = r.body.shares[0].position;
  assert.equal(r.body.shares[0].friendId, friend.id);
  assert.deepEqual([pos.lat, pos.lng, pos.accuracy, pos.battery], [39.7392, -104.9903, 25, 64]);
  assert.equal(pos.reportedAt, tst * 1000);

  r = await bob('GET', '/api/live');
  assert.deepEqual(r.body.shares, [], 'positions are only visible to the account that created the share');
  r = await client(base)('GET', '/api/live');
  assert.equal(r.status, 401);

  // Regenerating replaces the device login.
  r = await alice('POST', `/api/friends/${friend.id}/live-share`, {});
  const setup2 = r.body.setup;
  assert.notEqual(setup2.username, setup.username);
  p = await send(setup, { _type: 'location', lat: 1, lon: 1, tst });
  assert.equal(p.status, 401, 'old phone login stops working');
  p = await send(setup2, { _type: 'location', lat: 1, lon: 1, tst });
  assert.equal(p.status, 200);

  // Revoking stops it; deleting the friend also removes the share.
  r = await alice('DELETE', `/api/friends/${friend.id}/live-share`);
  assert.equal(r.status, 200);
  p = await send(setup2, { _type: 'location', lat: 1, lon: 1, tst });
  assert.equal(p.status, 401);
  r = await alice('POST', `/api/friends/${friend.id}/live-share`, {});
  const setup3 = r.body.setup;
  await alice('DELETE', `/api/friends/${friend.id}`);
  p = await send(setup3, { _type: 'location', lat: 1, lon: 1, tst });
  assert.equal(p.status, 401);
  r = await alice('GET', '/api/live');
  assert.deepEqual(r.body.shares, []);
});

test('ALLOW_EMBED_FROM relaxes frame-ancestors', async () => {
  const db = openDatabase(':memory:');
  const app = createApp({ db, geocoder: {}, options: { allowEmbedFrom: 'https://www.example.com bad"value' } });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const res = await fetch(`http://127.0.0.1:${s.address().port}/`);
  s.close();
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'self' https:\/\/www\.example\.com(;|$)/);
  assert.equal(res.headers.get('x-frame-options'), null);
});
