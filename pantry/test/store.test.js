import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeItem, normalizeState, amount, STORAGE_KEY } from '../public/js/store.js';

function memory(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), dump: () => Object.fromEntries(m) };
}

test('amounts: numbers, blanks and junk', () => {
  assert.equal(amount('2'), 2);
  assert.equal(amount('1,5'), 1.5);
  assert.equal(amount(0.333333), 0.33);
  assert.equal(amount(''), null);
  assert.equal(amount('   '), null);
  assert.equal(amount('lots'), null);
  assert.equal(amount(null), null);
  assert.equal(amount(0), 0);
});

test('items are cleaned on the way in', () => {
  const it = normalizeItem({ name: '  Black   beans ', place: 'garage', unit: 'barrel', qty: '3', useBy: '2026-02-30', lowAt: '' }, '2026-12-15');
  assert.equal(it.name, 'Black beans');
  assert.equal(it.place, 'pantry');
  assert.equal(it.unit, '');
  assert.equal(it.qty, 3);
  assert.equal(it.useBy, '');
  assert.equal(it.lowAt, null);
  assert.equal(it.addedOn, '2026-12-15');
  assert.ok(it.id);
});

test('a broken or foreign file gives an empty pantry', () => {
  assert.deepEqual(normalizeState(null).items, []);
  assert.deepEqual(normalizeState({ items: 'nope' }).items, []);
  const s = normalizeState({ items: [{ id: 'a', name: 'Rice' }, { id: 'a', name: 'Dupe' }, 7], settings: { soonDays: 99 } });
  assert.deepEqual(s.items.map(x => x.name), ['Rice']);
  assert.equal(s.settings.soonDays, 30);
});

test('adding, using up, removing and undo', () => {
  const st = memory();
  const store = createStore(st);
  const milk = store.saveItem({ name: 'Milk', place: 'fridge', qty: 1, unit: 'gallon', useBy: '2026-12-18' });
  const beans = store.saveItem({ name: 'Black beans', qty: 2, unit: 'can', lowAt: 1 });
  assert.equal(store.state.items.length, 2);
  assert.deepEqual(store.use(beans.id).out, false);
  assert.equal(store.item(beans.id).qty, 1);
  assert.equal(store.use(beans.id).out, true);
  assert.equal(store.use(beans.id).item.qty, 0); // never below zero
  store.use(beans.id, -3);
  assert.equal(store.item(beans.id).qty, 3);
  const rice = store.saveItem({ name: 'Rice' });
  assert.equal(store.use(rice.id).out, false); // "some" can't be counted down
  const undo = store.remove(milk.id);
  assert.equal(store.item(milk.id), null);
  store.undoRemove(undo);
  assert.equal(store.item(milk.id).name, 'Milk');
  const gone = store.removeMany([milk.id, rice.id]);
  assert.equal(store.state.items.length, 1);
  store.undoRemoveMany(gone);
  assert.equal(store.state.items.length, 3);
  // Saved, and read back by a fresh store.
  assert.equal(createStore(st).state.items.length, 3);
  assert.ok(JSON.parse(st.dump()[STORAGE_KEY]).items.length === 3);
});

test('editing keeps the id and when it was added', () => {
  const store = createStore(memory());
  const a = store.saveItem({ name: 'Peas', place: 'freezer', addedOn: '2026-11-01' });
  const b = store.saveItem({ id: a.id, qty: 2, unit: 'bag' });
  assert.equal(b.id, a.id);
  assert.equal(b.name, 'Peas');
  assert.equal(b.addedOn, '2026-11-01');
  assert.equal(store.state.items.length, 1);
});

test('backups: export, import, and refusing other files', () => {
  const a = createStore(memory());
  a.saveItem({ name: 'Eggs', qty: 12, place: 'fridge' });
  a.setSettings({ soonDays: 5 });
  const b = createStore(memory());
  assert.equal(b.importJSON(a.exportJSON()), 1);
  assert.equal(b.state.items[0].name, 'Eggs');
  assert.equal(b.state.settings.soonDays, 5);
  assert.throws(() => b.importJSON(JSON.stringify({ app: 'meal-planner', recipes: [], items: [] })), /not a Pantry/);
  assert.throws(() => b.importJSON('{}'), /not a Pantry/);
});

test('reload picks up what another tab saved', () => {
  const mem = memory();
  const a = createStore(mem);
  const b = createStore(mem);
  b.saveItem({ name: 'Milk' });
  let heard = 0;
  a.subscribe(() => heard++);
  a.reload();
  assert.deepEqual(a.state.items.map(x => x.name), ['Milk']);
  assert.equal(heard, 1);
  a.saveItem({ name: 'Eggs' });
  assert.deepEqual(JSON.parse(mem.dump()[STORAGE_KEY]).items.map(x => x.name), ['Eggs', 'Milk']);
});
