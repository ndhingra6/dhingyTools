import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeTxn, normalizeCategory, normalizeRecurring, normalizeState, sampleState, amount, STORAGE_KEY } from '../public/js/store.js';
import { monthSummary } from '../public/js/budget.js';
import { toCSV, csvCell } from '../public/js/files.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}
const today = '2026-12-15';

test('amounts read the way people type them', () => {
  assert.equal(amount('$1,234.50'), 1234.5);
  assert.equal(amount('12,5'), 12.5);
  assert.equal(amount(' 9.999 '), 10);
  assert.equal(amount(''), null);
  assert.equal(amount('abc'), null);
  assert.equal(amount(-3), 3);
});

test('a new store starts with the starter categories and saves what is added', () => {
  const mem = memory();
  const s = createStore(mem);
  assert.ok(s.isEmpty());
  assert.ok(s.category('groceries'));
  const t = s.saveTxn({ amount: '42.10', categoryId: 'groceries', note: '  Weekly shop ', date: '2026-12-03' }, today);
  assert.equal(t.amount, 42.1);
  assert.equal(t.note, 'Weekly shop');
  assert.equal(t.kind, 'expense');
  const again = createStore(mem);
  assert.equal(again.state.txns.length, 1);
  assert.ok(mem.map.has(STORAGE_KEY));
  assert.ok(!again.isEmpty());
});

test('normalizing: bad values fall back; unknown categories are dropped', () => {
  const n = normalizeTxn({ amount: 'x', date: 'soon', kind: 'gift', categoryId: 'nope' }, today, new Set(['food']));
  assert.equal(n.amount, 0);
  assert.equal(n.date, today);
  assert.equal(n.kind, 'expense');
  assert.equal(n.categoryId, '');
  const c = normalizeCategory({ kind: 'income', budget: 100, rollover: true }, today);
  assert.equal(c.budget, null);
  assert.equal(c.rollover, false);
  assert.equal(normalizeCategory({ budget: 100, rollover: true }, today).rolloverFrom, '2026-12');
  assert.equal(normalizeCategory({ budget: null, rollover: true }, today).rollover, false);
  const r = normalizeRecurring({ day: 45, start: '2026-12-31', end: '2026-01-01' }, today);
  assert.equal(r.day, 31);
  assert.equal(r.end, '');
});

test('turning rollover on starts counting from this month', () => {
  const s = createStore(memory());
  s.saveCategory({ ...s.category('travel'), budget: 100, rollover: true }, today);
  assert.equal(s.category('travel').rolloverFrom, '2026-12');
  s.saveCategory({ ...s.category('travel'), budget: 120 }, '2027-02-01');
  assert.equal(s.category('travel').rolloverFrom, '2026-12');
});

test('deleting a category leaves its transactions uncategorised, and undo puts it back', () => {
  const s = createStore(memory());
  const t = s.saveTxn({ amount: 5, categoryId: 'eating-out' }, today);
  const undo = s.removeCategory('eating-out');
  assert.equal(s.txn(t.id).categoryId, '');
  s.restoreCategory(undo);
  assert.equal(s.txn(t.id).categoryId, 'eating-out');
});

test('a recurring item fills in past months once', () => {
  const s = createStore(memory());
  const r = s.saveRecurring({ name: 'Rent', amount: 1200, categoryId: 'rent', day: 1, start: '2026-10-01' }, today);
  assert.equal(s.postRecurring(today).length, 3);
  assert.equal(s.postRecurring(today).length, 0);
  assert.equal(s.recurringItem(r.id).posted, '2026-12-01');
  // Changing only the amount doesn't post again.
  s.saveRecurring({ ...s.recurringItem(r.id), amount: 1250 }, today);
  assert.equal(s.postRecurring(today).length, 0);
  const undo = s.removeRecurring(r.id);
  assert.equal(s.state.txns.length, 3);
  s.restoreRecurring(undo);
  assert.equal(s.state.recurring.length, 1);
});

test('backups round-trip and other files are refused', () => {
  const a = createStore(memory());
  a.loadSample(today);
  const b = createStore(memory());
  assert.equal(b.importJSON(a.exportJSON()), a.state.txns.length);
  assert.deepEqual(b.state.categories, a.state.categories);
  assert.throws(() => b.importJSON('{"subs": []}'), /not a Budget Tracker backup/);
});

test('the sample budget is sensible', () => {
  const st = sampleState(today);
  assert.ok(st.txns.length > 50);
  assert.ok(st.txns.every(t => t.date <= today));
  const s = monthSummary(st, '2026-12', today);
  assert.ok(s.income > 0 && s.spent > 0 && s.left > 0);
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(st)), today), st);
});

test('the spreadsheet export signs money out and defuses formulas', () => {
  const csv = toCSV([
    { date: '2026-12-01', amount: 10, kind: 'expense', categoryId: 'food', note: '=SUM(A1)', desc: '', recurringId: '' },
    { date: '2026-12-02', amount: 99.5, kind: 'income', categoryId: '', note: 'Pay, "bonus"', desc: '', recurringId: 'r' },
  ], [{ id: 'food', name: 'Food' }], { currency: 'USD' });
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'Date,Type,Category,Note,Statement text,Amount (USD),Recurring');
  assert.equal(lines[1], '2026-12-02,Income,Uncategorised,"Pay, ""bonus""",,99.50,Yes');
  assert.equal(lines[2], "2026-12-01,Spending,Food,'=SUM(A1),,-10.00,");
  assert.equal(csvCell('-12.50'), '-12.50');
});
