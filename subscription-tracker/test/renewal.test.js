import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renewalNudges, isYearly, RENEWAL_NUDGE_DAYS } from '../public/js/billing.js';
import { normalizeSub, createStore } from '../public/js/store.js';

const today = '2026-12-16';
const sub = o => normalizeSub({ name: 'x', amount: 99, every: 1, unit: 'year', anchor: '2026-01-05', status: 'active', ...o }, today);

test('yearly plans renewing within three weeks ask keep or cancel, soonest first', () => {
  const subs = [
    sub({ id: 'a', name: 'Cloud backup', anchor: '2025-12-30' }), // renews Dec 30, 14 days
    sub({ id: 'b', name: 'Domain', anchor: '2024-12-20', amount: 18 }), // Dec 20, 4 days
    sub({ id: 'c', name: 'Far off', anchor: '2026-03-01' }), // next March
    sub({ id: 'd', name: 'Monthly', unit: 'month', anchor: '2026-12-01' }),
    sub({ id: 'e', name: 'Gone', anchor: '2025-12-20', status: 'cancelled', cancelledOn: '2026-06-01' }),
    sub({ id: 'f', name: 'Paused', anchor: '2025-12-20', status: 'paused' }),
    sub({ id: 'g', name: 'Two-yearly', every: 2, anchor: '2024-12-25' }),
  ];
  const n = renewalNudges(subs, today);
  assert.deepEqual(n.map(x => [x.sub.name, x.date, x.daysLeft]), [
    ['Domain', '2026-12-20', 4], ['Two-yearly', '2026-12-25', 9], ['Cloud backup', '2026-12-30', 14],
  ]);
  assert.equal(n[0].amount, 18);
  assert.equal(RENEWAL_NUDGE_DAYS, 21);
  assert.ok(isYearly(subs[0]) && !isYearly(subs[3]));
});

test('keeping it quiets the nudge until the next renewal', () => {
  const s = sub({ anchor: '2025-12-30', keptUntil: '2026-12-30' });
  assert.equal(s.keptUntil, '2026-12-30');
  assert.deepEqual(renewalNudges([s], today), []);
  // A year on, it asks again.
  assert.equal(renewalNudges([s], '2027-12-20').length, 1);
  assert.equal(sub({ keptUntil: 'nope' }).keptUntil, '');
});

test('store.keepRenewal saves the renewal date', () => {
  const mem = new Map();
  const storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const store = createStore(storage);
  const s = store.saveSub({ name: 'Cloud backup', amount: 60, unit: 'year', anchor: '2025-12-30' }, today);
  store.keepRenewal(s.id, '2026-12-30');
  assert.equal(store.sub(s.id).keptUntil, '2026-12-30');
  assert.deepEqual(renewalNudges(store.state.subs, today), []);
});
