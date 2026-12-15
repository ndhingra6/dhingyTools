import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeTask, STORAGE_KEY } from '../public/js/store.js';
import { TEMPLATES, FEATURES, defaultFeatures, templatesFor, featureOf } from '../public/js/catalog.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('the catalog is consistent', () => {
  const ids = new Set();
  for (const t of TEMPLATES) {
    assert.ok(!ids.has(t.id), `duplicate ${t.id}`);
    ids.add(t.id);
    assert.ok(featureOf(t.feature), `${t.id} has an unknown feature`);
    assert.ok(['week', 'month', 'year'].includes(t.unit));
    assert.ok(t.every >= 1 && t.minutes > 0 && t.tip);
    if (t.season) assert.notEqual(t.unit, 'year');
  }
  for (const f of FEATURES) assert.ok(TEMPLATES.some(t => t.feature === f.key), `${f.key} has no tasks`);
});

test('home types start with sensible features', () => {
  assert.ok(defaultFeatures('house').includes('gutters'));
  assert.ok(!defaultFeatures('condo').includes('gutters'));
  assert.ok(defaultFeatures('condo').includes('smoke-alarms'));
  const warm = templatesFor({ features: ['outdoor-taps'], coldWinters: false });
  assert.equal(warm.length, 0);
  assert.equal(templatesFor({ features: ['outdoor-taps'], coldWinters: true }).length, 2);
});

test('setting up a home builds the checklist, and changing it adds and removes', () => {
  const s = memory();
  const store = createStore(s);
  const r1 = store.setHome({ type: 'condo', features: ['smoke-alarms', 'dishwasher'] }, '2026-12-15');
  assert.equal(r1.added, 3);
  assert.ok(store.state.home.setUp);
  assert.ok(store.state.tasks.every(t => t.nextDue >= '2026-12-15'));
  const smoke = store.state.tasks.find(t => t.templateId === 'smoke-test');
  store.markDone(smoke.id, '2026-12-15');
  const r2 = store.setHome({ type: 'condo', features: ['dishwasher', 'washer'] }, '2026-12-15');
  // smoke-test has history so it stays; smoke-batteries goes; washer adds two.
  assert.equal(r2.added, 2);
  assert.equal(r2.removed, 1);
  assert.ok(store.state.tasks.some(t => t.templateId === 'smoke-test'));
  store.undoHome(r2.undo);
  assert.equal(store.state.tasks.length, 3);
  assert.ok(JSON.parse(s.m.get(STORAGE_KEY)).tasks.length === 3);
});

test('marking done records history and counts on from that day', () => {
  const store = createStore(memory());
  store.setSettings({ choreDay: null });
  const t = store.saveTask({ title: 'Filter', every: 3, unit: 'month', nextDue: '2026-12-01' });
  const before = store.markDone(t.id, '2026-12-15', 'MERV 8');
  assert.equal(store.task(t.id).nextDue, '2027-03-15');
  assert.deepEqual(store.task(t.id).history, [{ date: '2026-12-15', note: 'MERV 8', cost: null }]);
  store.restoreTaskState(before);
  assert.equal(store.task(t.id).nextDue, '2026-12-01');
  assert.equal(store.task(t.id).history.length, 0);
  store.setSettings({ choreDay: 6 });
  store.markDone(t.id, '2026-12-15');
  assert.equal(store.task(t.id).nextDue, '2027-03-20');
});

test('skip moves on without history', () => {
  const store = createStore(memory());
  const t = store.saveTask({ title: 'Gutters', every: 6, unit: 'month', nextDue: '2027-05-01' });
  store.skip(t.id);
  assert.equal(store.task(t.id).nextDue, '2027-11-06');
  assert.equal(store.task(t.id).history.length, 0);
});

test('tasks are cleaned', () => {
  const t = normalizeTask({ title: '  x ', every: 0, unit: 'fortnight', season: [5, 13, 'a', 5], nextDue: 'soon', history: [{ date: 'bad' }, { date: '2026-01-01' }] }, '2026-12-15');
  assert.equal(t.title, 'x');
  assert.equal(t.every, 1);
  assert.equal(t.unit, 'month');
  assert.deepEqual(t.season, [5]);
  assert.equal(t.nextDue, '2026-12-15');
  assert.equal(t.history.length, 1);
  assert.equal(t.group, 'custom');
  assert.deepEqual(normalizeTask({ unit: 'year', season: [5] }).season, []);
});

test('backup round trip', () => {
  const a = createStore(memory());
  a.setHome({ type: 'house', features: defaultFeatures('house') }, '2026-12-15');
  const b = createStore(memory());
  const n = b.importJSON(a.exportJSON());
  assert.equal(n, a.state.tasks.length);
  assert.ok(n > 30);
  assert.throws(() => b.importJSON('{"x":1}'), /not a Home Maintenance/);
});
