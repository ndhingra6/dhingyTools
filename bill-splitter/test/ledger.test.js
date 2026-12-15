import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME } from '../public/js/split.js';
import { summary, balanceWith, historyWith, openItems, pairBalances } from '../public/js/ledger.js';
import { balanceText, venmoNote, expenseText, shortDate, VENMO_NOTE_MAX } from '../public/js/text.js';

const fmt = c => `$${(c / 100).toFixed(2)}`;
const names = { t: 'Tazire', s: 'Sam' };
const nameOf = id => names[id] || 'Someone';

const costco = { id: 'c', type: 'expense', date: '2026-12-12', title: 'Costco run', payer: ME, mode: 'items', participants: [{ who: ME }, { who: 't' }],
  items: [{ name: 'Water', cents: 1000, who: [ME, 't'] }, { name: 'Coffee', cents: 2000, who: ['t'] }], taxCents: 0, tipCents: 0, createdAt: '1' };
const pizza = { id: 'p', type: 'expense', date: '2026-12-14', title: 'Pizza', payer: 't', mode: 'equal', totalCents: 3000, participants: [{ who: ME }, { who: 't' }, { who: 's' }], createdAt: '2' };
const iou = { id: 'i', type: 'iou', date: '2026-12-13', title: 'Movie tickets', person: 't', direction: 'owesMe', cents: 900, createdAt: '3' };

test('balances: what each person owes you, and what friends owe each other', () => {
  const entries = [costco, pizza, iou];
  // Tazire: 2500 (costco) + 900 (iou) - 1000 (my pizza share) = 2400
  assert.equal(balanceWith(entries, 't'), 2400);
  const s = summary(entries);
  assert.deepEqual(s.people, [{ id: 't', cents: 2400 }]);
  assert.equal(s.owedToMe, 2400);
  assert.equal(s.iOwe, 0);
  assert.deepEqual(s.others, [{ from: 's', to: 't', cents: 1000 }]);
});

test('a payment settles up; the breakdown starts after the last time you were square', () => {
  const pay = { id: 'v', type: 'payment', date: '2026-12-15', from: 't', to: ME, cents: 2400, method: 'venmo', createdAt: '4' };
  const later = { id: 'l', type: 'iou', date: '2026-12-16', title: 'Gas', person: 't', direction: 'iOwe', cents: 1500, createdAt: '5' };
  const entries = [costco, pizza, iou, pay, later];
  assert.equal(balanceWith(entries, 't'), -1500);
  const hist = historyWith(entries, 't');
  assert.deepEqual(hist.map(r => r.balance), [2500, 3400, 2400, 0, -1500]);
  assert.deepEqual(openItems(entries, 't').map(r => r.entry.id), ['l']);
  assert.deepEqual(openItems([costco, pizza, iou], 't').map(r => r.entry.id), ['c', 'i', 'p']);
  assert.deepEqual(pairBalances([pay]), [{ from: ME, to: 't', cents: 2400 }]);
});

test('Venmo-ready text for a request and for paying someone back', () => {
  const items = openItems([costco, iou], 't');
  const r = balanceText({ person: { name: 'Tazire Smith' }, cents: 3400, items, fmt, nameOf, myVenmo: 'nikhil', thisYear: 2026 });
  assert.equal(r.direction, 'request');
  assert.equal(r.amount, '$34.00');
  assert.equal(r.note, 'Costco run Dec 12 + Movie tickets Dec 13');
  assert.match(r.message, /^Hey Tazire! You owe me \$34\.00\./);
  assert.match(r.message, /• Costco run \(Dec 12\): \$25\.00/);
  assert.match(r.message, /Venmo @nikhil/);
  const one = balanceText({ person: { name: 'Sam', venmo: 'sam-k' }, cents: -1000, items: [{ entry: pizza, delta: -1000 }], fmt, nameOf, thisYear: 2026 });
  assert.equal(one.direction, 'pay');
  assert.match(one.message, /I owe you \$10\.00 for Pizza\./);
  assert.match(one.message, /@sam-k/);
});

test('the Venmo note fits in 280 characters', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ entry: { type: 'iou', title: `Lunch number ${i}`, date: '2026-01-05' } }));
  const n = venmoNote(many, nameOf, 2026);
  assert.ok(n.length <= VENMO_NOTE_MAX, n.length);
  assert.match(n, /\+ \d+ more$/);
  assert.equal(shortDate('2025-03-04', 2026), 'Mar 4, 2025');
});

test('a bill summary for the group chat lists each share and items', () => {
  const t = expenseText(costco, { fmt, nameOf, myName: 'Nikhil', thisYear: 2026 });
  assert.match(t, /^Costco run \(Dec 12\): \$30\.00 total, paid by Nikhil\./);
  assert.match(t, /• Tazire: \$25\.00 for Water \(split 2 ways\), Coffee/);
  assert.match(t, /Tazire owes Nikhil \$25\.00\./);
});
