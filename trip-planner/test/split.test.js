import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balances, settleUp, sharesOf, totalSpent, byCategory, settleText } from '../public/js/split.js';
import { normalizeTrip } from '../public/js/store.js';

const people = [{ id: 'a', name: 'Alex' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cam' }];

test('shares always add back up to what was paid, odd cents to the first sharers', () => {
  const s = sharesOf({ amount: 10, among: [] }, people);
  assert.deepEqual([...s.values()], [334, 333, 333]);
  const two = sharesOf({ amount: 9.99, among: ['b', 'c'] }, people);
  assert.deepEqual([...two], [['b', 500], ['c', 499]]);
  // Sharers who left the trip are ignored; nobody left means everyone.
  assert.equal(sharesOf({ amount: 3, among: ['zz'] }, people).size, 3);
});

test('balances and the fewest payments to settle up', () => {
  const trip = { travellers: people, expenses: [
    { id: '1', amount: 300, paidBy: 'a', among: [] },
    { id: '2', amount: 60, paidBy: 'b', among: [] },
    { id: '3', amount: 30, paidBy: 'c', among: ['b', 'c'], cat: 'Food' },
  ] };
  const rows = balances(trip);
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.a.paid, 300);
  assert.equal(by.a.share, 120);
  assert.equal(by.a.net, 180);
  assert.equal(by.b.net, 60 - 120 - 15);
  assert.equal(by.c.net, 30 - 120 - 15);
  assert.equal(rows.reduce((s, r) => s + Math.round(r.net * 100), 0), 0);
  const pay = settleUp(rows);
  assert.deepEqual(pay, [{ from: 'c', to: 'a', amount: 105 }, { from: 'b', to: 'a', amount: 75 }]);
  assert.equal(totalSpent(trip), 390);
});

test('a recorded payment settles a debt and is not counted as spending', () => {
  const trip = { travellers: people.slice(0, 2), expenses: [
    { id: '1', amount: 100, paidBy: 'a', among: [], cat: 'Lodging' },
    { id: '2', kind: 'payment', amount: 50, paidBy: 'b', among: ['a'] },
  ] };
  assert.deepEqual(settleUp(balances(trip)), []);
  assert.equal(totalSpent(trip), 100);
  assert.deepEqual(byCategory(trip), [['Lodging', 100]]);
  assert.equal(balances(trip).find(r => r.id === 'b').paid, 0);
});

test('settle-up text for the group chat', () => {
  const trip = normalizeTrip({ name: 'Lake weekend', travellers: people.slice(0, 2), expenses: [{ amount: 80, paidBy: 'a' }] });
  const text = settleText(trip, n => `$${n.toFixed(2)}`);
  assert.match(text, /Total spent: \$80\.00/);
  assert.match(text, /Bo pays Alex \$40\.00/);
});
