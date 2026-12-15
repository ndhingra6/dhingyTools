import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildICS, calendarEvents, alarmTrigger } from '../public/js/ics.js';
import { normalizeState } from '../public/js/store.js';

const now = new Date(2026, 11, 15, 12);
const state = normalizeState({
  settings: { alarm: 'before', alarmHour: 9 },
  items: [
    { id: 'a', kind: 'passport', person: 'Nikhil', expires: '2028-03-01' }, // renew from 2027-06-05
    { id: 'b', kind: 'registration', label: 'CX-50 registration, Indiana', expires: '2027-01-10' }, // window already open
    { id: 'c', kind: 'costco', expires: '2026-12-01' }, // expired: left out
    { id: 'd', kind: 'sams', expires: '2027-05-01', archived: true },
    { id: 'e', kind: 'home-insurance', expires: '2027-04-01', renewing: true, link: 'https://example.com/renew' },
  ],
});

test('events: expiry days and renew-from days, skipping expired, archived and sent renewals', () => {
  const ev = calendarEvents(state, now);
  const uids = ev.map(e => e.uid);
  assert.deepEqual(uids.sort(), ['expires-a', 'expires-b', 'expires-e', 'renew-a', 'renew-b'].sort());
  assert.equal(ev.find(e => e.uid === 'renew-a').date, '2027-06-05');
  assert.equal(ev.find(e => e.uid === 'renew-b').date, '2026-12-15');
  assert.match(ev.find(e => e.uid === 'expires-e').description, /Renewal sent[\s\S]*example\.com/);
});

test('the file is valid iCalendar with names and dates only', () => {
  const ics = buildICS(state, now);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 5);
  assert.equal((ics.match(/TRIGGER:-PT15H/g) || []).length, 5);
  assert.match(ics, /UID:expires-a@expiry-tracker\.dhingytools/);
  assert.match(ics, /DTSTART;VALUE=DATE:20280301\r\nDTEND;VALUE=DATE:20280302/);
  assert.match(ics.replace(/\r\n /g, ''), /CX-50 registration\\, Indiana/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.equal(alarmTrigger('none'), null);
});
