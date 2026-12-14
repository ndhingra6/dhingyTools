import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeSub, normalizeState, sampleState, cleanUrl, STORAGE_KEY } from '../public/js/store.js';
import { phase, totals, trialAlerts, endedTrials } from '../public/js/billing.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}
const today = '2026-12-14';

test('saving persists to storage and cleans the input', () => {
  const mem = memory();
  const s = createStore(mem);
  const a = s.saveSub({ name: '  Streamly ', amount: '$15.99', every: '1', unit: 'month', anchor: '2026-12-20', url: 'example.com/account', category: 'streaming' }, today);
  assert.equal(a.name, 'Streamly');
  assert.equal(a.amount, 15.99);
  assert.equal(a.url, 'https://example.com/account');
  assert.match(a.color, /^#[0-9a-f]{6}$/);
  const again = createStore(mem);
  assert.equal(again.state.subs.length, 1);
  assert.equal(again.sub(a.id).anchor, '2026-12-20');
  assert.ok(mem.map.has(STORAGE_KEY));
});

test('normalizing: bad values fall back, a trial needs an end date and starts billing then', () => {
  const n = normalizeSub({ name: '', amount: -3, every: 0, unit: 'fortnight', anchor: 'soon', category: 'nope', color: 'red' }, today);
  assert.equal(n.name, 'Subscription');
  assert.equal(n.amount, 0);
  assert.equal(n.every, 1);
  assert.equal(n.unit, 'month');
  assert.equal(n.anchor, today);
  assert.equal(n.category, 'other');
  assert.equal(normalizeSub({ status: 'trial' }, today).status, 'active');
  const t = normalizeSub({ status: 'trial', trialEnd: '2026-12-20', anchor: '2026-01-01' }, today);
  assert.equal(t.anchor, '2026-12-20');
  assert.equal(normalizeSub({ status: 'cancelled' }, today).cancelledOn, today);
  assert.equal(normalizeSub({ status: 'active', cancelledOn: '2026-01-01' }, today).cancelledOn, '');
});

test('links: only http and https are kept', () => {
  assert.equal(cleanUrl('javascript:alert(1)'), '');
  assert.equal(cleanUrl('data:text/html,hi'), '');
  assert.equal(cleanUrl('http://example.com'), 'http://example.com/');
  assert.equal(cleanUrl(''), '');
});

test('keeping or cancelling a trial', () => {
  const s = createStore(memory());
  const t = s.saveSub({ name: 'T', amount: 20, status: 'trial', trialEnd: '2026-12-16' }, today);
  assert.equal(phase(t, today), 'trial');
  const kept = s.keepTrial(t.id, '2026-12-17');
  assert.equal(kept.status, 'active');
  assert.equal(kept.anchor, '2026-12-16');
  assert.equal(kept.trialEnd, '2026-12-16');
  const u = s.saveSub({ name: 'U', amount: 9, status: 'trial', trialEnd: '2026-12-18' }, today);
  const c = s.cancel(u.id, today);
  assert.equal(c.status, 'cancelled');
  assert.equal(c.cancelledOn, today);
  assert.equal(s.setStatus(c.id, 'active', today).cancelledOn, '');
});

test('remove and undo put it back where it was', () => {
  const s = createStore(memory());
  const ids = ['A', 'B', 'C'].map(name => s.saveSub({ name }, today).id);
  const undo = s.removeSub(ids[1]);
  assert.deepEqual(s.state.subs.map(x => x.name), ['A', 'C']);
  s.restoreSub(undo);
  assert.deepEqual(s.state.subs.map(x => x.name), ['A', 'B', 'C']);
});

test('settings are checked against the allowed values', () => {
  const s = createStore(memory());
  s.setSettings({ currency: 'EUR', alertDays: 3, upcomingDays: 999, weekStart: 1 });
  assert.deepEqual(s.state.settings, { currency: 'EUR', alertDays: 3, upcomingDays: 30, weekStart: 1 });
  s.setSettings({ currency: 'XYZ' });
  assert.equal(s.state.settings.currency, 'USD');
});

test('export and import round-trip; other files are refused', () => {
  const s = createStore(memory());
  s.loadSample(today);
  const t = createStore(memory());
  assert.equal(t.importJSON(s.exportJSON()), s.state.subs.length);
  assert.deepEqual(t.state.subs.map(x => x.id), s.state.subs.map(x => x.id));
  assert.throws(() => t.importJSON('{"people":[]}'));
  assert.throws(() => t.importJSON('not json'));
  const dupes = normalizeState({ subs: [{ id: 'a', name: 'one' }, { id: 'a', name: 'two' }] }, today);
  assert.equal(dupes.subs.length, 1);
});

test('the sample list shows every kind of state', () => {
  const st = sampleState(today);
  const phases = new Set(st.subs.map(s => phase(s, today)));
  for (const p of ['active', 'trial', 'trial-ended', 'paused', 'cancelled']) assert.ok(phases.has(p), p);
  assert.ok(trialAlerts(st.subs, today, 7).some(a => a.level === 'urgent'));
  assert.equal(endedTrials(st.subs, today).length, 1);
  assert.ok(totals(st.subs, today).monthly > 0);
});
