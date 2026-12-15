import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, normalizeVehicle } from '../public/js/store.js';
import { mergeStates, sharePayload, encodeShare, decodeShare } from '../public/js/sync.js';
import { parseRecalls, warrantyStatus, recallKey, nhtsaPage } from '../public/js/recalls.js';
import { yearReport, costliest, monthlyFuelPrice, distanceInYear } from '../public/js/report.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const T = (n) => `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`;

// ---------- Sharing ----------

test('merging adds new vehicles and entries, and the newer edit wins', () => {
  const v = { id: 'v1', name: 'Civic', updatedAt: T(1) };
  const local = normalizeState({ vehicles: [v], entries: [{ id: 'a', vehicleId: 'v1', kind: 'odometer', odometer: 100, updatedAt: T(1) }, { id: 'b', vehicleId: 'v1', kind: 'fuel', volume: 10, updatedAt: T(5) }] });
  const theirs = normalizeState({
    vehicles: [{ ...v, name: 'Family Civic', updatedAt: T(3) }, { id: 'v2', name: 'RAV4', updatedAt: T(2) }],
    entries: [{ id: 'a', vehicleId: 'v1', kind: 'odometer', odometer: 120, updatedAt: T(2) }, { id: 'b', vehicleId: 'v1', kind: 'fuel', volume: 99, updatedAt: T(4) }, { id: 'c', vehicleId: 'v2', kind: 'odometer', odometer: 5 }],
  });
  const { state, changes } = mergeStates(local, theirs);
  assert.deepEqual(state.vehicles.map(x => x.name), ['Family Civic', 'RAV4']);
  assert.equal(state.entries.find(e => e.id === 'a').odometer, 120);
  assert.equal(state.entries.find(e => e.id === 'b').volume, 10); // mine was newer
  assert.ok(state.entries.some(e => e.id === 'c'));
  assert.deepEqual(changes, { vehicles: 2, entries: 2, removed: 0 });
});

test('deletions travel, but an edit made after the deletion survives', () => {
  const local = normalizeState({ vehicles: [{ id: 'v1', updatedAt: T(1) }], entries: [{ id: 'a', vehicleId: 'v1', updatedAt: T(1) }, { id: 'b', vehicleId: 'v1', updatedAt: T(6) }] });
  const theirs = normalizeState({ vehicles: [{ id: 'v1', updatedAt: T(1) }], entries: [], deleted: { a: T(3), b: T(3) } });
  const { state, changes } = mergeStates(local, theirs);
  assert.deepEqual(state.entries.map(e => e.id), ['b']);
  assert.equal(changes.removed, 1);
  assert.ok(state.deleted.a);
  assert.ok(!state.deleted.b);
  // And merging the other way doesn't bring the deleted entry back.
  const back = mergeStates(theirs, local).state;
  assert.deepEqual(back.entries.map(e => e.id), ['b']);
});

test('merging converts the other phone’s units to mine', () => {
  const local = normalizeState({ vehicles: [], entries: [], settings: { distanceUnit: 'mi', volumeUnit: 'gal' } });
  const theirs = normalizeState({ vehicles: [{ id: 'v1', startOdometer: 1609.3 }], entries: [{ id: 'f', vehicleId: 'v1', kind: 'fuel', odometer: 16093.4, volume: 37.854 }], settings: { distanceUnit: 'km', volumeUnit: 'L' } });
  const { state } = mergeStates(local, theirs);
  assert.equal(state.entries[0].odometer, 10000);
  assert.equal(state.entries[0].volume, 10);
  assert.equal(state.settings.distanceUnit, 'mi');
});

test('the store: deleting records a tombstone, undo removes it, merge goes through the store', () => {
  const s = createStore(memory());
  const v = s.saveVehicle({ name: 'Civic' });
  const e = s.saveEntry({ vehicleId: v.id, kind: 'odometer', odometer: 5 });
  const undo = s.removeEntry(e.id);
  assert.ok(s.state.deleted[e.id]);
  s.restoreEntry(undo);
  assert.ok(!s.state.deleted[e.id]);

  const other = createStore(memory());
  other.merge(sharePayload(s.state));
  assert.equal(other.state.vehicles[0].name, 'Civic');
  other.saveEntry({ vehicleId: v.id, kind: 'fuel', odometer: 50, volume: 3 });
  const c = s.merge(sharePayload(other.state));
  assert.equal(c.entries, 1);
  assert.equal(s.state.entries.length, 2);
});

