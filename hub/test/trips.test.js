// Trip Planner trips in Coming up, with the passport and ID check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { comingUp } from '../js/upnext.js';
import { isDomestic, belongsTo } from '../js/trips.js';

const T = '2026-12-15';
const trips = [
  { id: 'lis', name: 'Lisbon', start: '2027-03-01', end: '2027-03-08', destination: { label: 'Lisbon, Portugal' }, travellers: [{ name: 'Me' }, { name: 'Tazire' }] },
  { id: 'aus', name: 'Austin', start: '2026-12-19', end: '2026-12-21', destination: { label: 'Austin, TX' }, travellers: [{ name: 'Nikhil Dhingra' }] },
  { id: 'now', name: 'Chicago', start: '2026-12-14', end: '2026-12-16', travellers: [{ name: 'Me' }] },
  { id: 'old', name: 'Past', start: '2026-11-01', end: '2026-11-03', travellers: [{ name: 'Me' }] },
  { id: 'far', name: 'Tokyo', start: '2027-09-01', end: '2027-09-10', destination: { label: 'Tokyo, Japan' }, travellers: [{ name: 'Me' }] },
];
const docs = [
  { id: 'p1', kind: 'passport', expires: '2027-06-01' },                        // mine: under 6 months after Lisbon
  { id: 'p2', kind: 'passport', person: 'Tazire', expires: '2027-03-05' },      // runs out during Lisbon
  { id: 'l1', kind: 'license', person: 'Nikhil', expires: '2026-12-10' },       // already expired, before Austin
  { id: 'p3', kind: 'passport', person: 'Nikhil', expires: '2026-12-20' },      // Austin is domestic: no passport check
  { id: 'c1', kind: 'costco', expires: '2027-03-02' },                          // not an ID
  { id: 'p4', kind: 'passport', person: 'Sam', expires: '2027-03-02' },         // not on any trip
  { id: 'p5', kind: 'passport', expires: '2027-01-01', archived: true },
];
const storage = () => fakeStorage({
  'trip-planner:v1': JSON.stringify({ trips }),
  'expiry-tracker:v1': JSON.stringify({ items: docs }),
});
const tripRows = () => comingUp(storage(), T).filter(x => x.source.id === 'trip-planner');

test('trips starting this week and a trip under way show in Coming up', () => {
  const rows = tripRows();
  const on = rows.find(x => x.title === 'On Chicago');
  assert.equal(on.level, 'today');
  assert.equal(on.detail, 'Back Dec 16, 2026');
  const aus = rows.find(x => x.title === 'Austin starts');
  assert.deepEqual([aus.date, aus.level, aus.detail], ['2026-12-19', 'soon', 'Austin, TX · 2 nights']);
  assert.equal(aus.url, 'trip-planner/public/#/trip/aus');
  assert.ok(!rows.some(x => /Past|Lisbon starts|Tokyo/.test(x.title)));
});

test('IDs that expire before, during or too soon after a trip get a warning', () => {
  const warn = tripRows().filter(x => !/starts|^On /.test(x.title)).map(x => [x.level, x.title]);
  assert.deepEqual(warn, [
    ['late', 'Driver’s license (Nikhil) expired Dec 10, 2026, before Austin'],
    ['soon', 'Passport (Tazire) expires Mar 5, 2027, during Lisbon'],
    ['soon', 'Passport expires Jun 1, 2027, under 6 months after Lisbon'],
  ]);
});

test('no warnings without the Expiry Tracker, and a renewal in progress says so', () => {
  const plain = comingUp(fakeStorage({ 'trip-planner:v1': JSON.stringify({ trips }) }), T).filter(x => x.source.id === 'trip-planner');
  assert.equal(plain.length, 2);
  const s = fakeStorage({ 'trip-planner:v1': JSON.stringify({ trips }), 'expiry-tracker:v1': JSON.stringify({ items: [{ ...docs[1], renewing: true }] }) });
  const row = comingUp(s, T).find(x => /Tazire/.test(x.title));
  assert.equal(row.detail, 'Renewal sent, check it arrives in time');
});

test('domestic destinations and who a document belongs to', () => {
  assert.equal(isDomestic({ label: 'Austin, TX' }), true);
  assert.equal(isDomestic({ label: 'Denver, Colorado, United States' }), true);
  assert.equal(isDomestic({ label: 'Lisbon, Portugal' }), false);
  assert.equal(isDomestic(null), false);
  assert.equal(belongsTo({ person: '' }, [{ name: 'Me' }]), true);
  assert.equal(belongsTo({ person: '' }, [{ name: 'Tazire' }]), false);
  assert.equal(belongsTo({ person: 'Nikhil' }, [{ name: 'Nikhil Dhingra' }]), true);
});
