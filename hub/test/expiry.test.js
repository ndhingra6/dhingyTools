// The Document & ID Expiry Tracker in Coming up, the combined calendar and the backup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { comingUp, badges } from '../js/upnext.js';
import { calendarSources, combinedICS } from '../js/calendar.js';
import { appOf } from '../js/backup.js';

const T = '2026-12-15';
const storage = () => fakeStorage({
  'expiry-tracker:v1': JSON.stringify({ items: [
    { id: 'a', kind: 'license', label: 'Driver’s license', person: 'Nikhil', expires: '2026-12-10' },
    { id: 'b', kind: 'costco', expires: '2026-12-18' },
    { id: 'c', kind: 'passport', expires: '2029-06-01' },
  ] }),
});

test('expiry dates show in Coming up and badge the tile', () => {
  const items = comingUp(storage(), T).filter(x => x.source.id === 'expiry-tracker');
  assert.deepEqual(items.map(x => [x.level, x.title]), [['late', 'Driver’s license (Nikhil) expired'], ['soon', 'Costco membership expires']]);
  assert.equal(items[0].source.url, 'expiry-tracker/public/');
  assert.deepEqual(badges(items)['Document & ID Expiry Tracker'], { late: 1, today: 0 });
});

test('expiry dates go in the combined calendar', () => {
  const sources = calendarSources(storage(), new Date(2026, 11, 15, 12));
  const src = sources.find(s => s.source.id === 'expiry-tracker');
  assert.ok(src.events.length >= 3);
  const ics = combinedICS(sources, ['expiry-tracker']);
  assert.match(ics, /Costco membership expires/);
  assert.match(ics, /UID:expires-c@expiry-tracker\.dhingytools/);
});

test('its data is in the one-file backup', () => {
  assert.equal(appOf('expiry-tracker:v1')?.id, 'expiry-tracker');
  assert.equal(appOf('expiry-tracker:palette')?.id, 'expiry-tracker');
});