test('share payload can pick vehicles; links round-trip through compression', async () => {
  const state = normalizeState({ vehicles: [{ id: 'v1', name: 'A' }, { id: 'v2', name: 'B' }], entries: [{ id: 'e', vehicleId: 'v2', kind: 'odometer', odometer: 1, note: 'é ✓ 🚗' }] });
  const p = sharePayload(state, ['v2']);
  assert.deepEqual(p.vehicles.map(v => v.id), ['v2']);
  const code = await encodeShare(p);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = await decodeShare(code);
  assert.equal(back.entries[0].note, 'é ✓ 🚗');
  await assert.rejects(decodeShare('not-a-real-link'));
});

// ---------- Recalls and warranties ----------

test('NHTSA recall results are parsed, de-duplicated and sorted newest first', () => {
  const json = { Count: 3, results: [
    { NHTSACampaignNumber: '19V182000', ReportReceivedDate: '07/03/2019', Component: 'AIR BAGS', Summary: 'Inflator may explode.', Consequence: 'Injury.', Remedy: 'Dealers will replace.', parkIt: false },
    { NHTSACampaignNumber: '21V215000', ReportReceivedDate: '2021-03-30', Component: 'FUEL SYSTEM', Summary: 'Pump may fail.', Conequence: 'Stall.', Remedy: 'Replace pump.', parkOutSide: true },
    { NHTSACampaignNumber: '19V182000', ReportReceivedDate: '07/03/2019', Component: 'AIR BAGS' },
  ] };
  const r = parseRecalls(json);
  assert.deepEqual(r.map(x => [x.id, x.date]), [['21V215000', '2021-03-30'], ['19V182000', '2019-07-03']]);
  assert.equal(r[0].consequence, 'Stall.');
  assert.equal(r[0].parkIt, true);
  assert.deepEqual(parseRecalls({}), []);
  assert.equal(recallKey({ year: 2019, make: 'Honda ', model: 'Civic' }), '2019|honda|civic');
  assert.equal(recallKey({ make: 'Honda', model: 'Civic' }), '');
  assert.equal(nhtsaPage('1HGBH41JXMN109186'), 'https://www.nhtsa.gov/recalls?vin=1HGBH41JXMN109186');
});

test('recalls keep their fixed marks across a new check, and drop marks for recalls that vanished', () => {
  const s = createStore(memory());
  const v = s.saveVehicle({ name: 'Civic', year: 2019, make: 'Honda', model: 'Civic' });
  s.setRecalls(v.id, [{ id: 'A', component: 'x' }, { id: 'B', component: 'y' }], '2019|honda|civic');
  s.setRecallFixed(v.id, 'A', true);
  s.setRecallFixed(v.id, 'B', true);
  s.setRecalls(v.id, [{ id: 'A', component: 'x' }, { id: 'C', component: 'z' }], '2019|honda|civic');
  assert.deepEqual(Object.keys(s.vehicle(v.id).recalls.fixed), ['A']);
});

test('warranties end at the date or the distance, whichever comes first', () => {
  const ctx = { today: '2026-12-15', odometer: 30000, soonDist: 500, soonDays: 30 };
  assert.equal(warrantyStatus({ untilDate: '2028-01-01', untilDist: 36000 }, ctx).state, 'active');
  assert.equal(warrantyStatus({ untilDate: '2028-01-01', untilDist: 30500 }, ctx).state, 'ending');
  assert.equal(warrantyStatus({ untilDate: '2027-01-10', untilDist: 60000 }, ctx).state, 'ending');
  assert.equal(warrantyStatus({ untilDate: '2026-12-01', untilDist: 60000 }, ctx).state, 'expired');
  assert.equal(warrantyStatus({ untilDate: '', untilDist: 29000 }, ctx).state, 'expired');
  assert.equal(warrantyStatus({ untilDate: '', untilDist: null }, ctx).state, 'unknown');
});

