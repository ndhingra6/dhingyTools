import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, occasionSummary, deliveryInfo, deliveryAlerts, statusCounts, DEFAULT_LEAD_DAYS } from '../public/js/store.js';
import { addDays } from '../public/js/dates.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const now = new Date(2026, 11, 14, 10); // Mon Dec 14 2026

function setup() {
  const s = createStore(memory());
  const p = s.savePerson({ name: 'Ana' });
  const o = s.saveOccasion({ name: 'Christmas', type: 'christmas', date: '2026-12-25', recipients: [{ personId: p.id }] });
  return { s, p, o };
}

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-25', -7), '2026-12-18');
  assert.equal(addDays('2026-12-30', 5), '2027-01-04');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(addDays('bad', 1), null);
});

test('ordered gifts keep an expected arrival date; lead days are validated', () => {
  const st = normalizeState({ people: [{ id: 'a', name: 'A' }], gifts: [
    { personId: 'a', title: 'x', status: 'ordered', arrivesBy: '2026-12-20', leadDays: '10' },
    { personId: 'a', title: 'y', arrivesBy: '2026-02-30', leadDays: -3 },
  ], settings: { leadDays: 'nope' } });
  assert.equal(st.gifts[0].status, 'ordered');
  assert.equal(st.gifts[0].arrivesBy, '2026-12-20');
  assert.equal(st.gifts[0].leadDays, 10);
  assert.equal(st.gifts[1].arrivesBy, '');
  assert.equal(st.gifts[1].leadDays, null);
  assert.equal(st.settings.leadDays, DEFAULT_LEAD_DAYS);
});

test('an idea for an occasion gets an order-by date from the lead time', () => {
  const { s, p, o } = setup();
  const g = s.saveGift({ personId: p.id, occasionId: o.id, title: 'Scarf' });
  let info = deliveryInfo(s.state, g, now);
  assert.equal(info.kind, 'order-soon'); // order by Dec 18, 4 days away
  assert.equal(info.date, '2026-12-18');
  assert.equal(info.days, 4);
  const slow = s.saveGift({ ...g, leadDays: 14 });
  info = deliveryInfo(s.state, slow, now);
  assert.equal(info.kind, 'order-late');
  assert.equal(info.level, 'danger');
  s.setLeadDays(2);
  const quick = s.saveGift({ ...slow, leadDays: null });
  assert.equal(deliveryInfo(s.state, quick, now).kind, 'order-by');
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...quick, occasionId: null }), now), null);
});

test('ordered gifts warn when they will arrive late, on the day, or are overdue', () => {
  const { s, p, o } = setup();
  const base = { personId: p.id, occasionId: o.id, title: 'Book', price: 20, status: 'ordered' };
  const late = deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '2026-12-28' }), now);
  assert.equal(late.kind, 'late');
  assert.equal(late.daysLate, 3);
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '2026-12-25' }), now).kind, 'tight');
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '2026-12-10' }), now).kind, 'overdue');
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '2026-12-20' }), now).kind, 'on-way');
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '' }), now), null);
  // Once the occasion is over there is nothing to warn about.
  assert.equal(deliveryInfo(s.state, s.saveGift({ ...base, arrivesBy: '2026-12-28' }), new Date(2026, 11, 26)), null);
});

test('alerts list the urgent ones first and leave out on-time gifts', () => {
  const { s, p, o } = setup();
  s.saveGift({ personId: p.id, occasionId: o.id, title: 'soon', status: 'idea' });
  s.saveGift({ personId: p.id, occasionId: o.id, title: 'late', status: 'ordered', price: 5, arrivesBy: '2026-12-29' });
  s.saveGift({ personId: p.id, occasionId: o.id, title: 'fine', status: 'ordered', price: 5, arrivesBy: '2026-12-19' });
  assert.deepEqual(deliveryAlerts(s.state, now).map(a => a.gift.title), ['late', 'soon']);
});

test('an ordered gift counts as spent and covered, but not in hand or wrapped', () => {
  const { s, p, o } = setup();
  s.saveGift({ personId: p.id, occasionId: o.id, title: 'Book', price: 20, status: 'ordered', arrivesBy: '2026-12-28' });
  let row = occasionSummary(s.state, s.occasion(o.id), now).rows[0];
  assert.equal(row.spent, 20);
  assert.equal(row.covered, true);
  assert.equal(row.inHand, false);
  assert.equal(row.wrapped, false);
  assert.equal(row.late, true);
  const g = s.state.gifts[0];
  s.setStatus(g.id, 'bought');
  row = occasionSummary(s.state, s.occasion(o.id), now).rows[0];
  assert.equal(row.inHand, true);
  assert.equal(row.late, false);
  assert.equal(statusCounts(s.state.gifts).bought, 1);
});
