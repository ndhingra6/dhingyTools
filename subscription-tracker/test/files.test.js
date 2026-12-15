import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldLine, rruleFor, trialReminderICS, renewalsICS, csvCell, toCSV } from '../public/js/files.js';
import { sampleState } from '../public/js/store.js';

const today = '2026-12-14';
const now = new Date('2026-12-14T12:00:00Z');
const unfold = text => text.replace(/\r\n /g, '');

test('lines fold at 75 bytes without splitting characters', () => {
  const long = `SUMMARY:${'é'.repeat(80)}`;
  const folded = foldLine(long);
  const enc = new TextEncoder();
  for (const l of folded.split('\r\n')) assert.ok(enc.encode(l).length <= 75);
  assert.equal(unfold(folded), long);
  assert.equal(foldLine('SHORT:1'), 'SHORT:1');
});

test('repeat rules follow the app for month ends and leap days', () => {
  assert.equal(rruleFor({ anchor: '2026-12-14', every: 1, unit: 'month' }), 'FREQ=MONTHLY');
  assert.equal(rruleFor({ anchor: '2026-01-31', every: 1, unit: 'month' }), 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
  assert.equal(rruleFor({ anchor: '2026-01-30', every: 3, unit: 'month' }), 'FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30;BYSETPOS=-1');
  assert.equal(rruleFor({ anchor: '2028-02-29', every: 1, unit: 'year' }), 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
  assert.equal(rruleFor({ anchor: '2026-12-14', every: 2, unit: 'week' }), 'FREQ=WEEKLY;INTERVAL=2');
});

test('a trial reminder lands the day before the trial ends, with alarms', () => {
  const s = { id: 'abc', name: 'PixelPro, Pro; plan', amount: 22.99, every: 1, unit: 'month', status: 'trial', trialEnd: '2026-12-20', anchor: '2026-12-20', url: 'https://example.com/billing', payment: '' };
  const ics = unfold(trialReminderICS(s, { currency: 'USD', today, now }));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261219\r\n/);
  assert.ok(ics.includes('SUMMARY:Cancel PixelPro\\, Pro\\; plan before the free trial ends\r\n'));
  assert.match(ics, /TRIGGER:-PT15H/);
  assert.match(ics, /URL:https:\/\/example.com\/billing/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  // ending tomorrow or today: the reminder is today
  const soon = unfold(trialReminderICS({ ...s, trialEnd: '2026-12-14' }, { currency: 'USD', today, now }));
  assert.match(soon, /DTSTART;VALUE=DATE:20261214/);
});

test('the renewals calendar has one repeating event per paying plan and a reminder per trial', () => {
  const st = sampleState(today);
  const ics = unfold(renewalsICS(st.subs, { currency: 'USD', today, now }));
  const events = ics.split('BEGIN:VEVENT').length - 1;
  const live = st.subs.filter(s => s.status !== 'paused' && s.status !== 'cancelled').length;
  const trials = st.subs.filter(s => s.status === 'trial' && s.trialEnd >= today).length;
  assert.equal(events, live + trials);
  assert.ok(!ics.includes('Gym membership'));
  assert.equal(ics.split('BEGIN:VEVENT').length, ics.split('END:VEVENT').length);
});

test('CSV cells are quoted and formulas defused', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('-12.50'), '-12.50');
  assert.equal(csvCell('@cmd'), "'@cmd");
  const st = sampleState(today);
  const csv = toCSV(st.subs, { currency: 'USD', today, methods: st.methods });
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 15);
  assert.match(lines[0], /^Name,Status,Category,Price,Your share/);
  const tunebox = lines.find(l => l.startsWith('Tunebox Family'));
  assert.match(tunebox, /,16\.99,4\.25,4,/);
  assert.match(tunebox, /Visa ending 4242/);
  assert.match(tunebox, /: 14\.99 to 16\.99/);
});