test('glovebox details and VIN are cleaned', () => {
  const v = normalizeVehicle({ vin: '1hg-bh41 jxmn109186xx', glovebox: { insurer: ' Acme ', bogus: 'x', tireFront: 35 } });
  assert.equal(v.vin, '1HGBH41JXMN109186');
  assert.equal(v.glovebox.insurer, 'Acme');
  assert.equal(v.glovebox.tireFront, '');
  assert.ok(!('bogus' in v.glovebox));
});

// ---------- Yearly report ----------

const reportState = () => normalizeState({
  settings: { distanceUnit: 'mi', volumeUnit: 'gal' },
  vehicles: [{ id: 'a', name: 'Civic' }, { id: 'b', name: 'Truck' }, { id: 'e', name: 'EV', fuel: 'electric' }],
  entries: [
    { id: '1', vehicleId: 'a', kind: 'fuel', date: '2025-12-20', odometer: 10000, volume: 10, cost: 30, full: true },
    { id: '2', vehicleId: 'a', kind: 'fuel', date: '2026-01-10', odometer: 10300, volume: 10, cost: 32, full: true },
    { id: '3', vehicleId: 'a', kind: 'fuel', date: '2026-02-10', odometer: 10600, volume: 10, cost: 36, full: true },
    { id: '4', vehicleId: 'a', kind: 'service', date: '2026-03-01', odometer: 10700, cost: 72 },
    { id: '5', vehicleId: 'b', kind: 'fuel', date: '2026-01-05', odometer: 50000, volume: 20, cost: 70, full: true },
    { id: '6', vehicleId: 'b', kind: 'fuel', date: '2026-01-25', odometer: 50300, volume: 20, cost: 74, full: true },
    { id: '7', vehicleId: 'e', kind: 'fuel', date: '2026-01-15', odometer: 100, volume: 40, cost: 8, full: true },
  ],
});

test('distance in a year starts from the last reading before it', () => {
  const st = reportState();
  const civic = st.vehicles[0];
  assert.equal(distanceInYear(civic, st.entries.filter(e => e.vehicleId === 'a'), 2026), 700);
  assert.equal(distanceInYear(civic, st.entries.filter(e => e.vehicleId === 'a'), 2025), 0);
});

test('the yearly report ranks vehicles by cost and finds the costliest per mile', () => {
  const rows = yearReport(reportState(), 2026);
  assert.deepEqual(rows.map(r => [r.vehicle.id, r.total]), [['b', 144], ['a', 140], ['e', 8]]);
  const civic = rows.find(r => r.vehicle.id === 'a');
  assert.equal(civic.dist, 700);
  assert.equal(civic.costPerDist, 0.2);
  assert.equal(civic.economy, 30);
  assert.equal(civic.pricePerUnit, 3.4);
  const truck = rows.find(r => r.vehicle.id === 'b');
  assert.equal(truck.costPerDist, 0.48);
  assert.equal(costliest(rows).vehicle.id, 'b');
  assert.equal(yearReport(reportState(), 2024).length, 0);
});

test('monthly fuel price: total paid ÷ fuel, leaving out electric charging', () => {
  const m = monthlyFuelPrice(reportState(), { from: '2026-01' });
  assert.deepEqual(m.map(x => [x.month, Math.round(x.price * 1000) / 1000, x.fills]), [['2026-01', 3.52, 3], ['2026-02', 3.6, 1]]);
});

test('recall components read like words', async () => {
  const { niceComponent } = await import('../public/js/recalls.js');
  assert.equal(niceComponent('FUEL SYSTEM, GASOLINE:DELIVERY:FUEL PUMP'), 'Fuel pump');
  assert.equal(niceComponent('AIR BAGS|SEAT BELTS:FRONT'), 'Air bags, front');
  assert.equal(niceComponent(''), '');
});
