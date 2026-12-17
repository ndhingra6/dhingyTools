import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { comingUp, badges, whenText, addDays } from '../js/upnext.js';

const T = '2026-12-15';
const d = n => addDays(T, n);
const json = o => JSON.stringify(o);

function everything() {
  return fakeStorage({
    'home-maint:v1': json({ home: { setUp: true }, tasks: [
      { id: 'a', title: 'Replace the HVAC air filter', every: 3, unit: 'month', nextDue: d(-3) },
      { id: 'b', title: 'Clean gutters', every: 6, unit: 'month', nextDue: d(2), pro: true },
      { id: 'c', title: 'Test smoke alarms', every: 6, unit: 'month', nextDue: d(30) },
      { id: 'p', title: 'Paused job', every: 1, unit: 'month', nextDue: d(-10), paused: true },
    ] }),
    'vehicle-log:v1': json({ vehicles: [
      { id: 'civic', name: 'Civic', reminders: [
        { id: 'oil', name: 'Oil change', everyDist: 5000, everyMonths: 6, lastDate: '2026-05-01', lastOdo: 10000 },
        { id: 'rot', name: 'Tire rotation', everyDist: 7500, everyMonths: 12, lastDate: '2026-11-01', lastOdo: 14000 },
      ] },
      { id: 'old', name: 'Old van', archived: true, reminders: [{ id: 'x', name: 'Oil change', everyMonths: 1, lastDate: '2025-01-01' }] },
    ], entries: [{ id: 'o', vehicleId: 'civic', kind: 'odometer', date: '2026-12-10', odometer: 14200 }] }),
    'subscription-tracker:v1': json({ subs: [
      { id: 's1', name: 'Streamflix', amount: 15.49, every: 1, unit: 'month', anchor: d(3), status: 'active' },
      { id: 's2', name: 'Gym app', amount: 9.99, every: 1, unit: 'month', status: 'trial', trialEnd: d(1) },
      { id: 's3', name: 'Old trial', amount: 5, every: 1, unit: 'month', status: 'trial', trialEnd: d(-2) },
      { id: 's4', name: 'Yearly', amount: 99, every: 1, unit: 'year', anchor: '2026-06-01', status: 'active' },
    ] }),
    'gift-planner:v1': json({
      people: [{ id: 'mom', name: 'Mom', birthday: '12-19' }, { id: 'sam', name: 'Sam' }],
      occasions: [{ id: 'x', name: 'Christmas', date: '2026-12-25', recipients: [{ personId: 'sam' }] }],
      gifts: [{ id: 'g', personId: 'sam', occasionId: 'x', title: 'Lego set', status: 'idea' }],
    }),
    'meal-planner:v1': json({ recipes: [{ id: 'chili', name: 'Chili' }], plan: { [T]: [{ recipeId: 'chili', slot: 'dinner' }, { slot: 'breakfast', note: 'Toast' }] } }),
    'mkt-pricer:v1': json({ items: [
      { id: 'i', name: 'Bike', status: 'listed', price: 200, floor: 150, listedDate: d(-20) },
      { id: 'j', name: 'Lamp', status: 'listed', price: 20, listedDate: d(-3) },
    ] }),
  });
}

test('gathers what’s coming up in each tool, most urgent first', () => {
  const items = comingUp(everything(), T);
  const rows = items.map(x => [x.source.id, x.level, x.title]);
  const has = (...r) => assert.ok(rows.some(x => x.join('|') === r.join('|')), `missing ${r.join(' | ')}\n${rows.map(x => x.join(' | ')).join('\n')}`);
  has('home-maint', 'late', 'Replace the HVAC air filter');
  has('home-maint', 'soon', 'Clean gutters');
  has('vehicle-log', 'late', 'Civic: Oil change');
  has('subscription-tracker', 'late', 'Did you cancel Old trial?');
  has('subscription-tracker', 'today', 'Gym app: free trial ends');
  has('subscription-tracker', 'soon', 'Streamflix renews');
  has('gift-planner', 'soon', 'Mom’s birthday');
  has('gift-planner', 'soon', 'Order Lego set for Sam'); // order by Dec 18 (7 days before) → within the week
  has('meal-planner', 'today', 'Tonight: Chili');
  has('mkt-pricer', 'soon', 'Drop Bike to $180?');
  // Left out: far-off, paused, archived cars, breakfast, fresh listings, a rotation not due.
  for (const t of ['Test smoke alarms', 'Paused job', 'Old van: Oil change', 'Breakfast: Toast', 'Lamp', 'Civic: Tire rotation', 'Yearly renews']) {
    assert.ok(!rows.some(x => x[2].includes(t)), `should leave out ${t}`);
  }
  // Late first, then today, then by date.
  const ranks = items.map(x => ({ late: 0, today: 1, soon: 2 })[x.level]);
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
  assert.equal(items.find(x => x.title === 'Streamflix renews').detail, '$15.49');
});

test('empty or broken data is skipped', () => {
  assert.deepEqual(comingUp(fakeStorage({}), T), []);
  assert.deepEqual(comingUp(fakeStorage({ 'home-maint:v1': '{oops', 'vehicle-log:v1': 'null' }), T), []);
});

test('tile badges count late and today items per tool', () => {
  const b = badges(comingUp(everything(), T));
  assert.deepEqual(b['Home Maintenance Calendar'], { late: 1, today: 0 });
  assert.deepEqual(b['Meal Planner'], { late: 0, today: 1 });
  assert.equal(b['Marketplace Pricer'], undefined);
});

test('when text', () => {
  assert.equal(whenText({ level: 'late', date: d(-3) }, T), '3 days late');
  assert.equal(whenText({ level: 'late', date: T }, T), 'Due now');
  assert.equal(whenText({ level: 'today', date: T }, T), 'Today');
  assert.equal(whenText({ level: 'soon', date: d(1) }, T), 'Tomorrow');
  assert.match(whenText({ level: 'soon', date: d(4) }, T), /Dec 19/);
});

test('a yearly plan renewing within three weeks asks keep or cancel, once', () => {
  const storage = fakeStorage({ 'subscription-tracker:v1': json({ subs: [
    { id: 'y', name: 'Cloud backup', amount: 60, every: 1, unit: 'year', anchor: '2025-12-18', status: 'active' }, // Dec 18
    { id: 'z', name: 'Domain', amount: 18, every: 1, unit: 'year', anchor: '2026-01-01', status: 'active' }, // Jan 1, 17 days
    { id: 'k', name: 'Kept', amount: 30, every: 1, unit: 'year', anchor: '2025-12-20', status: 'active', keptUntil: '2026-12-20' },
  ] }) });
  const items = comingUp(storage, T);
  const titles = items.map(x => x.title);
  assert.deepEqual(titles, ['Cloud backup: keep or cancel?', 'Kept renews', 'Domain: keep or cancel?']);
  assert.equal(items[0].detail, 'Renews yearly for $60.00');
});
