import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, addDays, nextDate, firstDue, toChoreDay, weekday, occurrences, describeEvery, describeDue, isISO, daysBetween } from '../public/js/schedule.js';

test('addMonths keeps the day where it can', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-12-15', 3), '2027-03-15');
  assert.equal(addMonths('2027-03-15', -3), '2026-12-15');
});

test('dates cross daylight saving and years cleanly', () => {
  assert.equal(addDays('2027-03-13', 1), '2027-03-14');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-12-15', '2027-01-15'), 31);
  assert.ok(isISO('2027-02-28'));
  assert.ok(!isISO('2027-02-30'));
});

test('nextDate repeats by weeks, months and years', () => {
  assert.equal(nextDate('2027-01-02', { every: 2, unit: 'week' }), '2027-01-16');
  assert.equal(nextDate('2027-01-02', { every: 3, unit: 'month' }), '2027-04-02');
  assert.equal(nextDate('2027-01-02', { every: 2, unit: 'year' }), '2029-01-02');
});

test('nextDate skips months outside the season', () => {
  const pool = { every: 1, unit: 'week', season: [5, 6, 7, 8, 9] };
  assert.equal(nextDate('2027-09-25', pool).slice(0, 7), '2028-05');
  const ac = { every: 1, unit: 'month', season: [5, 6, 7, 8, 9] };
  assert.equal(nextDate('2027-09-10', ac), '2028-05-10');
});

test('toChoreDay moves forward to the chosen weekday', () => {
  const sat = toChoreDay('2026-12-15', 6);
  assert.equal(sat, '2026-12-19');
  assert.equal(weekday(sat), 6);
  assert.equal(toChoreDay('2026-12-19', 6), '2026-12-19');
  assert.equal(toChoreDay('2026-12-15', null), '2026-12-15');
});

test('firstDue puts seasonal tasks in their best month', () => {
  assert.equal(firstDue({ every: 1, unit: 'year', month: 5 }, '2026-12-15', { choreDay: 6 }), '2027-05-01');
  assert.equal(firstDue({ every: 1, unit: 'year', month: 12 }, '2026-12-15', { choreDay: 6 }), '2026-12-19');
  // The chore day has passed this month: next year.
  assert.equal(firstDue({ every: 1, unit: 'year', month: 12 }, '2026-12-28', { choreDay: 6 }), '2027-12-04');
  assert.equal(firstDue({ every: 1, unit: 'week', season: [5, 6] }, '2026-12-15', { choreDay: 0 }), '2027-05-02');
});

test('firstDue spreads other tasks over the coming weeks', () => {
  const t = { every: 3, unit: 'month' };
  const dates = [0, 1, 2, 3].map(index => firstDue(t, '2026-12-15', { choreDay: 6, index }));
  assert.deepEqual(dates, ['2026-12-19', '2026-12-26', '2027-01-02', '2027-01-09']);
  assert.equal(firstDue({ every: 1, unit: 'week' }, '2026-12-15', { choreDay: 6, index: 5 }), '2026-12-19');
});

test('occurrences lists every date up to the end', () => {
  assert.deepEqual(occurrences({ nextDue: '2027-01-02', every: 1, unit: 'month' }, '2027-04-30'), ['2027-01-02', '2027-02-02', '2027-03-02', '2027-04-02']);
});

test('words', () => {
  assert.equal(describeEvery({ every: 1, unit: 'month' }), 'Every month');
  assert.equal(describeEvery({ every: 6, unit: 'month' }), 'Every 6 months');
  assert.equal(describeEvery({ every: 1, unit: 'week', season: [5, 6, 7, 8, 9] }), 'Every week, May to September');
  assert.equal(describeEvery({ every: 1, unit: 'month', season: [1, 7] }), 'Every month, Jan, Jul');
  assert.equal(describeDue('2026-12-15', '2026-12-15'), 'today');
  assert.equal(describeDue('2026-12-20', '2026-12-15'), 'in 5 days');
  assert.equal(describeDue('2026-11-10', '2026-12-15'), '5 weeks late');
  assert.equal(describeDue('2027-06-15', '2026-12-15'), 'in 6 months');
});
