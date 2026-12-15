import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonths, addDays, daysBetween, fuelStretches, averageEconomy, economy, economyLabel,
  distPerDay, currentOdometer, reminderStatus, lastDone, spending, costPerDist, byUrgency,
} from '../public/js/calc.js';

const US = { distanceUnit: 'mi', volumeUnit: 'gal', economy: 'dpv' };
const fill = (id, date, odometer, volume, extra = {}) => ({ id, kind: 'fuel', date, odometer, volume, cost: volume * 3.5, full: true, missed: false, ...extra });

test('dates: months clamp to the end of the month, days count across years', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2026-08-15', 6), '2027-02-15');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-15', '2027-01-15'), 31);
  assert.equal(daysBetween('2026-03-01', '2026-03-29'), 28); // across a daylight-saving change
});

test('economy labels follow the units', () => {
  assert.equal(economyLabel(US), 'mpg');
  assert.equal(economyLabel({ distanceUnit: 'km', volumeUnit: 'L', economy: 'per100' }), 'L/100 km');
  assert.equal(economyLabel({ distanceUnit: 'km', volumeUnit: 'L', economy: 'dpv' }), 'km/L');
  assert.equal(economyLabel(US, { fuel: 'electric' }), 'mi/kWh');
  assert.equal(economy(300, 10, US), 30);
  assert.equal(economy(500, 40, { economy: 'per100' }), 8);
  assert.equal(economy(0, 10, US), null);
});

test('fuel economy runs from full tank to full tank, counting top-ups in between', () => {
  const entries = [
    fill('a', '2026-01-01', 1000, 10),
    fill('b', '2026-01-08', 1150, 5, { full: false }),
    fill('c', '2026-01-15', 1300, 5),
    fill('d', '2026-01-22', 1600, 10),
  ];
  const s = fuelStretches(entries);
  assert.deepEqual(s.map(x => [x.entryId, x.dist, x.volume]), [['c', 300, 10], ['d', 300, 10]]);
  assert.equal(averageEconomy(s, US), 30);
});

test('a missed fill-up breaks the stretch it ends; partial fills before the first full one are ignored', () => {
  const entries = [
    fill('p', '2025-12-25', 900, 4, { full: false }),
    fill('a', '2026-01-01', 1000, 10),
    fill('b', '2026-01-15', 1500, 8, { missed: true }),
    fill('c', '2026-01-22', 1800, 10),
  ];
  const s = fuelStretches(entries);
  assert.deepEqual(s.map(x => [x.entryId, x.dist, x.volume]), [['c', 300, 10]]);
});

test('entries logged out of order are sorted by odometer', () => {
  const s = fuelStretches([fill('c', '2026-01-15', 1300, 10), fill('a', '2026-01-01', 1000, 12)]);
  assert.deepEqual(s.map(x => [x.entryId, x.dist]), [['c', 300]]);
});

test('driving rate and current odometer come from all readings, including the starting one', () => {
  const v = { startOdometer: 40000, startDate: '2026-06-01', reminders: [] };
  const entries = [{ kind: 'odometer', date: '2026-09-01', odometer: 43000 }, { kind: 'odometer', date: '2026-12-01', odometer: 46000 }];
  assert.equal(currentOdometer(v, entries), 46000);
  const rate = distPerDay(v, entries, '2026-12-15');
  assert.ok(Math.abs(rate - 6000 / 183) < 1e-9);
  assert.equal(distPerDay(v, [], '2026-12-15'), null);
  assert.equal(distPerDay({ startOdometer: 1, startDate: '2026-12-10', reminders: [] }, [{ kind: 'odometer', date: '2026-12-14', odometer: 100 }], '2026-12-15'), null);
});

const ctx = over => ({ today: '2026-12-15', odometer: 50000, rate: 30, soonDist: 500, soonDays: 30, ...over });
const oil = { id: 'oil', name: 'Oil change', everyDist: 5000, everyMonths: 6, lastDate: '', lastOdo: null };

test('a reminder with no history and no last-done date is unknown', () => {
  assert.equal(reminderStatus(oil, [], ctx()).state, 'unknown');
});

