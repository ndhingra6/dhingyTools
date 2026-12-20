import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import {
  FORMAT, appOf, isSecret, toolKeys, describe, describeStorage, makeBackup, readBackup, restore, backupFileName, formatSize,
} from '../js/backup.js';

const sample = () => fakeStorage({
  'vehicle-log:v1': JSON.stringify({ vehicles: [{ id: 'a' }, { id: 'b' }], entries: [{ id: 1 }] }),
  'vehicle-log:palette': 'plum',
  'gift-planner:v1': JSON.stringify({ people: [{}], gifts: [{}, {}, {}] }),
  'gift-planner:anthropic-key': 'sk-ant-secret',
  'gift-planner:last-backup': '2026-12-01',
  'home-maint:v1': JSON.stringify({ tasks: [{}], appliances: [] }),
  'home-maint:sync': JSON.stringify({ token: 'ghp_secret', gistId: 'x' }),
  'budget-tracker:v1': JSON.stringify({ categories: [{}, {}], txns: [] }),
  'dt-palette': 'ocean',
  'friend-atlas:friends:v1': JSON.stringify([{ name: 'A' }]),
  'bill-splitter:v1': JSON.stringify({ people: [{}, {}], entries: [{}] }),
  'some-other-site-key': 'x',
});

test('keys belong to the right tool; secrets are recognised', () => {
  assert.equal(appOf('vehicle-log:v1').id, 'vehicle-log');
  assert.equal(appOf('budget-tracker:v1').id, 'budget-sleuth');
  assert.equal(appOf('dt-layout').id, 'home');
  assert.equal(appOf('unrelated'), null);
  assert.ok(isSecret('gift-planner:anthropic-key'));
  assert.ok(isSecret('home-maint:sync'));
  assert.ok(isSecret('dt-finnhub-key'));
  assert.ok(isSecret('subscription-tracker:last-backup'));
  assert.ok(!isSecret('vehicle-log:v1'));
});

test('a backup holds every tool key but never secrets or other sites’ keys', () => {
  const b = makeBackup(sample(), new Date('2026-12-15T10:00:00Z'));
  assert.equal(b.format, FORMAT);
  assert.equal(b.created, '2026-12-15T10:00:00.000Z');
  const keys = Object.keys(b.data);
  assert.ok(keys.includes('vehicle-log:v1'));
  assert.ok(keys.includes('vehicle-log:palette'));
  assert.ok(keys.includes('dt-palette'));
  assert.ok(!keys.includes('gift-planner:anthropic-key'));
  assert.ok(!keys.includes('home-maint:sync'));
  assert.ok(!keys.includes('gift-planner:last-backup'));
  assert.ok(!keys.includes('some-other-site-key'));
  assert.ok(!JSON.stringify(b).includes('secret'));
});

test('describe summarises each tool with data', () => {
  const rows = describeStorage(sample());
  const by = Object.fromEntries(rows.map(r => [r.app.id, r.summary]));
  assert.equal(by['vehicle-log'], '2 vehicles, 1 log entry');
  assert.equal(by['gift-planner'], '1 person, 3 gifts');
  assert.equal(by['home-maint'], '1 task, 0 appliances');
  assert.equal(by['budget-sleuth'], '2 budgets, 0 transactions');
  assert.equal(by['friend-atlas'], '1 friend');
  assert.equal(by['bill-splitter'], '2 people, 1 entry');
  assert.equal(by.home, 'Colours, tile sizes and slideshow settings');
  assert.ok(!('meal-planner' in by));
  // Only settings, or unreadable data, still shows up.
  const r2 = describe({ 'meal-planner:palette': 'teal', '3dp-cost:v1': '{broken' });
  assert.equal(r2.find(r => r.app.id === 'meal-planner').summary, 'Settings only');
  assert.equal(r2.find(r => r.app.id === '3dp-cost').summary, '');
});

