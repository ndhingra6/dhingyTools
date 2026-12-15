import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nicePrice, suggestPrice, staleDrop, totals, byMonth, byPlace, netOf, daysBetween, listingText } from '../public/js/pricing.js';
import { normalizeItem } from '../public/js/store.js';

test('prices round the way people write them', () => {
  assert.equal(nicePrice(7.4), 7);
  assert.equal(nicePrice(43), 45);
  assert.equal(nicePrice(117), 120);
  assert.equal(nicePrice(1234), 1250);
  assert.equal(nicePrice(0), 0);
  assert.equal(nicePrice(0.3), 1);
});

test('suggested price: condition and age bring it down, ask > fair > floor', () => {
  assert.equal(suggestPrice({ paid: 0 }), null);
  const nu = suggestPrice({ paid: 200, condition: 'new' });
  const good = suggestPrice({ paid: 200, condition: 'good' });
  const oldGood = suggestPrice({ paid: 200, condition: 'good', years: 5 });
  assert.equal(nu.fair, 160);
  assert.equal(good.fair, 100);
  assert.ok(oldGood.fair < good.fair);
  assert.ok(good.ask > good.fair && good.fair > good.floor);
  // Very old items don't fall below 40% of the condition price.
  assert.equal(suggestPrice({ paid: 200, condition: 'good', years: 60 }).fair, 40);
});

test('days between dates', () => {
  assert.equal(daysBetween('2026-03-01', '2026-03-31'), 30);
  assert.equal(daysBetween('2026-12-01', '2026-12-01'), 0);
});

test('a quiet listing gets a price drop, never below the lowest price', () => {
  const it = normalizeItem({ name: 'Chair', price: 50, listedDate: '2026-11-01' });
  assert.equal(staleDrop(it, '2026-11-10', 14), null);
  assert.deepEqual(staleDrop(it, '2026-11-20', 14), { days: 19, to: 45 });
  const floored = normalizeItem({ name: 'Chair', price: 50, floor: 48, listedDate: '2026-11-01' });
  assert.equal(staleDrop(floored, '2026-11-20', 14).to, 48);
  const atFloor = normalizeItem({ name: 'Chair', price: 50, floor: 50, listedDate: '2026-11-01' });
  assert.equal(staleDrop(atFloor, '2026-11-20', 14), null);
  // A recent price change resets the clock.
  const dropped = normalizeItem({ name: 'Chair', price: 45, listedDate: '2026-11-01', history: [{ date: '2026-11-15', price: 50 }] });
  assert.equal(staleDrop(dropped, '2026-11-20', 14), null);
  // Sold and pending items are left alone.
  assert.equal(staleDrop({ ...it, status: 'pending' }, '2026-12-20', 14), null);
  // Cheap items still drop by at least $1.
  assert.equal(staleDrop(normalizeItem({ name: 'Mug', price: 3, listedDate: '2026-11-01' }), '2026-12-01', 14).to, 2);
});

test('totals: what you made after fees, what is still for sale', () => {
  const items = [
    normalizeItem({ name: 'A', price: 100, paid: 300, status: 'sold', soldPrice: 90, fees: 10, listedDate: '2026-10-01', soldDate: '2026-10-11', where: 'eBay' }),
    normalizeItem({ name: 'B', price: 50, status: 'sold', soldPrice: 50, listedDate: '2026-11-01', soldDate: '2026-11-03', where: 'Craigslist' }),
    normalizeItem({ name: 'C', price: 40, status: 'pending' }),
    normalizeItem({ name: 'D', price: 25 }),
  ];
  assert.equal(netOf(items[0]), 80);
  const k = totals(items);
  assert.equal(k.made, 130);
  assert.equal(k.gross, 140);
  assert.equal(k.fees, 10);
  assert.equal(k.soldCount, 2);
  assert.equal(k.openCount, 2);
  assert.equal(k.pendingCount, 1);
  assert.equal(k.openValue, 65);
  assert.equal(Math.round(k.ofAsking * 100), 93);
  assert.deepEqual(k.paidBack, { net: 80, paid: 300, count: 1 });
  assert.equal(k.avgDays, 6);
  assert.deepEqual(byMonth(items).map(m => [m.month, m.made]), [['2026-11', 50], ['2026-10', 80]]);
  assert.deepEqual(byPlace(items).map(p => p.where), ['eBay', 'Craigslist']);
});

test('listing text to paste', () => {
  const it = normalizeItem({ name: 'Desk', price: 60, condition: 'likenew', description: 'Pickup only.' });
  assert.equal(listingText(it, n => `$${n}`), 'Desk – $60\n\nCondition: Like new\n\nPickup only.');
});
