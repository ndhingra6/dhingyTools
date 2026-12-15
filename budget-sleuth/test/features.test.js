import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecast, monthlyPace, saved, monthsBetween } from '../public/js/goals.js';
import { yearSummary, changesVsLastMonth, monthSummary } from '../public/js/budget.js';
import { subscriptionCharges, upcomingSubscriptionCharges, readSubscriptions, subsMonthly } from '../public/js/subs.js';
import { createStore, normalizeState, normalizeGoal, OLD_STORAGE_KEY, STORAGE_KEY } from '../public/js/store.js';
import { isDuplicate } from '../public/js/statement.js';

const today = '2026-12-15';
const goal = (target, moves, by = '') => normalizeGoal({ name: 'Holiday', target, by, moves }, today);

test('goals: saved, pace and months', () => {
  const g = goal(2000, [{ date: '2026-10-01', amount: 200 }, { date: '2026-11-01', amount: 200 }, { date: '2026-12-01', amount: 200 }]);
  assert.equal(saved(g), 600);
  assert.equal(monthsBetween('2026-12', '2027-06'), 6);
  // 600 over the 76 days since the first money: about 240 a month.
  assert.ok(Math.abs(monthlyPace(g, today) - 240.32) < 1);
});

test('goals: on track, behind, no deadline, no pace and done', () => {
  const moves = [{ date: '2026-09-20', amount: 300 }, { date: '2026-10-20', amount: 300 }, { date: '2026-11-20', amount: 300 }];
  const onTrack = forecast(goal(2000, moves, '2027-06'), today);
  assert.equal(onTrack.state, 'on-track');
  assert.equal(onTrack.saved, 900);
  assert.equal(onTrack.finish, '2027-04'); // 1,100 to go at about 300 a month: 4 more months
  const behind = forecast(goal(2000, moves, '2027-02'), today);
  assert.equal(behind.state, 'behind');
  assert.equal(behind.needed, Math.round(1100 / 3 * 100) / 100);
  assert.equal(forecast(goal(2000, moves), today).state, 'no-date');
  assert.equal(forecast(goal(2000, []), today).state, 'no-pace');
  assert.equal(forecast(goal(2000, [], '2027-06'), today).state, 'behind');
  assert.equal(forecast(goal(500, moves), today).state, 'done');
  assert.equal(forecast(goal(2000, moves, '2026-11'), today).state, 'behind');
});

test('goal money moves in and out, and bad entries are dropped', () => {
  const s = createStore({ getItem: () => null, setItem() {} });
  const g = s.saveGoal({ name: 'Bike', target: '800' }, today);
  s.moveToGoal(g.id, 300, '2026-12-01');
  s.moveToGoal(g.id, -50, '2026-12-10');
  assert.equal(saved(s.goal(g.id)), 250);
  assert.equal(normalizeGoal({ target: 10, moves: [{ date: 'x', amount: 5 }, { date: today, amount: 0 }] }).moves.length, 0);
  // Money put into goals this month shows in the month summary.
  assert.equal(monthSummary(s.state, '2026-12', today).goalMoves, 250);
});

const tx = (date, amount, categoryId, kind = 'expense') => ({ date, amount, categoryId, kind });

test('year summary: months, averages over months with data, budgets so far', () => {
  const state = normalizeState({
    categories: [{ id: 'food', name: 'Food', kind: 'expense', budget: 100 }, { id: 'pay', name: 'Pay', kind: 'income' }],
    txns: [tx('2026-10-03', 80, 'food'), tx('2026-11-03', 150, 'food'), tx('2026-12-03', 40, 'food'), tx('2026-11-01', 1000, 'pay', 'income'), tx('2025-12-01', 999, 'food')],
  }, today);
  const y = yearSummary(state, 2026, today);
  assert.equal(y.months.length, 12);
  assert.equal(y.spent, 270);
  assert.equal(y.income, 1000);
  assert.equal(y.monthsCounted, 3);
  assert.equal(y.avgSpent, 90);
  assert.equal(y.rows[0].budget, 300);
  assert.equal(y.rows[0].diff, 30);
  assert.equal(y.best.ym, '2026-11');
  assert.equal(y.priciest.ym, '2026-11');
  assert.ok(y.months[11].future === false && yearSummary(state, 2027, today).months[0].future);
});

