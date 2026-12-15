import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, spending, costLog, amount, appliancesFor, normalizeState } from '../public/js/store.js';
import { costCSV } from '../public/js/files.js';
import { buildICS, warrantyEvents } from '../public/js/ics.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('amounts read the way people type them', () => {
  assert.equal(amount('$1,234.50'), 1234.5);
  assert.equal(amount('12,5'), 12.5);
  assert.equal(amount(''), null);
  assert.equal(amount('abc'), null);
  assert.equal(amount('1,000,000,000'), null);
});

test('costs are logged with done dates and totalled by year and area', () => {
  const store = createStore(memory());
  const f = store.saveTask({ title: 'Filter', feature: 'forced-air', every: 3, unit: 'month', nextDue: '2026-01-01' });
  const w = store.saveTask({ title: 'Flush', feature: 'tank-heater', every: 1, unit: 'year', nextDue: '2026-01-01' });
  store.markDone(f.id, '2025-11-01', '', '18.99');
  store.markDone(f.id, '2026-02-01', 'MERV 11', '24');
  store.markDone(w.id, '2026-05-02', 'plumber', '$150');
  store.markDone(w.id, '2026-06-01');
  const sp = spending(store.state, 2026);
  assert.equal(sp.year, 174);
  assert.equal(sp.byYear['2025'], 18.99);
  assert.deepEqual(sp.byGroup, { heating: 24, water: 150 });
  assert.equal(costLog(store.state).length, 3);
  store.updateHistory(w.id, '2026-06-01', { cost: '10' });
  assert.equal(spending(store.state, 2026).year, 184);
  const csv = costCSV(store.state);
  assert.match(csv, /^Date,Task,Area,Cost \(USD\),Note\r\n2026-06-01,Flush,Water and plumbing,10\.00,/);
  assert.equal(csv.trim().split('\r\n').length, 5);
});

test('appliances are saved, linked to tasks and backed up', () => {
  const store = createStore(memory());
  const t = store.saveTask({ title: 'Filter', feature: 'forced-air', every: 3, unit: 'month' });
  const a = store.saveAppliance({ name: 'Furnace', feature: 'forced-air', model: '59SC5', filter: '16x25x1', warrantyUntil: '2030-04-01', installed: 'nope' });
  store.saveAppliance({ name: 'Fridge', feature: 'fridge' });
  assert.equal(a.installed, '');
  assert.deepEqual(appliancesFor(store.state, t).map(x => x.name), ['Furnace']);
  const back = normalizeState(JSON.parse(store.exportJSON()));
  assert.equal(back.appliances.length, 2);
  assert.equal(back.appliances[0].filter, '16x25x1');
  const undo = store.removeAppliance(a.id);
  assert.equal(store.state.appliances.length, 1);
  store.restoreAppliance(undo);
  assert.equal(store.state.appliances[0].name, 'Furnace');
});

test('warranty end dates go in the calendar file', () => {
  const state = normalizeState({ tasks: [], appliances: [{ id: 'a1', name: 'Furnace', brand: 'Carrier', warrantyUntil: '2027-03-01' }, { name: 'Old', warrantyUntil: '2020-01-01' }] });
  const now = new Date(2026, 11, 15, 12);
  assert.equal(warrantyEvents(state, now).length, 1);
  const ics = buildICS(state, now);
  assert.match(ics, /UID:warranty-a1@home-maintenance\.dhingytools/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270301/);
  assert.match(ics, /TRIGGER:-P30D/);
  assert.match(ics, /REFRESH-INTERVAL;VALUE=DURATION:PT12H/);
});
