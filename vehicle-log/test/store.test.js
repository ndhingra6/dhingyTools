import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeEntry, normalizeVehicle, normalizeState, quantity, starterReminders, STORAGE_KEY } from '../public/js/store.js';
import { toCSV, csvCell, buildICS, calendarEvents, foldLine } from '../public/js/files.js';

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), map: m };
}

test('numbers read the way people type them, odometers with thousands commas', () => {
  assert.equal(quantity('45,210'), 45210);
  assert.equal(quantity('1,045,210'), 1045210);
  assert.equal(quantity('11,2'), 11.2);
  assert.equal(quantity('$42.10'), 42.1);
  assert.equal(quantity(''), null);
  assert.equal(quantity('abc'), null);
});

test('a new vehicle gets starter reminders; electric cars skip oil and air filters', () => {
  const gas = starterReminders({ distanceUnit: 'mi' }, 'gas');
  assert.ok(gas.some(r => r.name === 'Oil change' && r.everyDist === 5000 && r.everyMonths === 6));
  const ev = starterReminders({ distanceUnit: 'mi' }, 'electric');
  assert.ok(!ev.some(r => r.name === 'Oil change'));
  assert.ok(ev.some(r => r.name === 'Tire rotation'));
  const km = starterReminders({ distanceUnit: 'km' }, 'gas', ['oil']);
  assert.equal(km.length, 1);
  assert.equal(km[0].everyDist, 8000);
});

