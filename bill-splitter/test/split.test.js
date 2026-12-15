import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME, allocate, computeShares, toCents, parseReceipt } from '../public/js/split.js';

const sum = a => a.reduce((x, y) => x + y, 0);

test('amounts read the way people type them, in cents', () => {
  assert.equal(toCents('34'), 3400);
  assert.equal(toCents('$1,234.50'), 123450);
  assert.equal(toCents('12,5'), 1250);
  assert.equal(toCents('3.00-'), -300);
  assert.equal(toCents('-4.99'), -499);
  assert.equal(toCents(''), null);
  assert.equal(toCents('abc'), null);
  assert.equal(toCents(19.99), 1999);
});

test('shares always add up to the bill, leftover cents to the biggest fractions', () => {
  assert.deepEqual(allocate(1000, [1, 1, 1]), [334, 333, 333]);
  assert.deepEqual(allocate(100, [1, 2]), [33, 67]);
  assert.deepEqual(allocate(-300, [1, 1]), [-150, -150]);
  assert.deepEqual(allocate(500, [0, 1, 0]), [0, 500, 0]);
  for (const t of [1, 7, 999, 12345]) assert.equal(sum(allocate(t, [3, 1, 1, 2])), t);
});

test('equal, shares and exact splits', () => {
  const people = [{ who: ME }, { who: 'a' }, { who: 'b', weight: 2 }];
  const eq = computeShares({ mode: 'equal', totalCents: 9000, participants: people });
  assert.deepEqual([...eq.shares.entries()], [[ME, 3000], ['a', 3000], ['b', 3000]]);
  const sh = computeShares({ mode: 'shares', totalCents: 10000, participants: people });
  assert.deepEqual([...sh.shares.values()], [2500, 2500, 5000]);
  const ex = computeShares({ mode: 'exact', participants: [{ who: ME, cents: 1200 }, { who: 'a', cents: 3400 }] });
  assert.equal(ex.total, 4600);
  assert.equal(ex.shares.get('a'), 3400);
});

test('a Costco run by item: shared items split, tax follows what each person bought', () => {
  const e = {
    mode: 'items', participants: [{ who: ME }, { who: 't' }],
    items: [
      { name: 'Water', cents: 499, who: [ME, 't'] },
      { name: 'Coffee', cents: 2000, who: ['t'] },
      { name: 'Coupon', cents: -300, who: ['t'] },
      { name: 'Nobody', cents: 100, who: [] },
    ],
    taxCents: 210,
  };
  const r = computeShares(e);
  assert.equal(r.subtotal, 2299);
  assert.equal(r.total, 2509);
  assert.equal(r.unassigned, 100);
  // me: 250 of water; t: 249 + 2000 - 300 = 1949. Tax 210 split 250:1949.
  assert.equal(r.shares.get(ME) + r.shares.get('t'), 2509 - 100);
  assert.equal(r.shares.get(ME), 250 + 24);
  assert.equal(r.shares.get('t'), 1949 + 186);
  assert.deepEqual(r.perItem.get('t').map(i => i.name), ['Water', 'Coffee', 'Coupon']);
});

test('a pasted Costco receipt becomes items, savings negative, tax kept apart', () => {
  const r = parseReceipt(`E 1234567 KS WATER 4.99 A
512515 COFFEE BEANS 19.99 N
340212 / 512515 3.00-
SUBTOTAL 21.98
TAX 1.65
**** TOTAL 23.63
some line without a price`);
  assert.deepEqual(r.items, [
    { name: 'KS WATER', cents: 499 },
    { name: 'COFFEE BEANS', cents: 1999 },
    { name: 'Instant savings', cents: -300 },
  ]);
  assert.equal(r.taxCents, 165);
});
