import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ZONES, ZONE_OF_TZID, BOUNDARY_PAIRS, zoneById, utcOffsetMinutes, formatUtcOffset, describeDifference, gapLabel,
} from '../public/js/lib/timezones.js';

const winter = new Date(Date.UTC(2026, 0, 15, 18, 0));
const summer = new Date(Date.UTC(2026, 6, 15, 18, 0));

test('UTC offsets follow daylight saving rules', () => {
  assert.equal(utcOffsetMinutes('America/New_York', winter), -300);
  assert.equal(utcOffsetMinutes('America/New_York', summer), -240);
  assert.equal(utcOffsetMinutes('America/Phoenix', winter), -420);
  assert.equal(utcOffsetMinutes('America/Phoenix', summer), -420);
  assert.equal(utcOffsetMinutes('Pacific/Honolulu', summer), -600);
  assert.equal(utcOffsetMinutes('Asia/Kolkata', summer), 330);
});

test('formatting', () => {
  assert.equal(formatUtcOffset(-300), 'UTC−5');
  assert.equal(formatUtcOffset(330), 'UTC+5:30');
  assert.equal(describeDifference(0), 'same time');
  assert.equal(describeDifference(60), '1 hr ahead');
  assert.equal(describeDifference(-150), '2 hr 30 min behind');
});

test('Arizona matches Pacific in summer and Mountain in winter', () => {
  assert.equal(gapLabel('America/Phoenix', 'America/Los_Angeles', summer), 'same time');
  assert.equal(gapLabel('America/Phoenix', 'America/Denver', summer), '1 hr');
  assert.equal(gapLabel('America/Phoenix', 'America/Denver', winter), 'same time');
  assert.equal(gapLabel('America/New_York', 'America/Chicago', winter), '1 hr');
});

test('zone tables are consistent', () => {
  for (const id of Object.values(ZONE_OF_TZID)) assert.ok(zoneById(id), id);
  for (const [a, b] of BOUNDARY_PAIRS) assert.ok(zoneById(a) && zoneById(b));
  for (const z of ZONES) assert.equal(ZONE_OF_TZID[z.tz], z.id);
});
