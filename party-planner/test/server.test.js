import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDatabase } from '../server/db.js';
import { createHandler, keepUntil, clientIp } from '../server/app.js';
import { createRemote } from '../public/js/remote.js';
import { normalizeParty } from '../public/js/store.js';
import { publicParty, makeReply, readReply, fromPublic } from '../public/js/link.js';

async function start(options = {}) {
  const db = openDatabase(':memory:');
  let clock = Date.parse('2026-12-15T12:00:00Z');
  const server = createServer(createHandler({ db, options: { now: () => clock, ...options } }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, base, remote: createRemote(base), tick: ms => { clock += ms; }, close: () => new Promise(r => server.close(r)) };
}

const party = normalizeParty({ id: 'local', name: 'Potluck', date: '2026-12-20', host: 'Nikhil', items: [{ id: 'pie', name: 'Pie', qty: 2 }] });

test('host creates, guests answer, host reads notes; others can’t change it', async t => {
  const s = await start();
  t.after(s.close);
  const { id, hostKey } = await s.remote.createParty(publicParty(party));
  assert.match(id, /^[A-Za-z0-9_-]+$/);

  const guestKey = 'g'.repeat(32);
  await s.remote.sendReply(id, 'guest1', guestKey, makeReply({ partyId: 'anything', guestId: 'x', name: 'Jo', adults: 2, note: 'no nuts please', claims: [{ itemId: 'pie', qty: 1 }] }));
  const asGuest = await s.remote.getParty(id);
  assert.equal(asGuest.party.n, 'Potluck');
  assert.equal(asGuest.replies.length, 1);
  assert.equal(asGuest.replies[0].o, '');
  assert.equal(asGuest.replies[0].p, id);
  assert.equal(asGuest.replies[0].g, 'guest1');

  const asHost = await fetch(`${s.base}/api/parties/${id}`, { headers: { Authorization: `Bearer ${hostKey}` } }).then(r => r.json());
  assert.equal(asHost.replies[0].o, 'no nuts please');

  // Someone else can't overwrite Jo's answer, or change the party.
  await assert.rejects(s.remote.sendReply(id, 'guest1', 'h'.repeat(32), makeReply({ partyId: id, guestId: 'guest1', name: 'Mallory' })), { status: 403 });
  await assert.rejects(s.remote.updateParty(id, 'z'.repeat(32), publicParty(party)), { status: 403 });

  // Jo changes their answer with their own key.
  await s.remote.sendReply(id, 'guest1', guestKey, makeReply({ partyId: id, guestId: 'guest1', name: 'Jo', rsvp: 'no' }));
  const again = await s.remote.getParty(id);
  assert.equal(readReply(again.replies[0]).rsvp, 'no');

  // The host renames the party and removes the reply.
  await s.remote.updateParty(id, hostKey, publicParty({ ...party, name: 'Big potluck' }));
  await s.remote.removeReply(id, 'guest1', hostKey);
  const after = await s.remote.getParty(id);
  assert.equal(after.party.n, 'Big potluck');
  assert.equal(after.party.id, id);
  assert.equal(after.replies.length, 0);
  assert.equal(fromPublic(after.party).items[0].name, 'Pie');

  await s.remote.deleteParty(id, hostKey);
  await assert.rejects(s.remote.getParty(id), { status: 404 });
});

test('bad input, CORS and expiry', async t => {
  const s = await start({ allowedOrigins: 'https://ndhingra6.github.io' });
  t.after(s.close);
  let r = await fetch(`${s.base}/api/parties`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"party":{"n":"x"}}' });
  assert.equal(r.status, 400);
  r = await fetch(`${s.base}/api/parties`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'hi' });
  assert.equal(r.status, 415);
  r = await fetch(`${s.base}/api/parties`, { method: 'OPTIONS', headers: { Origin: 'https://ndhingra6.github.io' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://ndhingra6.github.io');
  r = await fetch(`${s.base}/api/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(r.headers.get('access-control-allow-origin'), null);

  const { id } = await s.remote.createParty(publicParty(party));
  s.tick(40 * 86400000); // 35 days after the party date
  await assert.rejects(s.remote.getParty(id), { status: 404 });
  assert.ok(keepUntil({ d: '' }, 0) >= 180 * 86400000);
});

test('rate limits use the address the proxy saw, not one the visitor made up', async t => {
  const req = (xff, socket = '10.0.0.1') => ({ headers: xff == null ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: socket } });
  assert.equal(clientIp(req('1.2.3.4, 5.6.7.8')), '10.0.0.1');
  assert.equal(clientIp(req('1.2.3.4, 5.6.7.8'), 1), '5.6.7.8');
  assert.equal(clientIp(req('1.2.3.4, 5.6.7.8, 9.9.9.9'), 2), '5.6.7.8');
  assert.equal(clientIp(req('5.6.7.8'), 2), '5.6.7.8');
  assert.equal(clientIp(req(null), 1), '10.0.0.1');

  // Behind one proxy, a made-up first address doesn't get round the limit on new parties.
  const s = await start({ trustProxy: true });
  t.after(s.close);
  const create = n => fetch(`${s.base}/api/parties`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `203.0.113.${n}, 198.51.100.7` },
    body: JSON.stringify({ party: publicParty(party), hostKey: 'k'.repeat(32) }),
  });
  for (let i = 0; i < 30; i++) assert.equal((await create(i)).status, 201);
  assert.equal((await create(99)).status, 429);
});
