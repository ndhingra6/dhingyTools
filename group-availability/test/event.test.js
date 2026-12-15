import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEvent, validatePerson, slotsPerDay, slotCount, slotInfo, tally, bestTimes, rsvpSummary,
  fmtTime, fmtWhen, zonedToUtc, eventIcs, googleCalendarLink, addDays, weekday,
} from '../public/js/lib/event.js';

const base = { title: 'Game night', kind: 'times', dates: ['2026-12-19', '2026-12-20'], start: 18 * 60, end: 21 * 60, step: 30, tz: 'America/Indiana/Indianapolis' };
const event = validateEvent(base).value;

test('validateEvent cleans and checks an event', () => {
  const { value, errors } = validateEvent({ ...base, dates: ['2026-12-20', '2026-12-19', '2026-12-20', '2026-02-30', 'soon'], title: '  Game night  ' });
  assert.deepEqual(errors, {});
  assert.equal(value.title, 'Game night');
  assert.deepEqual(value.dates, ['2026-12-19', '2026-12-20']);
  assert.equal(value.tz, 'America/Indiana/Indianapolis');

  assert.ok(validateEvent({ ...base, title: '' }).errors.title);
  assert.ok(validateEvent({ ...base, dates: [] }).errors.dates);
  assert.ok(validateEvent({ ...base, start: 600, end: 600 }).errors.time);
  assert.ok(validateEvent({ ...base, start: 615, step: 30 }).errors.time);
  assert.equal(validateEvent({ ...base, tz: 'Mars/Olympus' }).value.tz, 'UTC');
  assert.equal(validateEvent({ ...base, kind: 'days' }).value.start, null);
});

test('the chosen time must be on one of the offered days', () => {
  assert.deepEqual(validateEvent({ ...base, final: { date: '2026-12-20', start: 1140, end: 1260 } }).value.final, { date: '2026-12-20', start: 1140, end: 1260 });
  assert.ok(validateEvent({ ...base, final: { date: '2026-12-25', start: 1140, end: 1260 } }).errors.final);
  assert.ok(validateEvent({ ...base, final: { date: '2026-12-20', start: 1260, end: 1140 } }).errors.final);
});

test('slots are numbered day by day', () => {
  assert.equal(slotsPerDay(event), 6);
  assert.equal(slotCount(event), 12);
  assert.deepEqual(slotInfo(event, 7), { day: 1, date: '2026-12-20', start: 1110, end: 1140 });
  const days = validateEvent({ ...base, kind: 'days' }).value;
  assert.equal(slotCount(days), 2);
  assert.deepEqual(slotInfo(days, 1), { day: 1, date: '2026-12-20', start: null, end: null });
});

test('validatePerson keeps only real slots and a valid RSVP', () => {
  const { value, errors } = validatePerson({ name: ' Sam ', avail: [3, 1, 1, 99, -1, 2.5, 'x'], rsvp: { status: 'yes', guests: 50 } }, event);
  assert.deepEqual(errors, {});
  assert.equal(value.name, 'Sam');
  assert.deepEqual(value.avail, [1, 3]);
  assert.deepEqual(value.rsvp, { status: 'yes', guests: 20 });
  assert.equal(validatePerson({ name: 'A', rsvp: { status: 'no', guests: 3 } }, event).value.rsvp.guests, 0);
  assert.equal(validatePerson({ name: 'A', rsvp: { status: 'perhaps' } }, event).value.rsvp, null);
  assert.ok(validatePerson({ name: '  ' }, event).errors.name);
});

