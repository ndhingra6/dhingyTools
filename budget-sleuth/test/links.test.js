import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCES, sourceOf, readSource, sourceCurrency, wanted, plan, sinceChoice, splitterMatch } from '../public/js/links.js';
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

test('Vehicle Log: mods and parts with a cost become spending', () => {
  const src = sourceOf('vehicle-log');
  const withMods = { ...cars, vehicles: [{ ...cars.vehicles[0], mods: [
    { id: 'm1', name: 'Fog lights', kind: 'lights', date: '2026-12-05', cost: 89 },
    { id: 'm2', name: 'Printed clip', kind: 'printed', date: '2026-12-06', cost: 0 },
    { id: 'm3', name: 'Printed mount', kind: 'printed', date: '2026-12-06', cost: 4.2 },
  ] }] };
  const data = readSource(src, memory({ 'vehicle-log:v1': withMods }));
  const w = wanted(src, data, on(), TODAY);
  const m1 = w.find(x => x.id === 'm1');
  assert.deepEqual([m1.amount, m1.note], [89, 'Civic: Fog lights']);
  assert.equal(w.some(x => x.id === 'm2'), false); // nothing spent
  assert.equal(w.some(x => x.id === 'm3'), false); // printed: the filament was already spending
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

const splits = {
  people: [{ id: 'taz', name: 'Tazire' }, { id: 'sam', name: 'Sam Lee' }],
  entries: [
    // You paid $90, split three ways: your $30 counts.
    { id: 'b1', type: 'expense', date: '2026-12-05', title: 'Dinner', payer: 'me', mode: 'equal', totalCents: 9000, participants: [{ who: 'me' }, { who: 'taz' }, { who: 'sam' }] },
    // Tazire paid; your $25 share counts too.
    { id: 'b2', type: 'expense', date: '2026-12-06', title: 'Costco run', payer: 'taz', mode: 'exact', participants: [{ who: 'me', cents: 2500 }, { who: 'taz', cents: 4000 }] },
    // You paid for others only: not your spending.
    { id: 'b3', type: 'expense', date: '2026-12-07', title: 'Tickets', payer: 'me', mode: 'equal', totalCents: 4000, participants: [{ who: 'taz' }, { who: 'sam' }] },
    { id: 'i1', type: 'iou', date: '2026-12-08', person: 'taz', direction: 'iOwe', cents: 1200, title: 'movie' },
    { id: 'i2', type: 'iou', date: '2026-12-08', person: 'sam', direction: 'owesMe', cents: 800 },
    { id: 'p1', type: 'payment', date: '2026-12-09', from: 'taz', to: 'me', cents: 3000, method: 'venmo' },
    { id: 'p2', type: 'payment', date: '2026-12-10', from: 'me', to: 'taz', cents: 2500, method: 'zelle' },
    { id: 'b9', type: 'expense', date: '2026-12-20', title: 'Later', payer: 'taz', mode: 'equal', totalCents: 2000, participants: [{ who: 'me' }, { who: 'taz' }] },
  ],
};

test('Bill Splitter: your shares and IOUs you owe are spending; paybacks are never added', () => {
  const src = sourceOf('bill-splitter');
  const data = readSource(src, memory({ 'bill-splitter:v1': splits }));
  const w = wanted(src, data, on('2026-12-01', 'eating-out'), TODAY);
  assert.deepEqual(w.map(x => [x.id, x.amount, x.kind, x.note]), [
    ['b1', 30, 'expense', 'Dinner: your share (you paid)'],
    ['b2', 25, 'expense', 'Costco run: your share (Tazire paid)'],
    ['i1', 12, 'expense', 'IOU to Tazire: movie'],
  ]); // b3 (not yours), the IOU Sam owes you, both payments and the future bill are left out
  assert.ok(w.every(x => x.kind === 'expense'));
  assert.equal(sourceCurrency(src, data), 'USD');
});

test('Bill Splitter in a statement: paybacks, settling up and bills you split', () => {
  const src = sourceOf('bill-splitter');
  const data = readSource(src, memory({ 'bill-splitter:v1': splits }));
  const link = on('2026-12-01', 'eating-out');
  const m = (date, desc, amount, kind) => splitterMatch({ date, desc, amount, kind }, data, link);
  assert.deepEqual(m('2026-12-10', 'VENMO CASHOUT', 30, 'income'), { type: 'payback', who: 'Tazire' });
  assert.deepEqual(m('2026-12-11', 'ZELLE PAYMENT', 25, 'expense'), { type: 'settle', who: 'Tazire' });
  assert.deepEqual(m('2026-12-06', 'OLIVE GARDEN', 90, 'expense'), { type: 'bill', share: 30 });
  assert.equal(m('2026-12-12', 'Zelle from SAM LEE', 15, 'income'), null); // a friend's name but nothing recorded for that amount
  // IOUs: Sam paying back the $8 he owes, you paying off the $12 you owe, and the $8 you bought for Sam on your card.
  assert.deepEqual(m('2026-12-15', 'Zelle from SAM LEE', 8, 'income'), { type: 'payback', who: 'Sam Lee' });
  assert.deepEqual(m('2026-12-12', 'VENMO PAYMENT', 12, 'expense'), { type: 'settle', who: 'Tazire' });
  assert.deepEqual(m('2026-12-08', 'BEST BUY', 8, 'expense'), { type: 'lent', who: 'Sam Lee' });
  assert.equal(m('2026-12-15', 'DEPOSIT', 8, 'income'), null); // no payment app and no name
  assert.equal(m('2026-12-12', 'PAYROLL', 30, 'income'), null);
  assert.equal(m('2026-12-30', 'VENMO CASHOUT', 30, 'income'), null); // too long after the payment
  assert.equal(m('2026-12-12', 'SAMS CLUB', 15, 'expense'), null); // a name alone isn't a payment app
  // A bill before the link's start, or deleted here, didn't count, so its charge isn't explained.
  assert.equal(splitterMatch({ date: '2026-12-06', desc: 'OLIVE GARDEN', amount: 90, kind: 'expense' }, data, on('2026-12-06')), null);
  assert.equal(splitterMatch({ date: '2026-12-06', desc: 'OLIVE GARDEN', amount: 90, kind: 'expense' }, data, { ...link, skip: ['b1'] }), null);
  // Link off: nothing is matched.
  assert.equal(splitterMatch({ date: '2026-12-10', desc: 'VENMO', amount: 30, kind: 'income' }, data, { ...link, on: false }), null);
});
