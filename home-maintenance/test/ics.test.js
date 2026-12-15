import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildICS, icsText, foldLine, rrule, alarmTrigger, calendarEvents } from '../public/js/ics.js';
import { normalizeState } from '../public/js/store.js';

const now = new Date(2026, 11, 15, 12);
const state = normalizeState({
  home: { type: 'house', features: [] },
  settings: { alarm: 'before', alarmHour: 9 },
  tasks: [
    { id: 'a', title: 'Replace the HVAC filter', every: 3, unit: 'month', nextDue: '2027-01-02', notes: 'Size 16x25x1, MERV 8; any brand', minutes: 10 },
    { id: 'b', title: 'Test pool water', every: 1, unit: 'week', season: [5, 6, 7, 8, 9], nextDue: '2027-05-01' },
    { id: 'c', title: 'Late one', every: 1, unit: 'year', nextDue: '2026-10-01', pro: true },
    { id: 'd', title: 'Paused', every: 1, unit: 'month', nextDue: '2027-01-01', paused: true },
    { id: 'e', title: 'Month end', every: 1, unit: 'month', nextDue: '2027-01-31' },
  ],
});

test('rrule', () => {
  assert.equal(rrule({ every: 1, unit: 'month' }), 'FREQ=MONTHLY');
  assert.equal(rrule({ every: 3, unit: 'month' }), 'FREQ=MONTHLY;INTERVAL=3');
  assert.equal(rrule({ every: 2, unit: 'year' }), 'FREQ=YEARLY;INTERVAL=2');
  assert.equal(rrule({ every: 1, unit: 'week', season: [5, 6] }), 'FREQ=WEEKLY;BYMONTH=5,6');
  assert.equal(rrule({ every: 1, unit: 'month' }, '2027-01-31'), 'FREQ=MONTHLY;BYMONTHDAY=28');
});

test('alarm triggers', () => {
  assert.equal(alarmTrigger('day', 9), 'PT9H');
  assert.equal(alarmTrigger('before', 9), '-PT15H');
  assert.equal(alarmTrigger('week', 18), '-P6DT6H');
  assert.equal(alarmTrigger('none', 9), null);
});

test('events skip paused tasks and start late ones today', () => {
  const ev = calendarEvents(state, now);
  assert.equal(ev.length, 4);
  assert.ok(!ev.some(e => e.uid === 'task-d'));
  assert.equal(ev.find(e => e.uid === 'task-c').date, '2026-12-15');
  assert.match(ev.find(e => e.uid === 'task-c').description, /pro/);
});

test('the file is valid iCalendar', () => {
  const ics = buildICS(state, now);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 4);
  assert.match(ics, /DTSTART;VALUE=DATE:20270102\r\nDTEND;VALUE=DATE:20270103\r\nRRULE:FREQ=MONTHLY;INTERVAL=3/);
  assert.match(ics, /UID:task-a@home-maintenance\.dhingytools/);
  assert.match(ics.replace(/\r\n /g, ''), /Size 16x25x1\\, MERV 8\\; any brand/);
  assert.match(ics, /TRIGGER:-PT15H/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(!/[^\r]\n/.test(ics));
});

test('text escaping and folding', () => {
  assert.equal(icsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const long = `SUMMARY:${'🏠'.repeat(40)}`;
  const folded = foldLine(long);
  assert.ok(folded.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
  assert.equal(folded.split('\r\n').map((l, i) => (i ? l.slice(1) : l)).join(''), long);
});
