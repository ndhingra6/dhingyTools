import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { calendarSources, combinedICS, eventBlocks } from '../js/calendar.js';

const now = new Date(2026, 11, 15, 12);
const json = o => JSON.stringify(o);

function storage() {
  return fakeStorage({
    'gift-planner:v1': json({ people: [{ id: 'mom', name: 'Mom', birthday: '03-04' }], occasions: [], gifts: [] }),
    'subscription-tracker:v1': json({ subs: [{ id: 's1', name: 'Streamflix', amount: 15.49, every: 1, unit: 'month', anchor: '2026-12-20', status: 'active' }] }),
    'home-maint:v1': json({ home: { setUp: true }, tasks: [{ id: 't1', title: 'Clean gutters', every: 6, unit: 'month', nextDue: '2026-12-20' }] }),
    'vehicle-log:v1': json({ vehicles: [{ id: 'c', name: 'Civic', reminders: [{ id: 'oil', name: 'Oil change', everyMonths: 6, lastDate: '2026-10-01' }] }], entries: [] }),
  });
}

test('every tool with data gives its events', () => {
  const sources = calendarSources(storage(), now);
  const by = Object.fromEntries(sources.map(s => [s.source.id, s.events.length]));
  assert.ok(by['gift-planner'] >= 1);
  assert.ok(by['subscription-tracker'] >= 1);
  assert.ok(by['home-maint'] >= 1);
  assert.ok(by['vehicle-log'] >= 1);
  assert.deepEqual(calendarSources(fakeStorage({}), now), []);
});

test('the combined file holds only the chosen tools, and is a valid calendar', () => {
  const sources = calendarSources(storage(), now);
  const ics = combinedICS(sources, ['home-maint', 'subscription-tracker']);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /Clean gutters/);
  assert.match(ics, /Streamflix/);
  assert.doesNotMatch(ics, /Oil change/);
  assert.doesNotMatch(ics, /Mom/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, (ics.match(/END:VEVENT/g) || []).length);
  assert.equal((ics.match(/BEGIN:VCALENDAR/g) || []).length, 1);
  // UIDs stay unique, so re-importing updates rather than duplicates.
  const uids = ics.match(/^UID:.*$/gm);
  assert.equal(new Set(uids).size, uids.length);
});

test('eventBlocks keeps folded lines and alarms inside each event', () => {
  const text = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:A very long\r\n  title\r\nBEGIN:VALARM\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  assert.deepEqual(eventBlocks(text), [['BEGIN:VEVENT', 'SUMMARY:A very long', '  title', 'BEGIN:VALARM', 'END:VALARM', 'END:VEVENT']]);
});
