import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, normalizeMod } from '../public/js/store.js';
import { mergeStates } from '../public/js/sync.js';
import { modLink, readModPrefill, modSummary, findDuplicate } from '../public/js/mods.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('a mod is cleaned: unknown kinds become a part, costs read like people type them', () => {
  const m = normalizeMod({ name: '  Fog lights ', kind: 'rocket', cost: '$1,249.50', date: '2026-11-02' });
  assert.equal(m.name, 'Fog lights');
  assert.equal(m.kind, 'part');
  assert.equal(m.cost, 1249.5);
  assert.equal(m.date, '2026-11-02');
  assert.equal(normalizeMod({ name: 'Tint', cost: '' }).cost, 0);
});

test('mods are added, edited, deleted and brought back on a vehicle', () => {
  const store = createStore(memory());
  const v = store.saveVehicle({ name: 'CX-50' });
  const m = store.saveMod(v.id, { name: 'Window tint', kind: 'tint', cost: '250', date: '2026-10-01' });
  store.saveMod(v.id, { id: m.id, cost: '275' });
  assert.equal(store.vehicle(v.id).mods.length, 1);
  assert.equal(store.vehicle(v.id).mods[0].cost, 275);
  assert.equal(store.vehicle(v.id).mods[0].name, 'Window tint');
  const undo = store.removeMod(v.id, m.id);
  assert.equal(store.vehicle(v.id).mods.length, 0);
  store.restoreMod(undo);
  assert.equal(store.vehicle(v.id).mods[0].id, m.id);
  assert.equal(store.saveMod('nope', { name: 'x' }), null);
  // Kept in backups.
  const back = normalizeState(JSON.parse(store.exportJSON()));
  assert.equal(back.vehicles[0].mods[0].name, 'Window tint');
});

test('mods travel with sync: the newer copy of the vehicle wins', () => {
  const base = normalizeState({ vehicles: [{ id: 'car', name: 'CX-50', updatedAt: '2026-12-01T00:00:00Z' }], entries: [] });
  const theirs = normalizeState({ vehicles: [{ id: 'car', name: 'CX-50', updatedAt: '2026-12-10T00:00:00Z', mods: [{ id: 'm1', name: 'Light bar', kind: 'lights', cost: 120 }] }], entries: [] });
  const { state } = mergeStates(base, theirs);
  assert.deepEqual(state.vehicles[0].mods.map(m => m.name), ['Light bar']);
});

test('a link from another tool fills in a new mod', () => {
  const link = modLink('../../vehicle-log/public/', { name: 'Cup holder', kind: 'printed', cost: 2.456, currency: 'EUR', note: '3D printed in PETG.' });
  assert.equal(link, '../../vehicle-log/public/#/add-mod?name=Cup+holder&kind=printed&cost=2.46&currency=EUR&note=3D+printed+in+PETG.');
  const p = readModPrefill(link.slice(link.indexOf('#')));
  assert.deepEqual(p, { name: 'Cup holder', kind: 'printed', cost: 2.46, currency: 'EUR', where: '', note: '3D printed in PETG.' });
  assert.equal(readModPrefill('#/add-mod?name=X&currency=euros').currency, '');
  assert.equal(readModPrefill('#/add-mod?kind=tint'), null); // no name
  assert.equal(readModPrefill('#/car/abc'), null);
  assert.equal(readModPrefill('#/add-mod?name=X&kind=bogus&cost=-3').kind, 'part');
  assert.equal(readModPrefill('#/add-mod?name=X&cost=-3').cost, null);
});

test('the summary lists newest first and totals the costs', () => {
  const { list, total, kinds } = modSummary([
    { name: 'A', kind: 'tint', date: '2026-01-05', cost: 200 },
    { name: 'B', kind: 'printed', date: '2026-06-01', cost: 2.4 },
    { name: 'C', kind: 'printed', date: '2025-03-01', cost: 0 },
  ]);
  assert.deepEqual(list.map(m => m.name), ['B', 'A', 'C']);
  assert.equal(total, 202.4);
  assert.deepEqual(kinds, { tint: 1, printed: 2 });
});

test('the same part sent twice is spotted', () => {
  const mods = [{ name: 'Cup holder', kind: 'printed', cost: 2.46, date: '2026-12-01' }];
  assert.ok(findDuplicate(mods, { name: ' cup HOLDER', kind: 'printed', cost: 2.46 }));
  assert.equal(findDuplicate(mods, { name: 'Cup holder', kind: 'printed', cost: 3 }), null);
  assert.equal(findDuplicate(mods, { name: 'Cup holder', kind: 'part', cost: 2.46 }), null);
  assert.equal(findDuplicate([], { name: 'Cup holder' }), null);
});
