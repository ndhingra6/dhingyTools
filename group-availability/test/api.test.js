import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

let server; let base; let db;
before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({ db, options: { allowOrigins: 'https://friend.github.io' } });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/`;
});
after(() => { server.close(); db.close(); });

async function call(method, path, body, headers = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json, headers: res.headers };
}

const newEvent = { title: 'Game night', host: 'Nikhil', kind: 'times', dates: ['2026-12-19', '2026-12-20'], start: 1080, end: 1260, step: 30, tz: 'America/Indiana/Indianapolis' };

test('info says a server is here', async () => {
  const r = await call('GET', 'info');
  assert.equal(r.body.mode, 'server');
  assert.equal(r.body.app, 'group-availability');
});

test('the whole flow: create, answer, pick a time, RSVP', async () => {
  const created = await call('POST', 'events', { event: newEvent });
  assert.equal(created.status, 201);
  const { event, adminKey } = created.body;
  assert.match(event.id, /^[A-Za-z0-9_-]{12}$/);
  assert.ok(adminKey.length > 20);
  const admin = { 'X-Admin-Key': adminKey };

  // A friend answers.
  const sam = await call('POST', `events/${event.id}/people`, { person: { name: 'Sam', avail: [2, 3, 4, 99], rsvp: { status: 'yes' } } });
  assert.equal(sam.status, 201);
  assert.deepEqual(sam.body.person.avail, [2, 3, 4]);
  assert.equal(sam.body.person.rsvp, null, 'no RSVP before a time is picked');
  const samKey = { 'X-Edit-Key': sam.body.editKey };

  // The same name can't answer twice.
  const dup = await call('POST', `events/${event.id}/people`, { person: { name: 'sam', avail: [1] } });
  assert.equal(dup.status, 409);

  // Anyone with the link sees the answers, but isn't the organiser.
  const pub = await call('GET', `events/${event.id}`);
  assert.equal(pub.body.admin, false);
  assert.equal(pub.body.people.length, 1);
  assert.equal(pub.body.people[0].editHash, undefined);
  assert.equal((await call('GET', `events/${event.id}`, undefined, admin)).body.admin, true);

  // Only the friend (or the organiser) can change the answer.
  assert.equal((await call('PUT', `events/${event.id}/people/${sam.body.person.id}`, { person: { avail: [1] } })).status, 403);
  assert.equal((await call('PUT', `events/${event.id}/people/${sam.body.person.id}`, { person: { avail: [1] } }, { 'X-Edit-Key': 'wrong' })).status, 403);
  const changed = await call('PUT', `events/${event.id}/people/${sam.body.person.id}`, { person: { avail: [1, 2], note: 'late' } }, samKey);
  assert.deepEqual(changed.body.person.avail, [1, 2]);
  assert.equal(changed.body.person.note, 'late');

  // Only the organiser changes the event; the grid is fixed once people answer.
  assert.equal((await call('PUT', `events/${event.id}`, { event: { title: 'Hack' } })).status, 403);
  assert.equal((await call('PUT', `events/${event.id}`, { event: { dates: ['2026-12-27'] } }, admin)).status, 409);
  const renamed = await call('PUT', `events/${event.id}`, { event: { title: 'Board game night', place: 'My place' } }, admin);
  assert.equal(renamed.body.event.title, 'Board game night');

  // Pick a time; then RSVPs count.
  assert.equal((await call('PUT', `events/${event.id}`, { event: { final: { date: '2027-01-01', start: 1140, end: 1260 } } }, admin)).status, 400);
  const picked = await call('PUT', `events/${event.id}`, { event: { final: { date: '2026-12-19', start: 1140, end: 1260 } } }, admin);
  assert.deepEqual(picked.body.event.final, { date: '2026-12-19', start: 1140, end: 1260 });
  const rsvp = await call('PUT', `events/${event.id}/people/${sam.body.person.id}`, { person: { rsvp: { status: 'yes', guests: 2 } } }, samKey);
  assert.deepEqual(rsvp.body.person.rsvp, { status: 'yes', guests: 2 });
  assert.deepEqual(rsvp.body.person.avail, [1, 2], 'an RSVP keeps the times');
  const jo = await call('POST', `events/${event.id}/people`, { person: { name: 'Jo', rsvp: { status: 'maybe', guests: 0 } } });
  assert.deepEqual(jo.body.person.rsvp, { status: 'maybe', guests: 0 });

  // Closing stops new times but not RSVPs.
  await call('PUT', `events/${event.id}`, { event: { closed: true } }, admin);
  assert.equal((await call('POST', `events/${event.id}/people`, { person: { name: 'Late Larry', avail: [1] } })).status, 409);
  assert.equal((await call('POST', `events/${event.id}/people`, { person: { name: 'Late Larry', rsvp: { status: 'no' } } })).status, 201);

  // The organiser can remove an answer, then delete the event.
  assert.equal((await call('DELETE', `events/${event.id}/people/${jo.body.person.id}`, undefined, samKey)).status, 403);
  assert.equal((await call('DELETE', `events/${event.id}/people/${jo.body.person.id}`, undefined, admin)).status, 200);
  assert.equal((await call('DELETE', `events/${event.id}`)).status, 403);
  assert.equal((await call('DELETE', `events/${event.id}`, undefined, admin)).status, 200);
  assert.equal((await call('GET', `events/${event.id}`)).status, 404);
});

test('bad input is turned away', async () => {
  assert.equal((await call('POST', 'events', { event: { ...newEvent, title: '' } })).status, 400);
  assert.equal((await call('POST', 'events', { event: { ...newEvent, dates: [] } })).status, 400);
  assert.equal((await call('GET', 'events/..%2F..')).status, 404);
  const created = (await call('POST', 'events', { event: newEvent })).body;
  assert.equal((await call('POST', `events/${created.event.id}/people`, { person: { name: '' } })).status, 400);
  const raw = await fetch(`${base}events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(raw.status, 400);
});

test('CORS only for listed origins', async () => {
  const ok = await fetch(`${base}info`, { method: 'OPTIONS', headers: { Origin: 'https://friend.github.io', 'Access-Control-Request-Method': 'PUT' } });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://friend.github.io');
  const no = await call('GET', 'info', undefined, { Origin: 'https://evil.example' });
  assert.equal(no.headers.get('access-control-allow-origin'), null);
});

test('old events are purged with their answers', async () => {
  const e = (await call('POST', 'events', { event: { ...newEvent, dates: ['2026-01-05'] } })).body.event;
  await call('POST', `events/${e.id}/people`, { person: { name: 'Old', avail: [0] } });
  assert.ok(db.purgeBefore('2026-02-01') >= 1);
  assert.equal((await call('GET', `events/${e.id}`)).status, 404);
});

test('the page itself is served with a strict content policy', async () => {
  const res = await fetch(base.replace('/api/', '/'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await res.text(), /Group Availability/);
});