test('readBackup round-trips and rejects other files', () => {
  const text = JSON.stringify(makeBackup(sample()));
  const { data } = readBackup(text);
  assert.equal(data['vehicle-log:palette'], 'plum');
  assert.throws(() => readBackup('not json'), /couldn’t be read/);
  assert.throws(() => readBackup(JSON.stringify({ version: 1, vehicles: [] })), /isn’t a dhingyTools backup/);
  assert.throws(() => readBackup(JSON.stringify({ format: FORMAT, version: 99, data: { 'vehicle-log:v1': '{}' } })), /newer version/);
  assert.throws(() => readBackup(JSON.stringify({ format: FORMAT, version: 1, data: { other: 'x' } })), /empty/);
  // Secrets slipped into a file are dropped.
  const sneaky = readBackup(JSON.stringify({ format: FORMAT, version: 1, data: { 'vehicle-log:v1': '{}', 'home-maint:sync': '{"token":"t"}', 'mkt-pricer:v1': 5 } }));
  assert.deepEqual(Object.keys(sneaky.data), ['vehicle-log:v1']);
});

test('restore replaces only the chosen tools and keeps secrets', () => {
  const backup = readBackup(JSON.stringify(makeBackup(sample()))).data;
  const here = fakeStorage({
    'vehicle-log:v1': '{"vehicles":[]}',
    'vehicle-log:mode': 'dark',
    'gift-planner:v1': '{"people":[]}',
    'gift-planner:anthropic-key': 'mine',
    'home-maint:sync': '{"token":"mine"}',
    'home-maint:v1': '{"tasks":[]}',
  });
  const n = restore(here, backup, ['vehicle-log', 'gift-planner']);
  const after = here.dump();
  assert.equal(n, 3);
  assert.equal(after['vehicle-log:v1'], backup['vehicle-log:v1']);
  assert.equal(after['vehicle-log:palette'], 'plum');
  assert.ok(!('vehicle-log:mode' in after), 'old keys of a restored tool are cleared');
  assert.equal(after['gift-planner:v1'], backup['gift-planner:v1']);
  assert.equal(after['gift-planner:anthropic-key'], 'mine');
  assert.equal(after['home-maint:sync'], '{"token":"mine"}');
  assert.equal(after['home-maint:v1'], '{"tasks":[]}', 'tools not chosen are left alone');
  assert.ok(!('dt-palette' in after));
});

test('file name and sizes', () => {
  assert.match(backupFileName(new Date(2026, 11, 15, 12)), /^dhingytools-backup-2026-12-15\.json$/);
  assert.equal(formatSize(512), '512 bytes');
  assert.equal(formatSize(34_200), '34 KB');
  assert.equal(formatSize(1_250_000), '1.3 MB');
});

test('toolKeys is sorted and leaves out secrets', () => {
  const keys = toolKeys(sample());
  assert.deepEqual(keys, [...keys].sort());
  assert.ok(!keys.some(isSecret));
});

test('Trip Planner trips are part of the backup', () => {
  const rows = describeStorage(fakeStorage({ 'trip-planner:v1': JSON.stringify({ trips: [{}, {}] }), 'trip-planner:mode': 'dark' }));
  assert.equal(rows[0].app.id, 'trip-planner');
  assert.equal(rows[0].summary, '2 trips');
  assert.deepEqual(rows[0].keys.sort(), ['trip-planner:mode', 'trip-planner:v1']);
});

test('Quant Lab inputs, legs and price file are part of the backup', () => {
  assert.equal(appOf('quant-lab:v1').id, 'quant-lab');
  assert.equal(appOf('quant-lab:palette').id, 'quant-lab');
  const data = {
    'quant-lab:v1': JSON.stringify({ builder: { legs: [{}, {}, {}, {}] }, backtest: { csv: { dates: [], close: [] } } }),
    'quant-lab:mode': 'dark',
  };
  const [d] = describe(data);
  assert.equal(d.app.id, 'quant-lab');
  assert.equal(d.keys.length, 2);
  assert.equal(d.summary, '4 strategy legs, a price file');
  assert.equal(describe({ 'quant-lab:v1': '{}' })[0].summary, '0 strategy legs');
});
