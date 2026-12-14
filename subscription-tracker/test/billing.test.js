import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, addDays, daysBetween, monthGrid, isISODate } from '../public/js/dates.js';
import {
  nthCharge, firstIndexFrom, nextCharge, lastCharge, chargesBetween, monthlyCost, yearlyCost,
  totals, upcoming, dueSummary, trialAlerts, endedTrials, phase, cycleLabel, cycleShort, cycleKey,
} from '../public/js/billing.js';

const today = '2026-12-14';
const sub = o => ({ id: o.name || 'x', name: 'x', amount: 10, every: 1, unit: 'month', anchor: today, status: 'active', trialEnd: '', category: 'other', cancelledOn: '', ...o });

test('dates: month maths clamps to the month and keeps the anchor day', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-01-31', 2), '2026-03-31');
  assert.equal(addMonths('2026-02-28', 1, 31), '2026-03-31');
  assert.equal(addMonths('2026-11-15', 3), '2027-02-15');
  assert.equal(addMonths('2026-03-15', -3), '2025-12-15');
  assert.equal(addDays('2026-03-07', 2), '2026-03-09'); // across a DST change
  assert.equal(daysBetween('2026-12-14', '2027-01-01'), 18);
  assert.ok(isISODate('2028-02-29'));
  assert.ok(!isISODate('2026-02-29'));
  assert.ok(!isISODate('2026-13-01'));
});

test('dates: month grid starts on the chosen weekday and covers the month', () => {
  const sun = monthGrid(2026, 12, 0);
  assert.equal(sun[0][0], '2026-11-29'); // Dec 1 2026 is a Tuesday
  assert.ok(sun.at(-1).includes('2026-12-31'));
  const mon = monthGrid(2026, 12, 1);
  assert.equal(mon[0][0], '2026-11-30');
  assert.ok(sun.every(w => w.length === 7));
});

