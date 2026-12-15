import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, sourceOf, readSource, sourceCurrency, wanted, plan, sinceChoice } from '../public/js/links.js';
import { createStore, normalizeLinks, normalizeState } from '../public/js/store.js';

function memory(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}

const TODAY = '2026-12-15';
const on = (since = '2026-12-01', categoryId = 'transport') => ({ on: true, since, categoryId, skip: [] });

const cars = {
  vehicles: [{ id: 'civic', name: 'Civic', reminders: [{ id: 'oil', name: 'Oil change' }] }],
  entries: [
    { id: 'f1', vehicleId: 'civic', kind: 'fuel', date: '2026-12-02', volume: 10, cost: 38.5, station: 'Costco' },
    { id: 's1', vehicleId: 'civic', kind: 'service', date: '2026-12-10', reminderIds: ['oil'], cost: 64.99 },
    { id: 'o1', vehicleId: 'civic', kind: 'odometer', date: '2026-12-11', odometer: 1000 },
    { id: 'f0', vehicleId: 'civic', kind: 'fuel', date: '2026-11-20', volume: 9, cost: 35 },
    { id: 'f9', vehicleId: 'civic', kind: 'fuel', date: '2026-12-20', volume: 9, cost: 36 },
  ],
};

test('Vehicle Log: fill-ups and services become spending', () => {
  const src = sourceOf('vehicle-log');
  const data = readSource(src, memory({ 'vehicle-log:v1': cars }));
  const w = wanted(src, data, on(), TODAY);
  assert.deepEqual(w.map(x => [x.id, x.amount, x.note]), [
    ['f1', 38.5, 'Civic: Fuel at Costco'],
    ['s1', 64.99, 'Civic: Oil change'],
  ]); // the odometer reading, November's fill-up and the future one are left out
  assert.equal(sourceCurrency(src, data), 'USD');
  assert.equal(wanted(src, data, { ...on(), on: false }, TODAY).length, 0);
  assert.equal(wanted(src, data, on('2026-01-01'), TODAY).length, 3);
});

test('Home Maintenance: job costs, including two on the same day', () => {
  const src = sourceOf('home-maint');
  const data = readSource(src, memory({ 'home-maint:v1': { tasks: [
    { id: 't1', title: 'Furnace tune-up', history: [{ date: '2026-12-05', cost: 120 }, { date: '2026-12-05', cost: 30 }, { date: '2026-12-06' }] },
  ] } }));
  const w = wanted(src, data, on('2026-12-01', 'rent'), TODAY);
  assert.deepEqual(w.map(x => [x.id, x.amount, x.note]).sort(), [
    ['t1:2026-12-05:0', 120, 'Furnace tune-up'], ['t1:2026-12-05:1', 30, 'Furnace tune-up'],
  ].sort());
});

test('Gift Planner: paid gifts at your share; future occasions count when bought', () => {
  const src = sourceOf('gift-planner');
  const data = readSource(src, memory({ 'gift-planner:v1': {
    people: [{ id: 'mom', name: 'Mom' }],
    occasions: [{ id: 'xmas', name: 'Christmas', date: '2026-12-25', recipients: [{ personId: 'mom' }] }],
    gifts: [
      { id: 'g1', personId: 'mom', occasionId: 'xmas', title: 'Scarf', price: 60, status: 'bought', shares: [{ name: 'Sam', amount: 20 }], updatedAt: '2026-12-08T10:00:00Z' },
      { id: 'g2', personId: 'mom', title: 'Book', price: 15, status: 'idea' },
      { id: 'g3', personId: 'mom', title: 'Mug', price: 12, status: 'given', givenOn: '2026-12-03' },
    ],
    settings: { region: 'uk' },
  } }));
  const w = wanted(src, data, on('2026-12-01', 'gifts'), TODAY);
  assert.deepEqual(w.map(x => [x.id, x.date, x.amount, x.note]).sort(), [
    ['g1', '2026-12-08', 40, 'Scarf for Mom'],
    ['g3', '2026-12-03', 12, 'Mug for Mom'],
  ]);
  assert.equal(sourceCurrency(src, data), 'GBP');
});

test('Marketplace Pricer: sales after fees are income', () => {
  const src = sourceOf('mkt-pricer');
  const data = readSource(src, memory({ 'mkt-pricer:v1': { items: [
    { id: 'i1', name: 'Bike', status: 'sold', price: 200, soldPrice: 180, fees: 12.5, soldDate: '2026-12-09' },
    { id: 'i2', name: 'Lamp', status: 'forsale', price: 20 },
  ] } }));
  const w = wanted(src, data, on('2026-12-01', 'other-income'), TODAY);
  assert.deepEqual(w, [{ id: 'i1', date: '2026-12-09', amount: 167.5, kind: 'income', note: 'Sold: Bike' }]);
});