test('normalizing: bad values fall back to safe ones', () => {
  const v = normalizeVehicle({ name: ' ', fuel: 'steam', colour: 'red', year: '20x9', reminders: [{ id: 'a' }, { id: 'a' }] });
  assert.equal(v.name, 'My car');
  assert.equal(v.fuel, 'gas');
  assert.match(v.colour, /^#[0-9a-f]{6}$/);
  assert.equal(v.reminders.length, 1);
  const e = normalizeEntry({ kind: 'fuel', date: 'yesterday', volume: '-3', odometer: '45,210' });
  assert.equal(e.odometer, 45210);
  assert.equal(e.full, true);
  assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(normalizeEntry({ kind: 'nonsense' }).kind, 'odometer');
});

test('entries for vehicles that are gone are dropped when loading', () => {
  const s = normalizeState({ vehicles: [{ id: 'v1' }], entries: [{ id: 'e1', vehicleId: 'v1' }, { id: 'e2', vehicleId: 'v9' }], lastVehicleId: 'v9' });
  assert.deepEqual(s.entries.map(e => e.id), ['e1']);
  assert.equal(s.lastVehicleId, '');
});

test('the store saves, deletes with undo, and survives a reload', () => {
  const mem = memory();
  const s = createStore(mem);
  const v = s.saveVehicle({ name: 'Civic', startOdometer: '40,000', startDate: '2026-01-01', reminders: starterReminders(s.state.settings) });
  const e = s.saveEntry({ vehicleId: v.id, kind: 'fuel', date: '2026-02-01', odometer: 40300, volume: 10, cost: 35 });
  assert.equal(s.state.lastVehicleId, v.id);
  assert.equal(s.saveEntry({ vehicleId: 'nope', kind: 'odometer', odometer: 1 }), null);

  const undo = s.removeEntry(e.id);
  assert.equal(s.state.entries.length, 0);
  s.restoreEntry(undo);
  assert.equal(s.state.entries.length, 1);

  const undoCar = s.removeVehicle(v.id);
  assert.equal(s.state.vehicles.length, 0);
  assert.equal(s.state.entries.length, 0);
  s.restoreVehicle(undoCar);
  assert.equal(s.state.entries.length, 1);

  const rem = s.state.vehicles[0].reminders[0];
  const undoRem = s.removeReminder(v.id, rem.id);
  assert.ok(!s.state.vehicles[0].reminders.some(r => r.id === rem.id));
  s.restoreReminder(undoRem);
  assert.equal(s.state.vehicles[0].reminders[0].id, rem.id);

  const again = createStore(mem);
  assert.equal(again.state.vehicles[0].name, 'Civic');
  assert.ok(mem.map.has(STORAGE_KEY));
});

test('switching to kilometres and litres converts what was logged', () => {
  const s = createStore(memory());
  const v = s.saveVehicle({ name: 'Car', startOdometer: 1000, startDate: '2026-01-01', reminders: [{ name: 'Oil', everyDist: 5000, everyMonths: 6, lastOdo: 1000 }] });
  const ev = s.saveVehicle({ name: 'EV', fuel: 'electric' });
  s.saveEntry({ vehicleId: v.id, kind: 'fuel', odometer: 1100, volume: 10 });
  s.saveEntry({ vehicleId: ev.id, kind: 'fuel', odometer: 10, volume: 50 });
  s.setSettings({ distanceUnit: 'km', volumeUnit: 'L' });
  const car = s.vehicle(v.id);
  assert.equal(car.startOdometer, 1609.3);
  assert.equal(car.reminders[0].everyDist, 8047);
  assert.equal(s.state.entries[0].odometer, 1770.3);
  assert.equal(s.state.entries[0].volume, 37.854);
  assert.equal(s.state.entries[1].volume, 50); // kWh stay kWh
  assert.equal(s.state.settings.soonDist, 805);
  s.setSettings({ distanceUnit: 'km' }); // no change, no conversion
  assert.equal(s.vehicle(v.id).startOdometer, 1609.3);
});

test('backups round-trip and reject other files', () => {
  const a = createStore(memory());
  a.saveVehicle({ name: 'Truck' });
  const b = createStore(memory());
  assert.equal(b.importJSON(a.exportJSON()), 1);
  assert.equal(b.state.vehicles[0].name, 'Truck');
  assert.throws(() => b.importJSON('{"prints":[]}'), /not a Vehicle Log backup/);
});

test('CSV export: one row per entry, work done spelled out, formulas defused', () => {
  const s = createStore(memory());
  const v = s.saveVehicle({ name: 'Civic', reminders: [{ id: 'oil', name: 'Oil change', everyDist: 5000 }] });
  s.saveEntry({ vehicleId: v.id, kind: 'service', date: '2026-03-01', odometer: 41000, reminderIds: ['oil'], title: 'Wipers', cost: 80, shop: '=HYPERLINK()' });
  s.saveEntry({ vehicleId: v.id, kind: 'fuel', date: '2026-03-05', odometer: 41200, volume: 10, cost: 35 });
  const lines = toCSV(s.state).trim().split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^2026-03-05,Civic,Fill-up,41200,10,gal,yes,35.00/);
  assert.match(lines[2], /Oil change; Wipers/);
  assert.match(lines[2], /'=HYPERLINK\(\)/);
  assert.equal(csvCell('a,b'), '"a,b"');
});

test('calendar file: one event per dated reminder, overdue ones on today', () => {
  const s = createStore(memory());
  const v = s.saveVehicle({ name: 'Civic', startOdometer: 50000, startDate: '2026-12-01', reminders: [
    { id: 'oil', name: 'Oil change', everyDist: 5000, everyMonths: 6, lastDate: '2026-03-01', lastOdo: 46000 },
    { id: 'reg', name: 'Registration', everyMonths: 12, lastDate: '2026-06-01' },
    { id: 'tires', name: 'Tire rotation', everyDist: 6000 },
  ] });
  s.saveVehicle({ name: 'Old van', archived: true, reminders: [{ name: 'Oil', everyMonths: 6, lastDate: '2026-01-01' }] });
  const now = new Date(2026, 11, 15, 9);
  const ev = calendarEvents(s.state, now);
  assert.deepEqual(ev.map(e => [e.uid, e.date]), [[`${v.id}-oil`, '2026-12-15'], [`${v.id}-reg`, '2027-06-01']]);
  const ics = buildICS(s.state, now);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270601/);
  assert.match(ics, /TRIGGER:-P7D/);
  assert.ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
  assert.equal(foldLine('x'.repeat(80)).split('\r\n ').join(''), 'x'.repeat(80));
});