test('reminders count from the latest service that covered them', () => {
  const entries = [
    { id: 's1', kind: 'service', date: '2026-03-01', odometer: 41000, reminderIds: ['oil'] },
    { id: 's2', kind: 'service', date: '2026-09-01', odometer: 47000, reminderIds: ['oil', 'tires'] },
    { id: 's3', kind: 'service', date: '2026-11-01', odometer: 49000, reminderIds: ['tires'] },
  ];
  assert.equal(lastDone(oil, entries).id, 's2');
  const st = reminderStatus(oil, entries, ctx());
  assert.equal(st.dueOdo, 52000);
  assert.equal(st.distLeft, 2000);
  assert.equal(st.dueDate, '2027-03-01');
  assert.equal(st.daysLeft, 76);
  // 2,000 mi at 30 a day is 67 days, before the 76 days left on time.
  assert.equal(st.first, 'dist');
  assert.equal(st.estDate, '2027-02-20');
  assert.equal(st.dueOn, '2027-02-20');
  assert.equal(st.state, 'ok');
});

test('whichever comes first: time wins for a car that is hardly driven', () => {
  const entries = [{ id: 's', kind: 'service', date: '2026-07-01', odometer: 49000, reminderIds: ['oil'] }];
  const st = reminderStatus(oil, entries, ctx({ rate: 2 }));
  assert.equal(st.first, 'time');
  assert.equal(st.dueOn, '2027-01-01');
  assert.equal(st.state, 'soon'); // 17 days left
});

test('due soon by distance, overdue by either limit', () => {
  const base = { id: 's', kind: 'service', date: '2026-10-01', odometer: 45200, reminderIds: ['oil'] };
  assert.equal(reminderStatus(oil, [base], ctx({ rate: null })).state, 'soon'); // 200 mi left
  assert.equal(reminderStatus(oil, [{ ...base, odometer: 44000 }], ctx()).state, 'overdue');
  const late = reminderStatus(oil, [{ ...base, date: '2026-05-01', odometer: 49900 }], ctx());
  assert.equal(late.state, 'overdue');
  assert.equal(late.first, 'time');
});

test('a reminder can start from a last-done date and reading given by hand', () => {
  const st = reminderStatus({ ...oil, lastDate: '2026-10-15', lastOdo: 48000 }, [], ctx());
  assert.equal(st.base.entry, null);
  assert.equal(st.dueOdo, 53000);
  assert.equal(st.state, 'ok');
  // Time-only reminders (registration) need just a date.
  const reg = reminderStatus({ id: 'r', everyDist: 0, everyMonths: 12, lastDate: '2026-01-10', lastOdo: null }, [], ctx());
  assert.equal(reg.dueDate, '2027-01-10');
  assert.equal(reg.first, 'time');
  assert.equal(reg.state, 'soon');
});

test('a service with no odometer still resets the months limit', () => {
  const st = reminderStatus(oil, [{ id: 's', kind: 'service', date: '2026-12-01', odometer: null, reminderIds: ['oil'] }], ctx());
  assert.equal(st.dueOdo, null);
  assert.equal(st.dueDate, '2027-06-01');
  assert.equal(st.state, 'ok');
});

test('urgency order: overdue, then soon, then unknown, then by date', () => {
  const mk = (state, dueOn) => ({ status: { state, dueOn, distLeft: null } });
  const list = [mk('ok', '2027-01-01'), mk('unknown', null), mk('soon', '2026-12-30'), mk('overdue', '2026-12-01'), mk('soon', '2026-12-20')];
  assert.deepEqual(list.sort(byUrgency).map(x => `${x.status.state}:${x.status.dueOn}`),
    ['overdue:2026-12-01', 'soon:2026-12-20', 'soon:2026-12-30', 'unknown:null', 'ok:2027-01-01']);
});

test('spending and cost per mile', () => {
  const entries = [
    fill('a', '2025-12-20', 1000, 10),
    fill('b', '2026-01-10', 1300, 10),
    { id: 's', kind: 'service', date: '2026-02-01', odometer: 1400, cost: 65 },
  ];
  assert.deepEqual(spending(entries, '2026-01-01'), { fuel: 35, service: 65, total: 100 });
  // The first fill-up fuels the driving after it, so it isn't counted: (35 + 65) / 400.
  assert.equal(costPerDist({}, entries), 0.25);
  assert.equal(costPerDist({}, [entries[0]]), null);
});
