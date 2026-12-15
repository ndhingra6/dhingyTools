import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths } from '../public/js/dates.js';
import {
  chargesWithHistory, monthlySpend, budgetStatus, tracksUsage, lastUsed, costPerUse, worthIt, worthItList, monthlyCost,
} from '../public/js/billing.js';
import { createStore, normalizeUsage, normalizeSub } from '../public/js/store.js';

const today = '2026-12-14';
const sub = o => normalizeSub({ name: 'x', amount: 10, every: 1, unit: 'month', anchor: today, status: 'active', category: 'streaming', ...o }, today);
function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

// ---------- Spending over time ----------

test('past charges are counted back before the anchor', () => {
  const s = sub({ anchor: '2026-12-20' });
  assert.deepEqual(chargesWithHistory(s, '2026-09-01', '2027-01-31'), ['2026-09-20', '2026-10-20', '2026-11-20', '2026-12-20', '2027-01-20']);
});

test('history stops at the start date, the trial end and the cancel date', () => {
  assert.deepEqual(chargesWithHistory(sub({ anchor: '2026-12-20', started: '2026-10-20' }), '2026-09-01', '2026-12-31'), ['2026-10-20', '2026-11-20', '2026-12-20']);
  assert.deepEqual(chargesWithHistory(sub({ anchor: '2026-11-05', trialEnd: '2026-11-05' }), '2026-09-01', '2026-12-31'), ['2026-11-05', '2026-12-05']);
  const c = sub({ anchor: '2027-01-03', status: 'cancelled', cancelledOn: '2026-11-10' });
  assert.deepEqual(chargesWithHistory(c, '2026-09-01', '2027-02-28'), ['2026-09-03', '2026-10-03', '2026-11-03']);
  assert.deepEqual(chargesWithHistory(sub({ anchor: '2026-12-20', status: 'paused' }), '2026-09-01', '2026-12-31'), []);
  assert.deepEqual(chargesWithHistory(sub({ status: 'trial', trialEnd: '2026-12-20' }), '2026-09-01', '2026-12-31'), ['2026-12-20']);
});