test('biggest changes compare this month so far with the same days of last month', () => {
  const state = normalizeState({
    categories: [{ id: 'food', name: 'Food', kind: 'expense' }, { id: 'fun', name: 'Fun', kind: 'expense' }, { id: 'car', name: 'Car', kind: 'expense' }],
    txns: [
      tx('2026-11-05', 100, 'food'), tx('2026-11-20', 500, 'food'), tx('2026-12-05', 160, 'food'),
      tx('2026-11-10', 90, 'fun'), tx('2026-12-02', 20, 'fun'),
      tx('2026-12-14', 45, 'car'),
    ],
  }, today);
  const c = changesVsLastMonth(state, '2026-12', today);
  assert.ok(c.partial);
  assert.deepEqual(c.items.map(x => [x.categoryId, x.change, x.pct]), [['fun', -70, -78], ['food', 60, 60], ['car', 45, null]]);
  // A past month compares whole months.
  const whole = changesVsLastMonth(state, '2026-11', today);
  assert.equal(whole.partial, false);
  assert.equal(whole.items.find(x => x.categoryId === 'food').change, 600);
});

const SUBS = {
  subs: [
    { id: 'a', name: 'Streamly', amount: 15, every: 1, unit: 'month', anchor: '2026-10-05', category: 'streaming' },
    { id: 'b', name: 'Paper', amount: 4, every: 1, unit: 'week', anchor: '2026-12-03', category: 'news' },
    { id: 'c', name: 'Trial', amount: 20, every: 1, unit: 'month', status: 'trial', trialEnd: '2026-12-20' },
    { id: 'd', name: 'Gym', amount: 40, every: 1, unit: 'month', anchor: '2026-12-01', status: 'paused' },
    { id: 'e', name: 'Shared', amount: 20, every: 1, unit: 'month', anchor: '2026-12-10', share: { people: 4, iPay: false } },
  ],
};
const storage = text => ({ getItem: k => (k === 'subscription-tracker:v1' ? text : null) });

test('reads Subscription Tracker’s list from the same browser', () => {
  assert.equal(readSubscriptions(storage(null), today), null);
  assert.equal(readSubscriptions(storage('not json'), today), null);
  const subs = readSubscriptions(storage(JSON.stringify(SUBS)), today);
  assert.equal(subs.length, 5);
  assert.equal(subsMonthly(subs, today).count, 3);
});

test('linked subscriptions: charges since the link began are added once; trials and paused plans are not', () => {
  const subs = readSubscriptions(storage(JSON.stringify(SUBS)), today);
  const link = { on: true, since: '2026-12-01', categoryId: 'subscriptions', posted: {} };
  const first = subscriptionCharges(subs, link, today);
  assert.deepEqual(first.txns.map(t => [t.subId, t.date, t.amount]).sort(), [
    ['a', '2026-12-05', 15], ['b', '2026-12-03', 4], ['b', '2026-12-10', 4], ['e', '2026-12-10', 5]]);
  const again = subscriptionCharges(subs, { ...link, posted: first.posted }, today);
  assert.equal(again.txns.length, 0);
  assert.equal(subscriptionCharges(subs, { ...link, on: false }, today).txns.length, 0);
  const coming = upcomingSubscriptionCharges(subs, link, today, '2026-12-31');
  assert.deepEqual(coming.map(c => [c.item.name, c.date]), [['Paper', '2026-12-17'], ['Paper', '2026-12-24'], ['Paper', '2026-12-31']]);
});

test('the store adds subscription charges, and turning the link on starts this month', () => {
  const s = createStore({ getItem: () => null, setItem() {} });
  s.setSubLink({ on: true }, today);
  assert.equal(s.state.subLink.since, '2026-12-01');
  const subs = readSubscriptions(storage(JSON.stringify(SUBS)), today);
  s.addSubCharges(subscriptionCharges(subs, s.state.subLink, today), today);
  assert.equal(s.state.txns.length, 4);
  assert.equal(s.addSubCharges(subscriptionCharges(subs, s.state.subLink, today), today).length, 0);
  s.setSubLink({ categoryId: 'bills' }, today);
  assert.ok(s.state.txns.every(t => t.categoryId === 'bills'));
  // A statement line for a charge already counted from Subscription Tracker is spotted.
  assert.ok(isDuplicate({ date: '2026-12-05', amount: 15, kind: 'expense', desc: 'STREAMLY.COM 800-555' }, s.state.txns));
});

test('data saved under the old Budget Tracker name is picked up', () => {
  const m = new Map([[OLD_STORAGE_KEY, JSON.stringify({ categories: [], txns: [{ date: today, amount: 5 }] })]]);
  const s = createStore({ getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  assert.equal(s.state.txns.length, 1);
  s.setSettings({ warnAt: 90 });
  assert.ok(m.has(STORAGE_KEY));
});