test('charges count from the anchor, so month-end plans come back to the 31st', () => {
  const a = '2026-01-31';
  assert.deepEqual([0, 1, 2, 3].map(k => nthCharge(a, 1, 'month', k)), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(nthCharge('2028-02-29', 1, 'year', 1), '2029-02-28');
  assert.equal(nthCharge('2028-02-29', 1, 'year', 4), '2032-02-29');
  assert.equal(nthCharge('2026-12-14', 2, 'week', 1), '2026-12-28');
  assert.equal(nthCharge('2026-12-14', 10, 'day', 2), '2027-01-03');
});

test('next charge rolls forward from a past payment date', () => {
  assert.equal(nextCharge(sub({ anchor: '2024-01-31' }), '2026-12-14'), '2026-12-31');
  assert.equal(nextCharge(sub({ anchor: '2024-01-31' }), '2026-12-31'), '2026-12-31'); // due today
  assert.equal(nextCharge(sub({ anchor: '2025-03-01', unit: 'year' }), today), '2027-03-01');
  assert.equal(nextCharge(sub({ anchor: '2026-12-01', unit: 'week' }), today), '2026-12-15');
  assert.equal(nextCharge(sub({ anchor: '2027-02-01' }), today), '2027-02-01'); // starts later
  assert.equal(nextCharge(sub({ anchor: '2025-06-10', every: 3 }), today), '2027-03-10');
  assert.equal(nextCharge(sub({ status: 'paused' }), today), null);
  assert.equal(nextCharge(sub({ status: 'cancelled' }), today), null);
  assert.equal(lastCharge(sub({ anchor: '2024-01-31' }), today), '2026-11-30');
  assert.equal(lastCharge(sub({ anchor: '2027-01-01' }), today), null);
  // brute-force check of firstIndexFrom against a linear scan
  for (const [anchor, every, unit] of [['2023-08-31', 1, 'month'], ['2024-02-29', 1, 'year'], ['2025-05-17', 3, 'week'], ['2025-12-30', 7, 'day'], ['2024-11-30', 6, 'month']]) {
    for (const from of ['2025-01-01', '2026-02-28', '2026-03-01', '2026-12-14', '2027-12-31']) {
      let k = 0;
      while (nthCharge(anchor, every, unit, k) < from) k++;
      assert.equal(firstIndexFrom(anchor, every, unit, from), k, `${anchor} ${every} ${unit} from ${from}`);
    }
  }
});

test('trials: phase, first charge on the end date, and the alert levels', () => {
  const t = sub({ name: 'T', status: 'trial', trialEnd: '2026-12-15', anchor: '2026-12-15' });
  assert.equal(phase(t, today), 'trial');
  assert.equal(phase(t, '2026-12-15'), 'trial'); // ends today: still time to cancel
  assert.equal(phase(t, '2026-12-16'), 'trial-ended');
  assert.equal(nextCharge(t, today), '2026-12-15');
  assert.equal(lastCharge(t, today), null);

  const subs = [
    t,
    sub({ name: 'Later', status: 'trial', trialEnd: '2026-12-20', anchor: '2026-12-20' }),
    sub({ name: 'Far', status: 'trial', trialEnd: '2027-01-30', anchor: '2027-01-30' }),
    sub({ name: 'Today', status: 'trial', trialEnd: today, anchor: today }),
    sub({ name: 'Gone', status: 'trial', trialEnd: '2026-12-10', anchor: '2026-12-10' }),
  ];
  const alerts = trialAlerts(subs, today, 7);
  assert.deepEqual(alerts.map(a => [a.sub.name, a.daysLeft, a.level]), [['Today', 0, 'urgent'], ['T', 1, 'urgent'], ['Later', 6, 'upcoming']]);
  assert.deepEqual(trialAlerts(subs, today, 3).map(a => a.sub.name), ['Today', 'T']);
  assert.deepEqual(endedTrials(subs, today).map(e => [e.sub.name, e.daysAgo]), [['Gone', 4]]);
});

test('monthly and yearly costs per cycle', () => {
  assert.equal(monthlyCost(sub({ amount: 10 })), 10);
  assert.equal(yearlyCost(sub({ amount: 10 })), 120);
  assert.equal(monthlyCost(sub({ amount: 120, unit: 'year' })), 10);
  assert.equal(yearlyCost(sub({ amount: 4, unit: 'week' })), 208);
  assert.equal(yearlyCost(sub({ amount: 540, every: 6 })), 1080);
  assert.equal(yearlyCost(sub({ amount: 1, every: 5, unit: 'day' })), 73);
});

test('totals: paying vs trials vs paused vs cancelled, and by category', () => {
  const subs = [
    sub({ name: 'A', amount: 15, category: 'streaming' }),
    sub({ name: 'B', amount: 120, unit: 'year', category: 'software' }),
    sub({ name: 'C', amount: 5, category: 'streaming' }),
    sub({ name: 'T', amount: 30, status: 'trial', trialEnd: '2026-12-20', anchor: '2026-12-20', category: 'food' }),
    sub({ name: 'E', amount: 8, status: 'trial', trialEnd: '2026-12-01', anchor: '2026-12-01', category: 'fitness' }), // ended: charging
    sub({ name: 'P', amount: 45, status: 'paused' }),
    sub({ name: 'X', amount: 12, status: 'cancelled', cancelledOn: '2026-10-01' }),
  ];
  const t = totals(subs, today);
  assert.equal(t.monthly, 15 + 10 + 5 + 8);
  assert.equal(t.yearly, (15 + 10 + 5 + 8) * 12);
  assert.equal(t.paying, 4);
  assert.equal(t.trials, 1);
  assert.equal(t.trialMonthly, 30);
  assert.equal(t.paused, 1);
  assert.equal(t.cancelled, 1);
  assert.equal(t.savedYearly, 144);
  assert.deepEqual(t.byCategory.map(c => [c.key, c.monthly, c.count]), [['streaming', 20, 2], ['software', 10, 1], ['fitness', 8, 1]]);
});

test('upcoming payments: dated, sorted, trials marked and kept out of the total', () => {
  const subs = [
    sub({ name: 'Weekly', amount: 4, unit: 'week', anchor: '2026-12-01' }),
    sub({ name: 'Monthly', amount: 20, anchor: '2026-11-20' }),
    sub({ name: 'Yearly', amount: 100, unit: 'year', anchor: '2027-06-01' }),
    sub({ name: 'Trial', amount: 30, status: 'trial', trialEnd: '2026-12-16', anchor: '2026-12-16' }),
    sub({ name: 'Paused', status: 'paused', anchor: '2026-12-15' }),
  ];
  const items = upcoming(subs, today, 14);
  assert.deepEqual(items.map(i => `${i.date} ${i.sub.name}`), [
    '2026-12-15 Weekly', '2026-12-16 Trial', '2026-12-20 Monthly', '2026-12-22 Weekly',
  ]); // the next weekly charge, Dec 29, is past the 14-day window
  assert.equal(items[1].kind, 'trial');
  assert.equal(items[0].days, 1);
  const due = dueSummary(items);
  assert.equal(due.amount, 4 + 20 + 4);
  assert.equal(due.count, 3);
  assert.equal(due.trialAmount, 30);
});

test('cancelled plans keep their past charges, up to the day before cancelling', () => {
  const s = sub({ anchor: '2026-07-05', status: 'cancelled', cancelledOn: '2026-10-05' });
  assert.deepEqual(chargesBetween(s, '2026-07-01', '2026-12-31'), ['2026-07-05', '2026-08-05', '2026-09-05']);
  assert.deepEqual(chargesBetween(sub({ status: 'paused' }), '2026-01-01', '2026-12-31'), []);
});

test('cycle labels', () => {
  assert.equal(cycleLabel(1, 'month'), 'Monthly');
  assert.equal(cycleLabel(3, 'month'), 'Every 3 months');
  assert.equal(cycleLabel(10, 'day'), 'Every 10 days');
  assert.equal(cycleLabel(1, 'day'), 'Daily');
  assert.equal(cycleLabel(2, 'year'), 'Every 2 years');
  assert.equal(cycleShort(1, 'month'), '/mo');
  assert.equal(cycleShort(3, 'month'), '/3 mo');
  assert.equal(cycleShort(10, 'day'), '/10 days');
  assert.equal(cycleKey(2, 'week'), 'biweekly');
  assert.equal(cycleKey(4, 'week'), 'custom');
});
