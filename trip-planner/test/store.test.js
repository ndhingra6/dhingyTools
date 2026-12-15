import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeTrip, normalizeExpense, amount, STORAGE_KEY } from '../public/js/store.js';
import { encodeTrip, decodeTrip, shareData } from '../public/js/sharecode.js';
import { eachDay, nightsOf, tripPhase, addDays } from '../public/js/dates.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('money reads the way people type it', () => {
  assert.equal(amount('$1,234.50'), 1234.5);
  assert.equal(amount('12,5'), 12.5);
  assert.equal(amount('abc'), null);
  assert.equal(amount(''), null);
});

test('a trip is cleaned: bad values fall back, expenses point at real travellers', () => {
  const t = normalizeTrip({
    name: ' ', kind: 'moon', start: '2027-03-10', end: '2027-03-01',
    destination: { label: 'Denver, CO', lat: '39.7', lng: 'x' },
    travellers: [{ id: 'a', name: 'Alex' }, { id: 'a', name: 'dup' }],
    expenses: [{ amount: '50', paidBy: 'ghost', among: ['a', 'ghost', 'a'] }],
    packing: [{ name: 'Socks', qty: 500, cat: 'Shoes' }],
  });
  assert.equal(t.name, 'My trip');
  assert.equal(t.kind, 'other');
  assert.equal(t.end, '2027-03-10');
  assert.deepEqual(t.destination, { label: 'Denver, CO', lat: null, lng: null });
  assert.equal(t.travellers.length, 1);
  assert.equal(t.expenses[0].paidBy, 'a');
  assert.deepEqual(t.expenses[0].among, ['a']);
  assert.deepEqual([t.packing[0].qty, t.packing[0].cat], [99, 'Other']);
  assert.equal(normalizeTrip({}).travellers[0].name, 'Me');
  assert.equal(normalizeExpense({ kind: 'payment' }).title, 'Payment');
});

test('the store saves trips and items, deletes with undo, and survives a reload', () => {
  const mem = memory();
  const s = createStore(mem);
  const trip = s.saveTrip({ name: 'Gulf Shores', kind: 'beach', start: '2027-06-01', end: '2027-06-05' });
  const me = trip.travellers[0];
  const friend = s.saveItem(trip.id, 'travellers', { name: 'Tazire' });
  s.saveItem(trip.id, 'expenses', { title: 'Condo', amount: '800', paidBy: me.id });
  s.addPacking(trip.id, [{ name: 'Swimsuit', cat: 'Clothes', qty: 2 }]);
  const plan = s.saveItem(trip.id, 'itinerary', { title: 'Drive down', date: '2027-06-01', time: '07:30', kind: 'travel' });
  assert.equal(s.trip(trip.id).itinerary[0].time, '07:30');

  assert.ok(s.travellerInUse(s.trip(trip.id), me.id));
  assert.ok(!s.travellerInUse(s.trip(trip.id), 'nobody'));

  const undo = s.removeItem(trip.id, 'itinerary', plan.id);
  assert.equal(s.trip(trip.id).itinerary.length, 0);
  s.restoreItem(undo);
  assert.equal(s.trip(trip.id).itinerary.length, 1);

  const item = s.trip(trip.id).packing[0];
  s.setPacked(trip.id, item.id, true);
  assert.ok(s.trip(trip.id).packing[0].packed);
  s.unpackAll(trip.id);
  assert.ok(!s.trip(trip.id).packing[0].packed);

  const reloaded = createStore(mem);
  const again = reloaded.trip(trip.id);
  assert.equal(again.travellers.length, 2);
  assert.equal(again.travellers[1].id, friend.id);
  assert.equal(again.expenses[0].amount, 800);
  assert.ok(mem.map.has(STORAGE_KEY));

  const gone = reloaded.removeTrip(trip.id);
  assert.equal(reloaded.state.trips.length, 0);
  reloaded.restoreTrip(gone);
  assert.equal(reloaded.state.trips.length, 1);
});

test('backups round-trip and a wrong file is refused', () => {
  const s = createStore(memory());
  s.saveTrip({ name: 'Denver' });
  s.saveTemplate({ name: 'Camping', items: [{ n: 'Tent', c: 'Gear' }, { n: '' }] });
  const other = createStore(memory());
  assert.equal(other.importJSON(s.exportJSON()), 1);
  assert.equal(other.state.templates[0].items.length, 1);
  assert.throws(() => other.importJSON('{"vehicles":[]}'), /not a Trip Planner backup/);
});

test('a shared link carries the trip but not links to Friend Atlas', async () => {
  const s = createStore(memory());
  const t = s.saveTrip({ name: 'Ski week', kind: 'ski', travellers: [{ id: 'a', name: 'Nikhil', friendId: 'f-123' }, { id: 'b', name: 'Sam', friendId: 'f-9' }] });
  s.saveItem(t.id, 'expenses', { title: 'Cabin', amount: 1200, paidBy: 'a' });
  assert.ok(!JSON.stringify(shareData(s.trip(t.id))).includes('f-123'));
  const code = await encodeTrip(s.trip(t.id));
  const back = await decodeTrip(code);
  assert.equal(back.name, 'Ski week');
  assert.equal(back.expenses[0].amount, 1200);
  assert.ok(back.travellers.every(x => x.friendId === ''));
  await assert.rejects(decodeTrip(code.slice(0, 12)), /damaged/);
  await assert.rejects(decodeTrip('hello'), /no trip/);

  // Saving it over your own copy keeps your own Friend Atlas links.
  s.importTrip({ ...back, name: 'Ski week (updated)' });
  assert.equal(s.trip(t.id).name, 'Ski week (updated)');
  assert.equal(s.trip(t.id).travellers[0].friendId, 'f-123');
});

test('dates: days of the trip, nights and where it stands', () => {
  assert.deepEqual(eachDay('2027-03-30', '2027-04-02'), ['2027-03-30', '2027-03-31', '2027-04-01', '2027-04-02']);
  assert.equal(eachDay('', '2027-01-01').length, 0);
  assert.equal(nightsOf({ start: '2027-03-30', end: '2027-04-02' }), 3);
  assert.equal(nightsOf({ start: '', end: '' }), null);
  assert.equal(addDays('2027-03-13', 1), '2027-03-14');
  const t = { start: '2027-03-01', end: '2027-03-05' };
  assert.equal(tripPhase(t, '2027-02-01'), 'upcoming');
  assert.equal(tripPhase(t, '2027-03-05'), 'now');
  assert.equal(tripPhase(t, '2027-03-06'), 'past');
  assert.equal(tripPhase({}, '2027-03-06'), 'undated');
});