test('plan adds, updates and removes to match the tool', () => {
  const src = sourceOf('vehicle-log');
  const link = on();
  const txns = [
    { id: 'a', linkSrc: 'vehicle-log', linkId: 'f1', date: '2026-12-02', amount: 30, kind: 'expense', note: 'Civic: Fuel', categoryId: 'shopping' },
    { id: 'b', linkSrc: 'vehicle-log', linkId: 'gone', date: '2026-12-03', amount: 10, kind: 'expense', note: 'x' },
    { id: 'c', date: '2026-12-02', amount: 38.5, kind: 'expense', note: 'Gas' },
  ];
  const want = [
    { id: 'f1', date: '2026-12-02', amount: 38.5, kind: 'expense', note: 'Civic: Fuel at Costco' },
    { id: 's1', date: '2026-12-10', amount: 64.99, kind: 'expense', note: 'Civic: Oil change' },
  ];
  const p = plan(src, txns, want, link);
  assert.deepEqual(p.add.map(t => [t.linkId, t.categoryId]), [['s1', 'transport']]);
  assert.deepEqual(p.update, [{ id: 'a', patch: { date: '2026-12-02', amount: 38.5, note: 'Civic: Fuel at Costco', kind: 'expense' } }]);
  assert.deepEqual(p.remove, ['b']);
  // Nothing to do the second time round.
  const again = plan(src, [{ ...txns[0], ...p.update[0].patch }, { ...p.add[0], id: 'd' }], want, link);
  assert.deepEqual(again, { add: [], update: [], remove: [] });
});

test('the store keeps links, follows category changes and skips deleted ones', () => {
  const storage = memory();
  const store = createStore(storage);
  store.setLink('vehicle-log', { on: true }, TODAY);
  assert.equal(store.state.links['vehicle-log'].since, '2026-12-01');
  assert.equal(store.state.links['vehicle-log'].categoryId, 'transport');
  const src = sourceOf('vehicle-log');
  const data = readSource(src, memory({ 'vehicle-log:v1': cars }));
  const sync = () => store.applyLinkPlan(plan(src, store.state.txns, wanted(src, data, store.state.links['vehicle-log'], TODAY), store.state.links['vehicle-log']), TODAY);
  assert.equal(sync(), 2);
  assert.equal(sync(), 0);
  const fuel = store.state.txns.find(t => t.linkId === 'f1');
  assert.equal(fuel.categoryId, 'transport');
  assert.equal(fuel.linkSrc, 'vehicle-log');

  store.setLink('vehicle-log', { categoryId: 'other' }, TODAY);
  assert.ok(store.state.txns.every(t => t.categoryId === 'other'));

  // Deleted here: not added again, unless the delete is undone.
  const undo = store.removeTxn(fuel.id);
  assert.equal(sync(), 0);
  assert.equal(store.state.txns.length, 1);
  store.restoreTxn(undo);
  assert.deepEqual(store.state.links['vehicle-log'].skip, []);
  assert.equal(store.state.txns.length, 2);

  // Saved and read back.
  const again = createStore(storage);
  assert.equal(again.state.links['vehicle-log'].on, true);
  assert.equal(again.state.txns.find(t => t.linkId === 'f1').linkSrc, 'vehicle-log');

  // Off: nothing more is added, and the start date is cleared.
  store.setLink('vehicle-log', { on: false }, TODAY);
  assert.equal(store.state.links['vehicle-log'].since, '');
});

test('links are cleaned on load, and old budgets without them still load', () => {
  const l = normalizeLinks({ 'vehicle-log': { on: true, since: 'nope', skip: ['a', 'a', 5] }, bogus: { on: true } });
  assert.deepEqual(Object.keys(l), SOURCES.map(s => s.id));
  assert.deepEqual(l['vehicle-log'].skip, ['a']);
  assert.equal(l['gift-planner'].categoryId, 'gifts');
  const s = normalizeState({ categories: [{ id: 'transport', name: 'Transport' }], txns: [{ id: 'x', amount: 5, linkSrc: 'evil', linkId: 'y' }] }, TODAY);
  assert.equal(s.txns[0].linkSrc, '');
  assert.equal(s.links['mkt-pricer'].on, false);
});

test('start date choices', () => {
  assert.equal(sinceChoice('2026-12-01', TODAY), 'month');
  assert.equal(sinceChoice('2026-01-01', TODAY), 'year');
  assert.equal(sinceChoice('2000-01-01', TODAY), 'all');
});
