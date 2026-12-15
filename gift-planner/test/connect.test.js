import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../public/js/store.js';
import { buildICS, calendarEvents, icsText, foldLine } from '../public/js/calendar.js';
import { readAtlas, matchAtlas, friendFor, formatAddress, shortPlace, ATLAS_KEY } from '../public/js/atlas.js';

function memory(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const now = new Date(2026, 11, 14, 10);

// ---------- Calendar ----------

test('icsText escapes commas, semicolons, backslashes and newlines', () => {
  assert.equal(icsText('a, b; c\\d\ne'), 'a\\, b\\; c\\\\d\\ne');
});

test('long lines fold at 75 octets without splitting characters', () => {
  const folded = foldLine(`SUMMARY:${'🎁'.repeat(40)}`);
  for (const line of folded.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75);
  assert.equal(folded.split('\r\n ').join(''), `SUMMARY:${'🎁'.repeat(40)}`);
});

test('calendar has upcoming occasions, yearly birthdays and order-by reminders', () => {
  const s = createStore(memory());
  const a = s.savePerson({ name: 'Ana', birthday: '03-14' });
  const xmas = s.saveOccasion({ name: 'Christmas 2026', type: 'christmas', date: '2026-12-25', recipients: [{ personId: a.id }] });
  s.saveOccasion({ name: 'Old', date: '2025-12-25' });
  s.saveOccasion({ name: "Ana's birthday", type: 'birthday', date: '2027-03-14', recipients: [{ personId: a.id }] });
  s.saveGift({ personId: a.id, occasionId: xmas.id, title: 'Scarf, wool' });
  s.saveGift({ personId: a.id, occasionId: xmas.id, title: 'Late one', leadDays: 30 });
  s.saveGift({ personId: a.id, occasionId: xmas.id, title: 'Already ordered', status: 'ordered', price: 5, arrivesBy: '2026-12-20' });
  const events = calendarEvents(s.state, now);
  assert.deepEqual(events.map(e => `${e.kind} ${e.date}`), ['order 2026-12-14', 'order 2026-12-18', 'occasion 2026-12-25', 'birthday 2027-03-14']);
  const ics = buildICS(s.state, now);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.match(ics, /DTSTART;VALUE=DATE:20261225\r\nDTEND;VALUE=DATE:20261226/);
  assert.match(ics, /RRULE:FREQ=YEARLY/);
  assert.match(ics, /SUMMARY:Order Scarf\\, wool for Ana/);
  assert.match(ics, new RegExp(`UID:occasion-${xmas.id}@`));
  assert.ok(!ics.includes('Old'));
  assert.ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
});

// ---------- Friend Atlas ----------

const friends = [
  { id: 'f1', name: 'Maya  Patel', street: '12 Elm St', city: 'Dallas', state: 'tx', zip: '75201', notes: 'secret' },
  { id: 'f2', name: 'Dev', city: 'Austin', state: 'TX' },
  { id: 'f3', name: 'Sam' },
  { name: 'No id' },
];

test('readAtlas reads Friend Atlas’s list and ignores junk', () => {
  assert.deepEqual(readAtlas(memory()), []);
  assert.deepEqual(readAtlas(memory({ [ATLAS_KEY]: 'not json' })), []);
  const list = readAtlas(memory({ [ATLAS_KEY]: JSON.stringify(friends) }));
  assert.deepEqual(list.map(f => f.name), ['Dev', 'Maya Patel', 'Sam']);
  const maya = list.find(f => f.id === 'f1');
  assert.equal(maya.state, 'TX');
  assert.equal(maya.notes, undefined);
  assert.equal(formatAddress(maya), '12 Elm St\nDallas, TX 75201');
  assert.equal(formatAddress(maya, { multiline: false }), '12 Elm St, Dallas, TX 75201');
  assert.equal(shortPlace(maya), 'Dallas, TX');
  assert.equal(formatAddress(list.find(f => f.id === 'f3')), '');
});

test('import adds new people, links same names, and skips ones already linked', () => {
  const s = createStore(memory());
  const dev = s.savePerson({ name: 'dev' });
  const list = readAtlas(memory({ [ATLAS_KEY]: JSON.stringify(friends) }));
  let m = matchAtlas(s.state.people, list);
  assert.equal(m.find(x => x.friend.id === 'f2').sameName.id, dev.id);
  assert.deepEqual(s.importFriends(m), { added: 2, linked: 1 });
  assert.equal(s.state.people.length, 3);
  assert.equal(s.person(dev.id).atlasId, 'f2');
  const maya = s.state.people.find(p => p.atlasId === 'f1');
  assert.equal(maya.name, 'Maya Patel');
  assert.equal(friendFor(maya, list).city, 'Dallas');
  m = matchAtlas(s.state.people, list);
  assert.ok(m.every(x => x.linked));
  assert.deepEqual(s.importFriends(m), { added: 0, linked: 0 });
});

test('gifts remember whether they need posting', () => {
  const s = createStore(memory());
  const p = s.savePerson({ name: 'A' });
  assert.equal(s.saveGift({ personId: p.id, title: 'x', post: true }).post, true);
  assert.equal(s.saveGift({ personId: p.id, title: 'y', post: 'yes' }).post, false);
});

test('a linked person keeps a copy of the address for when Friend Atlas can’t be read', () => {
  const mem = memory();
  const s = createStore(mem);
  const list = readAtlas(memory({ [ATLAS_KEY]: JSON.stringify(friends) }));
  s.importFriends(matchAtlas(s.state.people, list));
  const maya = s.state.people.find(p => p.atlasId === 'f1');
  assert.deepEqual(maya.address, { street: '12 Elm St', city: 'Dallas', state: 'TX', zip: '75201' });
  assert.equal(s.state.people.find(p => p.atlasId === 'f3').address, null);
  // Another device, no Friend Atlas: the saved copy is used.
  const elsewhere = createStore(memory());
  elsewhere.importJSON(s.exportJSON());
  const copy = elsewhere.state.people.find(p => p.atlasId === 'f1');
  assert.equal(formatAddress(friendFor(copy, [])), '12 Elm St\nDallas, TX 75201');
  // A move in Friend Atlas updates the copy once, then nothing changes.
  const moved = list.map(f => (f.id === 'f1' ? { ...f, street: '9 Oak Rd' } : f));
  assert.equal(s.syncAddresses(moved), 1);
  assert.equal(s.syncAddresses(moved), 0);
  assert.equal(createStore(mem).state.people.find(p => p.atlasId === 'f1').address.street, '9 Oak Rd');
  // Unlinked people never carry an address.
  assert.equal(s.savePerson({ name: 'Z', address: { street: 'x' } }).address, null);
});
