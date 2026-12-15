import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeEntry, normalizeState, STORAGE_KEY } from '../public/js/store.js';
import { readAtlas, ATLAS_KEY } from '../public/js/atlas.js';
import { ME } from '../public/js/split.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('normalizing keeps entries to known people and safe values', () => {
  const ids = new Set(['p1']);
  const e = normalizeEntry({ type: 'expense', mode: 'weird', payer: 'ghost', totalCents: -5, participants: [{ who: ME }, { who: 'p1' }, { who: 'p1' }, { who: 'ghost' }],
    items: [{ name: 'Coupon', cents: -300, who: ['p1', 'ghost'] }] }, ids);
  assert.equal(e.mode, 'equal');
  assert.equal(e.payer, ME);
  assert.equal(e.totalCents, 0);
  assert.deepEqual(e.participants.map(p => p.who), [ME, 'p1']);
  assert.deepEqual(e.items[0].who, ['p1']);
  assert.equal(e.items[0].cents, -300);
  assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
  const s = normalizeState({ people: [{ id: 'me', name: 'X' }], entries: 'nope' });
  assert.notEqual(s.people[0].id, ME);
  assert.deepEqual(s.entries, []);
});

test('the store saves, removes with undo, and keeps people who are in the ledger', () => {
  const mem = memory();
  const store = createStore(mem);
  const t = store.savePerson({ name: 'Tazire', venmo: '@taz_r!' });
  assert.equal(t.venmo, 'taz_r');
  const e = store.saveEntry({ type: 'iou', person: t.id, cents: 3400, title: 'Costco' });
  assert.equal(JSON.parse(mem.map.get(STORAGE_KEY)).entries.length, 1);
  assert.equal(store.removePerson(t.id), false);
  const undo = store.removeEntry(e.id);
  assert.equal(store.state.entries.length, 0);
  store.restoreEntry(undo);
  assert.equal(store.state.entries.length, 1);
  assert.equal(createStore(mem).state.people[0].name, 'Tazire');
});

test('friends come over from Friend Atlas once, linking same-named people', () => {
  const mem = memory();
  mem.setItem(ATLAS_KEY, JSON.stringify([{ id: 'a1', name: 'Tazire' }, { id: 'a2', name: 'Sam' }, { name: 'no id' }]));
  const friends = readAtlas(mem);
  assert.deepEqual(friends.map(f => f.name), ['Sam', 'Tazire']);
  const store = createStore(memory());
  store.savePerson({ name: 'tazire' });
  assert.equal(store.addFromAtlas(friends), 1);
  assert.equal(store.addFromAtlas(friends), 0);
  assert.equal(store.state.people.length, 2);
  assert.ok(store.state.people.every(p => p.atlasId));
});

test('a backup round-trips and a wrong file is refused', () => {
  const a = createStore(memory());
  const p = a.savePerson({ name: 'Sam' });
  a.saveGroup({ name: 'Costco crew', members: [ME, p.id, 'ghost'] });
  a.saveEntry({ type: 'payment', from: p.id, to: ME, cents: 1000 });
  const b = createStore(memory());
  assert.equal(b.importJSON(a.exportJSON()), 1);
  assert.deepEqual(b.state.groups[0].members, [ME, p.id]);
  assert.throws(() => b.importJSON('{"vehicles": []}'), /not a Bill Splitter backup/);
});
