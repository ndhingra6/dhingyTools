import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEvent } from '../public/js/lib/event.js';
import { pack, unpack, inviteData, readInvite, replyData, readReply, linkTo } from '../public/js/lib/linkcode.js';

const event = { ...validateEvent({ title: 'Ski trip', host: 'Nikhil', kind: 'days', dates: ['2027-01-09', '2027-01-16'], tz: 'America/Chicago' }).value, id: 'evt-abc123' };

test('pack and unpack round-trip, compressed', async () => {
  const data = { hello: 'world', list: Array.from({ length: 200 }, (_, i) => i) };
  const code = await pack(data);
  assert.match(code, /^1\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await unpack(code), data);
  await assert.rejects(unpack('nope'));
  await assert.rejects(unpack(code.slice(0, 12)));
});

test('an invite carries the event and answers so far', async () => {
  const people = [{ id: 'p1', name: 'Sam', avail: [1], rsvp: null }];
  const back = readInvite(await unpack(await pack(inviteData(event, people))));
  assert.equal(back.id, 'evt-abc123');
  assert.equal(back.event.title, 'Ski trip');
  assert.deepEqual(back.event.dates, ['2027-01-09', '2027-01-16']);
  assert.deepEqual(back.people, [{ name: 'Sam', note: '', avail: [1], rsvp: null }]);
  assert.throws(() => readInvite({ t: 'i', id: 'x' }));
});

test('a reply is checked against the organiser’s event', async () => {
  const raw = await unpack(await pack(replyData(event.id, { name: 'Jo', avail: [0, 1, 7], note: 'late', rsvp: { status: 'maybe', guests: 1 } })));
  const { person } = readReply(raw, event);
  assert.deepEqual(person, { name: 'Jo', note: 'late', avail: [0, 1], rsvp: { status: 'maybe', guests: 1 } });
  assert.throws(() => readReply(raw, { ...event, id: 'other-event' }), /different event/);
  assert.throws(() => readReply({ ...raw, n: '' }, event), /no name/);
});

test('linkTo puts the code after the #', () => {
  assert.equal(linkTo('https://x.github.io/dhingyTools/group-availability/public/?a=1#/old', 'i', '1.abc'), 'https://x.github.io/dhingyTools/group-availability/public/#i=1.abc');
});
