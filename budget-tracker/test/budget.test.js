import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueDate, occurrences, dueRecurring, upcomingRecurring, rolloverInto, level, daysLeft, monthSummary, history, shiftMonth, averageSpend } from '../public/js/budget.js';
import { normalizeState } from '../public/js/store.js';

const today = '2026-12-15';
const cat = (id, budget, extra = {}) => ({ id, name: id, kind: 'expense', budget, ...extra });
const tx = (date, amount, categoryId, kind = 'expense') => ({ date, amount, categoryId, kind });

test('months shift across years', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});

test('a recurring item on the 31st lands on the last day of shorter months', () => {
  assert.equal(dueDate({ day: 31 }, '2027-02'), '2027-02-28');
  assert.equal(dueDate({ day: 31 }, '2028-02'), '2028-02-29');
  assert.equal(dueDate({ day: 31 }, '2026-12'), '2026-12-31');
  assert.deepEqual(occurrences({ day: 31, start: '2026-10-15', end: '' }, '2026-10-01', '2027-01-01'), ['2026-10-31', '2026-11-30', '2026-12-31']);
});

test('recurring items post each due date once, up to today, and respect their end', () => {
  const rec = [
    { id: 'rent', name: 'Rent', amount: 1000, kind: 'expense', categoryId: 'rent', day: 1, start: '2026-10-01', end: '', posted: '' },
    { id: 'pay', name: 'Pay', amount: 3000, kind: 'income', categoryId: 'salary', day: 20, start: '2026-11-05', end: '', posted: '' },
    { id: 'gym', name: 'Gym', amount: 30, kind: 'expense', categoryId: '', day: 5, start: '2026-09-05', end: '2026-10-31', posted: '' },
  ];
  const first = dueRecurring(rec, today);
  assert.deepEqual(first.txns.filter(t => t.recurringId === 'rent').map(t => t.date), ['2026-10-01', '2026-11-01', '2026-12-01']);
  assert.deepEqual(first.txns.filter(t => t.recurringId === 'pay').map(t => t.date), ['2026-11-20']);
  assert.deepEqual(first.txns.filter(t => t.recurringId === 'gym').map(t => t.date), ['2026-09-05', '2026-10-05']);
  assert.equal(first.recurring[0].posted, '2026-12-01');
  // Running again the same day adds nothing; later in the month adds the pay.
  assert.equal(dueRecurring(first.recurring, today).txns.length, 0);
  const later = dueRecurring(first.recurring, '2026-12-20');
  assert.deepEqual(later.txns.map(t => [t.recurringId, t.date]), [['pay', '2026-12-20']]);
});

test('upcoming recurring items are the ones still to come this month', () => {
  const rec = [
    { id: 'a', name: 'A', amount: 10, kind: 'expense', categoryId: 'x', day: 1, start: '2026-01-01', end: '', posted: '2026-12-01' },
    { id: 'b', name: 'B', amount: 20, kind: 'expense', categoryId: 'x', day: 28, start: '2026-01-01', end: '', posted: '2026-11-28' },
    { id: 'c', name: 'C', amount: 30, kind: 'expense', categoryId: 'x', day: 20, start: '2026-01-01', end: '2026-12-10', posted: '' },
  ];
  assert.deepEqual(upcomingRecurring(rec, '2026-12', today).map(u => [u.item.id, u.date]), [['b', '2026-12-28']]);
  // A future month: everything in it.
  assert.deepEqual(upcomingRecurring(rec, '2027-01', today).map(u => u.item.id), ['a', 'b']);
});

test('rollover carries leftover and overspending forward from the month it was turned on', () => {
  const c = cat('travel', 100, { rollover: true, rolloverFrom: '2026-10' });
  const txns = [tx('2026-10-05', 40, 'travel'), tx('2026-11-02', 150, 'travel'), tx('2026-09-10', 999, 'travel')];
  assert.equal(rolloverInto(c, txns, '2026-10'), 0);
  assert.equal(rolloverInto(c, txns, '2026-11'), 60);
  assert.equal(rolloverInto(c, txns, '2026-12'), 10);
  assert.equal(rolloverInto({ ...c, rollover: false }, txns, '2026-12'), 0);
});

test('levels: ok, near the warning line, over', () => {
  assert.equal(level(50, 100, 80), 'ok');
  assert.equal(level(80, 100, 80), 'near');
  assert.equal(level(100, 100, 80), 'near');
  assert.equal(level(100.01, 100, 80), 'over');
  assert.equal(level(5, 0), 'over');
  assert.equal(level(0, 0), 'ok');
});

test('days left counts today, all of a future month and none of a past one', () => {
  assert.equal(daysLeft('2026-12', today), 17);
  assert.equal(daysLeft('2027-02', today), 28);
  assert.equal(daysLeft('2026-11', today), 0);
});

test('the month summary: left to spend, bills to come, per day and unbudgeted spending', () => {
  const state = normalizeState({
    categories: [cat('food', 400), cat('bills', 200), cat('fun', 100), cat('misc', null), { id: 'salary', name: 'Salary', kind: 'income' }],
    txns: [
      tx('2026-12-02', 150, 'food'), tx('2026-12-03', 120, 'fun'), tx('2026-12-04', 30, 'misc'), tx('2026-12-05', 12, ''),
      tx('2026-12-01', 2500, 'salary', 'income'), tx('2026-11-30', 999, 'food'),
    ],
    recurring: [{ id: 'p', name: 'Power', amount: 80, kind: 'expense', categoryId: 'bills', day: 20, start: '2026-01-20', posted: '2026-11-20' }],
    settings: { warnAt: 80 },
  }, today);
  const s = monthSummary(state, '2026-12', today);
  assert.equal(s.income, 2500);
  assert.equal(s.spent, 312);
  assert.equal(s.net, 2188);
  assert.equal(s.budgeted, 700);
  assert.equal(s.billsUpcoming, 80);
  // food 250 left + bills 120 left (200 - 80 to come) + fun overspent (counts 0)
  assert.equal(s.left, 370);
  assert.equal(s.over, 20);
  assert.equal(s.unbudgeted, 42);
  assert.equal(s.uncategorised, 12);
  assert.equal(s.perDay, Math.round(370 / 17 * 100) / 100);
  assert.equal(s.rows[0].cat.id, 'fun');
  assert.equal(s.rows[0].level, 'over');
  assert.equal(s.rows.find(r => r.cat.id === 'bills').upcoming, 80);
});

test('history and averages', () => {
  const txns = [tx('2026-10-01', 100, 'food'), tx('2026-11-01', 200, 'food'), tx('2026-11-03', 1000, 'pay', 'income'), tx('2026-12-01', 50, 'food')];
  assert.deepEqual(history(txns, '2026-12', 3), [
    { ym: '2026-10', income: 0, spent: 100 }, { ym: '2026-11', income: 1000, spent: 200 }, { ym: '2026-12', income: 0, spent: 50 }]);
  assert.equal(averageSpend(txns, 'food', '2026-12'), 100);
});
