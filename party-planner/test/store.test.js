import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeParty, applyReply, STORAGE_KEY } from '../public/js/store.js';
import { memoryStorage } from '../test-support/memory-storage.js';

test('cleans parties: bad values, duplicate ids and claims on missing items', () => {
  const p = normalizeParty({
    name: '  Holiday   potluck ', date: '2026-13-40', time: '25:00', hostCount: 99,
    items: [{ id: 'a', name: 'Chili', qty: -3, kind: 'nope' }, { id: 'a', name: 'Dup' }, { id: 'b', name: 'Ice', per: '8' }],
    guests: [{ id: 'g1', name: 'Sam', adults: '2', rsvp: 'yes' }],
    claims: [{ itemId: 'a', guestId: 'g1', qty: 2 }, { itemId: 'zzz', guestId: 'g1' }, { itemId: 'b', guestId: 'nobody' }],
  });
  assert.equal(p.name, 'Holiday potluck');
  assert.equal(p.date, '');
  assert.equal(p.time, '');
  assert.equal(p.hostCount, 50);
  assert.deepEqual(p.items.map(i => i.name), ['Chili', 'Ice']);
  assert.equal(p.items[0].qty, 1);
  assert.equal(p.items[0].kind, 'dish');
  assert.equal(p.items[1].per, 8);
  assert.equal(p.guests[0].adults, 2);
  assert.deepEqual(p.claims, [{ itemId: 'a', guestId: 'g1', qty: 2 }]);
  assert.equal(p.toShopping, true);
});

test('saves to storage and reads back', () => {
  const storage = memoryStorage();
  const s = createStore(storage);
  const p = s.addParty({ name: 'Game night', date: '2026-12-20', host: 'Nikhil' });
  s.saveItem(p.id, { name: 'Chips', kind: 'dish', qty: 3 });
  const g = s.saveGuest(p.id, { name: 'Alex', adults: 2 });
  s.setClaim(p.id, s.party(p.id).items[0].id, g.id, 2);
  const again = createStore(storage);
  const q = again.party(p.id);
  assert.equal(q.items[0].name, 'Chips');
  assert.equal(q.claims[0].qty, 2);
  assert.ok(JSON.parse(storage.getItem(STORAGE_KEY)).parties.length === 1);
});

test('a guest who can’t come loses their claims; deleting an item can be undone', () => {
  const s = createStore(memoryStorage());
  const p = s.addParty({ name: 'BBQ' });
  const item = s.saveItem(p.id, { name: 'Buns' });
  const g = s.saveGuest(p.id, { name: 'Pat' });
  s.setClaim(p.id, item.id, g.id, 1);
  const undo = s.removeItem(p.id, item.id);
  assert.equal(s.party(p.id).claims.length, 0);
  s.restoreItem(p.id, undo);
  assert.equal(s.party(p.id).claims.length, 1);
  s.saveGuest(p.id, { id: g.id, rsvp: 'no' });
  assert.equal(s.party(p.id).claims.length, 0);
});

test('a reply adds the guest, replaces their claims and adds their extras once', () => {
  const party = normalizeParty({ id: 'p1', name: 'Potluck', items: [{ id: 'i1', name: 'Dessert', qty: 2 }, { id: 'i2', name: 'Ice', qty: 1 }] });
  const reply = { partyId: 'p1', guestId: 'g1', name: 'Jo', rsvp: 'yes', adults: 2, kids: 1, claims: [{ itemId: 'i1', qty: 1 }, { itemId: 'gone', qty: 1 }], extras: [{ name: 'Guacamole', kind: 'dish' }], at: '2026-12-15T10:00:00Z' };
  const r1 = applyReply(party, reply);
  assert.equal(r1.isNew, true);
  assert.equal(r1.added, 1);
  assert.equal(party.guests[0].kids, 1);
  assert.equal(party.items.length, 3);
  assert.equal(party.claims.length, 2);
  // Same reply again: nothing doubles.
  applyReply(party, reply);
  assert.equal(party.items.length, 3);
  assert.equal(party.claims.length, 2);
  // A newer reply swaps the dessert for ice and drops the extra.
  applyReply(party, { ...reply, claims: [{ itemId: 'i2', qty: 1 }], extras: [], at: '2026-12-15T11:00:00Z' });
  assert.deepEqual(party.claims.map(c => c.itemId), ['i2']);
  assert.equal(party.items.length, 2);
  // An older one is ignored.
  const old = applyReply(party, { ...reply, at: '2026-12-15T09:00:00Z' });
  assert.equal(old.stale, true);
  assert.deepEqual(party.claims.map(c => c.itemId), ['i2']);
  // A reply for another party isn't applied.
  assert.equal(applyReply(party, { ...reply, partyId: 'other' }), null);
});

test('the store applies replies only to parties it has', () => {
  const s = createStore(memoryStorage());
  const p = s.addParty({ name: 'X' });
  assert.equal(s.applyReply({ partyId: 'nope', guestId: 'g' }), null);
  const r = s.applyReply({ partyId: p.id, guestId: 'g', name: 'Kim', rsvp: 'maybe', adults: 1, at: new Date().toISOString() });
  assert.equal(r.guest.name, 'Kim');
  assert.equal(s.party(p.id).guests[0].rsvp, 'maybe');
});

test('backup round trip', () => {
  const s = createStore(memoryStorage());
  s.addParty({ name: 'One' });
  const text = s.exportJSON();
  const t = createStore(memoryStorage());
  assert.equal(t.importJSON(text), 1);
  assert.throws(() => t.importJSON('{"items":[]}'));
});
