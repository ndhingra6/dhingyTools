import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseISO, isMonthDay, daysUntil, relativeDays, nextBirthday, addYears, nthWeekday, toISO,
  nextOccasionDate, OCCASION_TYPES,
} from '../public/js/dates.js';

const at = (y, m, d) => new Date(y, m - 1, d, 15, 30); // mid-afternoon, to catch rounding

test('parseISO rejects impossible dates', () => {
  assert.equal(parseISO('2026-02-30'), null);
  assert.equal(parseISO('2026-13-01'), null);
  assert.equal(parseISO('nope'), null);
  assert.equal(toISO(parseISO('2028-02-29')), '2028-02-29');
});

test('isMonthDay allows Feb 29 but not Feb 30', () => {
  assert.ok(isMonthDay('02-29'));
  assert.ok(!isMonthDay('02-30'));
  assert.ok(!isMonthDay('2-3'));
});

test('daysUntil counts calendar days regardless of the time of day', () => {
  assert.equal(daysUntil('2026-12-25', at(2026, 12, 14)), 11);
  assert.equal(daysUntil('2026-12-14', at(2026, 12, 14)), 0);
  assert.equal(daysUntil('2026-12-13', at(2026, 12, 14)), -1);
  // Across a daylight-saving change in many zones
  assert.equal(daysUntil('2026-04-01', at(2026, 3, 1)), 31);
});

test('relativeDays reads naturally', () => {
  assert.equal(relativeDays(0), 'Today');
  assert.equal(relativeDays(1), 'Tomorrow');
  assert.equal(relativeDays(11), 'in 11 days');
  assert.equal(relativeDays(28), 'in 4 weeks');
  assert.equal(relativeDays(120), 'in 4 months');
  assert.equal(relativeDays(-3), '3 days ago');
});

test('nextBirthday rolls to next year once it has passed, and handles Feb 29', () => {
  assert.equal(nextBirthday('12-20', at(2026, 12, 14)), '2026-12-20');
  assert.equal(nextBirthday('12-14', at(2026, 12, 14)), '2026-12-14');
  assert.equal(nextBirthday('03-01', at(2026, 12, 14)), '2027-03-01');
  assert.equal(nextBirthday('02-29', at(2026, 12, 14)), '2027-02-28');
  assert.equal(nextBirthday('02-29', at(2027, 12, 14)), '2028-02-29');
});

test('addYears keeps the day, moving Feb 29 to Feb 28', () => {
  assert.equal(addYears('2026-12-25'), '2027-12-25');
  assert.equal(addYears('2028-02-29'), '2029-02-28');
});

test("Mother's Day and Father's Day fall on the right Sundays", () => {
  assert.equal(toISO(nthWeekday(2027, 5, 0, 2)), '2027-05-09');
  assert.equal(toISO(nthWeekday(2027, 6, 0, 3)), '2027-06-20');
  assert.equal(nextOccasionDate('mothers-day', at(2026, 12, 14)), '2027-05-09');
});

test('nextOccasionDate gives this year until the day has passed', () => {
  assert.equal(nextOccasionDate('christmas', at(2026, 12, 14)), '2026-12-25');
  assert.equal(nextOccasionDate('christmas', at(2026, 12, 25)), '2026-12-25');
  assert.equal(nextOccasionDate('christmas', at(2026, 12, 26)), '2027-12-25');
  assert.equal(nextOccasionDate('valentines', at(2026, 12, 14)), '2027-02-14');
  assert.equal(nextOccasionDate('diwali', at(2026, 12, 14)), null);
  assert.ok(OCCASION_TYPES.every(t => t.id && t.label && t.icon));
});
