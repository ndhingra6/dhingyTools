import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeParty } from '../public/js/store.js';
import { headcount, needed, itemStatus, shoppingItems, summary, partyText, daysUntil, sortParties, TEMPLATES } from '../public/js/plan.js';

const party = () => normalizeParty({
  id: 'p', name: 'Holiday potluck', date: '2026-12-20', host: 'Nikhil', hostCount: 2,
  items: [
    { id: 'main', name: 'Main dish', per: 8 },
    { id: 'ice', name: 'Ice', kind: 'drink', qty: 2, unit: 'bags' },
    { id: 'plates', name: 'Plates', kind: 'supply', qty: 1, hostBrings: true },
    { id: 'pie', name: 'Pie', qty: 1 },
  ],
  guests: [
    { id: 'a', name: 'Alex', adults: 2, kids: 2, rsvp: 'yes' },
    { id: 'b', name: 'Bo', adults: 1, rsvp: 'maybe' },
    { id: 'c', name: 'Cy', adults: 3, rsvp: 'yes' },
    { id: 'd', name: 'Di', adults: 1, rsvp: 'no' },
  ],
  claims: [
    { itemId: 'main', guestId: 'a', qty: 1 },
    { itemId: 'ice', guestId: 'c', qty: 2 },
    { itemId: 'pie', guestId: 'c', qty: 1 },
    { itemId: 'pie', guestId: 'a', qty: 1 },
  ],
});

test('headcount counts the host, yes guests and kids; maybes apart', () => {
  const hc = headcount(party());
  assert.equal(hc.total, 9);
  assert.equal(hc.kids, 2);
  assert.equal(hc.maybe, 1);
  assert.equal(hc.no, 1);
  assert.equal(hc.replies, 4);
});

test('per-person items follow the headcount', () => {
  assert.equal(needed({ per: 8, qty: 1 }, 9), 2);
  assert.equal(needed({ per: 8, qty: 1 }, 0), 1);
  assert.equal(needed({ per: null, qty: 3 }, 50), 3);
});

test('item status: claimed, left and over-claimed', () => {
  const rows = Object.fromEntries(itemStatus(party()).map(r => [r.item.id, r]));
  assert.equal(rows.main.need, 2);
  assert.equal(rows.main.left, 1);
  assert.equal(rows.ice.left, 0);
  assert.equal(rows.pie.over, true);
  assert.deepEqual(rows.pie.claimers.map(c => c.name), ['Cy', 'Alex']);
});

test('shopping: what nobody claimed, your own first', () => {
  const list = shoppingItems(party());
  assert.deepEqual(list.map(x => [x.item.id, x.left, x.mine]), [['plates', 1, true], ['main', 1, false]]);
  const s = summary(party());
  assert.equal(s.covered, 2);
  assert.equal(s.open, 1);
  assert.equal(s.hostBrings, 1);
});

test('plain-text summary lists who brings what', () => {
  const t = partyText(party());
  assert.match(t, /9 people coming \(2 kids\), 1 maybe/);
  assert.match(t, /Main dish \(2\): Alex, 1 still needed/);
  assert.match(t, /Ice \(2 bags\): Cy ×2/);
  assert.match(t, /Plates \(1\): Nikhil/);
  assert.doesNotMatch(t, /Di:/);
});

test('dates', () => {
  assert.equal(daysUntil(party(), '2026-12-15'), 5);
  const { up, past } = sortParties([{ date: '2026-12-01' }, { date: '' }, { date: '2026-12-30' }, { date: '2026-12-16' }], '2026-12-15');
  assert.deepEqual(up.map(p => p.date), ['2026-12-16', '2026-12-30', '']);
  assert.deepEqual(past.map(p => p.date), ['2026-12-01']);
});

test('every template is a clean list', () => {
  for (const t of Object.values(TEMPLATES)) for (const i of t.items) assert.ok(i.name && (i.qty || i.per));
});

test('amountText says "1 pack", not "1 packs"', async () => {
  const { amountText } = await import('../public/js/plan.js');
  assert.equal(amountText(1, { unit: 'packs' }), '1 pack');
  assert.equal(amountText(1, { unit: 'boxes' }), '1 box');
  assert.equal(amountText(1, { unit: 'glass' }), '1 glass');
  assert.equal(amountText(3, { unit: 'bags' }), '3 bags');
  assert.equal(amountText(2, { unit: '' }), '2');
});