test('bestTimes finds the stretches when the most people are free', () => {
  const people = [
    { name: 'Ann', avail: [0, 1, 2, 3, 6, 7] },
    { name: 'Bo', avail: [1, 2, 3, 4] },
    { name: 'Cy', avail: [2, 3, 8] },
    { name: 'Di', avail: [] },
  ];
  assert.deepEqual(tally(event, people), [1, 2, 3, 3, 1, 0, 1, 1, 1, 0, 0, 0]);
  const best = bestTimes(event, people, 3);
  assert.deepEqual(best[0], { date: '2026-12-19', start: 19 * 60, end: 20 * 60, count: 3, total: 3, free: ['Ann', 'Bo', 'Cy'], missing: [] });
  assert.equal(best[1].count, 2);
  assert.equal(best[1].start, 18 * 60 + 30);
  assert.deepEqual(best[1].missing, ['Cy']);
  assert.deepEqual(bestTimes(event, [{ name: 'X', avail: [] }]), []);
});

test('rsvpSummary counts going people and their guests', () => {
  const s = rsvpSummary([
    { name: 'A', rsvp: { status: 'yes', guests: 2 } },
    { name: 'B', rsvp: { status: 'yes', guests: 0 } },
    { name: 'C', rsvp: { status: 'maybe', guests: 1 } },
    { name: 'D', rsvp: { status: 'no', guests: 0 } },
    { name: 'E', rsvp: null },
  ]);
  assert.equal(s.headcount, 4);
  assert.equal(s.yes.length, 2);
  assert.equal(s.maybe.length, 1);
  assert.equal(s.maybeCount, 2);
  assert.equal(s.no.length, 1);
});

test('times and dates format the way people write them', () => {
  assert.equal(fmtTime(0), 'Midnight');
  assert.equal(fmtTime(720), 'Noon');
  assert.equal(fmtTime(19 * 60 + 30), '7:30 PM');
  assert.equal(fmtTime(9 * 60), '9 AM');
  assert.equal(fmtWhen({ date: '2026-12-19', start: 1140, end: 1260 }, { thisYear: 2026 }), 'Sat, Dec 19, 7 PM – 9 PM');
  assert.equal(fmtWhen({ date: '2026-12-19', start: null, end: null }, { thisYear: 2026 }), 'Sat, Dec 19 (all day)');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekday('2026-12-19'), 6);
});

test('zonedToUtc handles time zones and daylight saving', () => {
  assert.equal(new Date(zonedToUtc('2026-12-19', 19 * 60, 'America/Indiana/Indianapolis')).toISOString(), '2026-12-20T00:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-07-04', 19 * 60, 'America/Indiana/Indianapolis')).toISOString(), '2026-07-04T23:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-07-04', 19 * 60, 'America/Phoenix')).toISOString(), '2026-07-05T02:00:00.000Z');
  assert.equal(new Date(zonedToUtc('2026-03-08', 3 * 60, 'America/New_York')).toISOString(), '2026-03-08T07:00:00.000Z');
});

test('calendar file and Google link for the chosen time', () => {
  const e = { ...validateEvent({ ...base, place: 'My place, upstairs', final: { date: '2026-12-19', start: 1140, end: 1260 } }).value, id: 'abc123' };
  const ics = eventIcs(e, { url: 'https://example.com/#/e/abc123', now: Date.UTC(2026, 11, 1) });
  assert.match(ics, /DTSTART:20261220T000000Z/);
  assert.match(ics, /DTEND:20261220T020000Z/);
  assert.match(ics, /LOCATION:My place\\, upstairs/);
  assert.match(ics, /UID:abc123@group-availability\.dhingytools/);
  assert.ok(ics.split('\r\n').every((line) => line.length <= 75));
  const allDay = eventIcs({ ...validateEvent({ ...base, kind: 'days', final: { date: '2026-12-20' } }).value, id: 'x' });
  assert.match(allDay, /DTSTART;VALUE=DATE:20261220/);
  assert.match(allDay, /DTEND;VALUE=DATE:20261221/);
  assert.match(googleCalendarLink(e), /dates=20261220T000000Z%2F20261220T020000Z/);
  assert.equal(eventIcs({ ...event, id: 'x' }), '');
});