test('month-end plans keep their day going backwards', () => {
  assert.deepEqual(chargesWithHistory(sub({ anchor: '2027-03-31' }), '2027-01-01', '2027-03-31'), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('monthly spend uses the price on the day, your share, and leaves out trials', () => {
  const subs = [
    sub({ name: 'a', anchor: '2026-12-10', priceChanges: [{ date: '2026-11-01', from: 8, to: 10 }] }),
    sub({ name: 'b', amount: 120, unit: 'year', anchor: '2027-01-15' }),
    sub({ name: 'c', amount: 20, anchor: '2026-12-01', share: { people: 4, iPay: true } }),
    sub({ name: 't', status: 'trial', trialEnd: '2026-12-20' }),
  ];
  const months = monthlySpend(subs, '2026-10', 4, today);
  assert.deepEqual(months.map(m => m.month), ['2026-10', '2026-11', '2026-12', '2027-01']);
  assert.deepEqual(months.map(m => m.amount), [13, 15, 15, 135]);
  assert.deepEqual(months.map(m => [m.past, m.current]), [[true, false], [true, false], [false, true], [false, false]]);
  assert.equal(months[3].top[0].sub.name, 'b');
});

test('budget status', () => {
  assert.equal(budgetStatus(90, null), null);
  assert.deepEqual(budgetStatus(90, 100), { budget: 100, monthly: 90, left: 10, over: false, pct: 0.9 });
  assert.equal(budgetStatus(120, 100).over, true);
});

// ---------- Worth it? ----------

test('usage is cleaned: sorted, one per day, since never after the first use', () => {
  assert.equal(normalizeUsage(null), null);
  assert.equal(normalizeUsage({ days: [] }), null);
  assert.deepEqual(normalizeUsage({ days: ['2026-12-01', 'bad', '2026-11-01', '2026-12-01'], since: '2026-11-20' }), { since: '2026-11-01', days: ['2026-11-01', '2026-12-01'], skip: null });
  assert.deepEqual(normalizeUsage({ skip: true }), { since: '', days: [], skip: true });
});

test('which plans are checked for use', () => {
  assert.equal(tracksUsage(sub({})), true);
  assert.equal(tracksUsage(sub({ category: 'insurance' })), false);
  assert.equal(tracksUsage(sub({ category: 'insurance', usage: { days: ['2026-12-01'] } })), true);
  assert.equal(tracksUsage(sub({ usage: { skip: true } })), false);
  assert.equal(worthIt(sub({ usage: { skip: true } }), today), null);
});

test('worth it levels go by days since last use', () => {
  const lvl = u => worthIt(sub({ usage: u }), today).level;
  assert.equal(worthIt(sub({}), today).level, 'unknown');
  assert.equal(lvl({ since: addDays(today, -10) }), 'new');
  assert.equal(lvl({ since: addDays(today, -40) }), 'fading');
  assert.equal(lvl({ days: [addDays(today, -5)] }), 'used');
  assert.equal(lvl({ days: [addDays(today, -30)] }), 'fading');
  assert.equal(lvl({ days: [addDays(today, -60)] }), 'idle');
  assert.equal(worthIt(sub({ usage: { days: [addDays(today, -61)] } }), today).daysSince, 61);
  assert.equal(lastUsed(sub({ usage: { days: ['2026-10-01', '2026-12-01'] } })), '2026-12-01');
});

test('cost per use over at least 30 and at most 90 days', () => {
  const s = sub({ amount: 36.5, unit: 'year', usage: { days: [today, addDays(today, -1)] } }); // 0.10 a day
  const c = costPerUse(s, today);
  assert.equal(c.days, 30);
  assert.equal(c.uses, 2);
  assert.ok(Math.abs(c.perUse - 1.5) < 1e-9);
  const long = costPerUse(sub({ amount: 36.5, unit: 'year', usage: { since: '2025-01-01', days: [addDays(today, -100)] } }), today);
  assert.equal(long.days, 90);
  assert.equal(long.uses, 0);
  assert.equal(long.perUse, null);
  assert.equal(costPerUse(sub({}), today), null);
});

test('the worth it list puts unused plans first and sums what they cost', () => {
  const subs = [
    sub({ name: 'used', usage: { days: [today] } }),
    sub({ name: 'idle', amount: 12, usage: { days: [addDays(today, -90)] } }),
    sub({ name: 'fading', amount: 6, usage: { days: [addDays(today, -35)] } }),
    sub({ name: 'unknown' }),
    sub({ name: 'insurance', category: 'insurance' }),
    sub({ name: 'gone', status: 'cancelled', cancelledOn: '2026-11-01', usage: { days: [addDays(today, -200)] } }),
  ];
  const w = worthItList(subs, today);
  assert.deepEqual(w.rows.map(r => r.sub.name), ['idle', 'fading', 'unknown', 'used']);
  assert.equal(w.unusedMonthly, 18);
});

test('the store marks use, with undo', () => {
  const st = createStore(memory());
  const s = st.saveSub({ name: 'A', amount: 5, category: 'streaming' }, today);
  const before = st.markUsed(s.id, today);
  assert.equal(before, null);
  st.markUsed(s.id, addDays(today, -3));
  assert.deepEqual(st.sub(s.id).usage, { since: addDays(today, -3), days: [addDays(today, -3), today], skip: null });
  st.setUsage(s.id, before);
  assert.equal(st.sub(s.id).usage, null);
  st.setUsage(s.id, { skip: true });
  assert.equal(tracksUsage(st.sub(s.id)), false);
  st.markUsed(s.id, today);
  assert.equal(tracksUsage(st.sub(s.id)), true);
});

test('the sample list has a budget and plans to check', () => {
  const st = createStore(memory());
  st.loadSample(today);
  assert.equal(st.state.settings.budget, 225);
  const w = worthItList(st.state.subs, today);
  assert.ok(w.unused.length >= 2);
  assert.ok(monthlySpend(st.state.subs, addMonths(today, -11).slice(0, 7), 18, today).every(m => m.amount > 0));
  assert.ok(monthlyCost(st.state.subs[0]) > 0);
});
