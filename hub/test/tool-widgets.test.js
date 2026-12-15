// The home page's tool widgets: each reads its tool's saved data the way the
// tool does, shows a friendly empty state with no data, and Quick add saves
// in the shape the tool itself saves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import {
  moneyThisMonth, whoOwesWhom, runningLow, addLowToList, nextTrip, partyRsvps,
  quickAddPantry, quickAddExpiry, quickAddShopping, guessExpiryKind, splitLine, KEYS,
} from '../js/tool-widgets.js';
import { shoppingSections, loadMine } from '../js/shopping.js';
import { comingUp, addDays } from '../js/upnext.js';
import { normalize, defaults, TYPES } from '../js/widgets.js';
import { createStore as pantryStore, normalizeState as normalizePantry } from '../../pantry/public/js/store.js';
import { createStore as expiryStore, normalizeState as normalizeExpiry } from '../../expiry-tracker/public/js/store.js';

const T = '2026-12-15';
const d = n => addDays(T, n);
const json = o => JSON.stringify(o);

test('every tool widget has empty states when its tool has never been used', () => {
  const empty = fakeStorage();
  assert.equal(moneyThisMonth(empty, T), null);
  assert.equal(whoOwesWhom(empty), null);
  assert.equal(runningLow(empty), null);
  assert.equal(nextTrip(empty, T), null);
  assert.equal(partyRsvps(empty, T), null);
  // Broken data reads as "never used" rather than breaking the page.
  const junk = fakeStorage({ 'budget-sleuth:v1': '{nope', 'bill-splitter:v1': '[', 'pantry:v1': 'x', 'trip-planner:v1': '', 'party-planner:v1': 'null' });
  assert.equal(moneyThisMonth(junk, T), null);
  assert.equal(whoOwesWhom(junk), null);
  assert.equal(runningLow(junk), null);
  assert.equal(nextTrip(junk, T), null);
  assert.ok(!partyRsvps(junk, T)?.party);
});

test('Money this month: spending in budgeted categories against the budgets', () => {
  const budget = {
    categories: [
      { id: 'groceries', name: 'Groceries', kind: 'expense', budget: 400 },
      { id: 'eating-out', name: 'Eating out', kind: 'expense', budget: 100 },
      { id: 'shopping', name: 'Shopping', kind: 'expense' },
      { id: 'salary', name: 'Salary', kind: 'income' },
    ],
    txns: [
      { id: '1', date: '2026-12-02', amount: 150, kind: 'expense', categoryId: 'groceries' },
      { id: '2', date: '2026-12-10', amount: 120, kind: 'expense', categoryId: 'eating-out' },
      { id: '3', date: '2026-12-11', amount: 60, kind: 'expense', categoryId: 'shopping' },
      { id: '4', date: '2026-11-28', amount: 999, kind: 'expense', categoryId: 'groceries' },
      { id: '5', date: '2026-12-01', amount: 3000, kind: 'income', categoryId: 'salary' },
    ],
    recurring: [{ id: 'r', name: 'Meal kit', amount: 50, kind: 'expense', categoryId: 'groceries', day: 20, start: '2026-10-20', posted: '2026-11-20' }],
  };
  const m = moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json(budget) }), T);
  assert.equal(m.state, 'ok');
  assert.equal(m.budgeted, 500);
  assert.equal(m.spent, 270); // last month's and unbudgeted spending left out
  assert.equal(m.upcoming, 50); // the meal kit on the 20th
  assert.equal(m.unbudgeted, 60);
  assert.equal(m.over, 20); // eating out: 120 of 100
  assert.equal(m.left, 200); // groceries 400 - 150 - 50; eating out's overspend doesn't eat into it
  assert.equal(m.level, 'near'); // 320 of 500 is fine overall, but eating out is over its budget
  assert.equal(m.fmt(1234.5), '$1,234.50');
});

test('Money this month: the level, no budgets, and the old Budget Tracker key', () => {
  const cats = [{ id: 'groceries', name: 'Groceries', kind: 'expense', budget: 100 }];
  const over = moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json({ categories: cats, txns: [{ date: '2026-12-03', amount: 130, categoryId: 'groceries' }] }) }), T);
  assert.equal(over.level, 'over');
  const near = moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json({ categories: cats, txns: [{ date: '2026-12-03', amount: 85, categoryId: 'groceries' }] }) }), T);
  assert.equal(near.level, 'near');
  const ok = moneyThisMonth(fakeStorage({ 'budget-tracker:v1': json({ categories: cats, txns: [{ date: '2026-12-03', amount: 20, categoryId: 'groceries' }] }) }), T);
  assert.deepEqual([ok.level, ok.spent, ok.left], ['ok', 20, 80]);
  const none = moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json({ categories: [{ id: 'x', kind: 'expense' }], txns: [{ date: '2026-12-03', amount: 20, categoryId: 'x' }] }) }), T);
  assert.deepEqual([none.state, none.spent], ['nobudget', 20]);
  assert.equal(moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json({ categories: [{ id: 'x', kind: 'expense' }] }) }), T).state, 'empty');
});

test('Money this month counts linked subscriptions still to come, as Budget Sleuth does', () => {
  const store = {
    categories: [{ id: 'subscriptions', name: 'Subscriptions', kind: 'expense', budget: 50 }],
    subLink: { on: true, categoryId: 'subscriptions', since: '2026-12-01' },
  };
  const subs = { subs: [{ id: 's', name: 'Music', amount: 11.99, every: 1, unit: 'month', anchor: '2026-01-28' }] };
  const m = moneyThisMonth(fakeStorage({ 'budget-sleuth:v1': json(store), 'subscription-tracker:v1': json(subs) }), T);
  assert.equal(m.upcoming, 11.99);
});

test('Who owes whom: one line a person, biggest first', () => {
  const split = {
    people: [{ id: 't', name: 'Tazire' }, { id: 's', name: 'Sam' }, { id: 'j', name: 'Jo' }],
    entries: [
      { id: 'a', type: 'iou', date: '2026-12-10', person: 't', direction: 'owesMe', cents: 4000, createdAt: '1' },
      { id: 'b', type: 'iou', date: '2026-12-11', person: 's', direction: 'iOwe', cents: 1250, createdAt: '2' },
      { id: 'c', type: 'iou', date: '2026-12-12', person: 'j', direction: 'owesMe', cents: 500, createdAt: '3' },
      { id: 'd', type: 'payment', date: '2026-12-13', from: 'j', to: 'me', cents: 500, createdAt: '4' },
    ],
  };
  const w = whoOwesWhom(fakeStorage({ 'bill-splitter:v1': json(split) }));
  assert.deepEqual(w.people.map(p => p.text), ['Tazire owes you $40.00', 'You owe Sam $12.50']);
  assert.equal(w.people[0].url, 'bill-splitter/public/#/person/t');
  assert.deepEqual([w.owedToMe, w.iOwe, w.friends], [4000, 1250, 3]);
  const square = whoOwesWhom(fakeStorage({ 'bill-splitter:v1': json({ people: [{ id: 't', name: 'Tazire' }] }) }));
  assert.deepEqual([square.people.length, square.friends], [0, 1]);
});

const pantry = json({ items: [
  { id: 'r', name: 'Rice', place: 'pantry', qty: 0, unit: 'bag' },
  { id: 'b', name: 'Black beans', place: 'pantry', qty: 1, unit: 'can', lowAt: 2 },
  { id: 'm', name: 'Milk', place: 'fridge', qty: 2, unit: 'gallon', lowAt: 1 },
  { id: 'o', name: 'Onions', place: 'pantry' },
] });

test('Running low lists what is under its minimum, and a tap puts it on the Shopping List once', () => {
  const s = fakeStorage({ 'pantry:v1': pantry });
  const low = runningLow(s);
  assert.deepEqual(low.items.map(i => [i.name, i.left, i.place, i.onList]), [
    ['Rice', 'None left', 'Pantry', false],
    ['Black beans', '1 can left', 'Pantry', false],
  ]);
  assert.equal(low.items[0].emoji, '🍚');

  // Before: it's in the list's "Running low at home" part.
  const lowPart = () => shoppingSections(s, T).find(x => x.id === 'pantry');
  assert.deepEqual(lowPart().groups[0].items.map(i => i.key), ['pantry:r', 'pantry:b']);

  assert.equal(addLowToList(s, 'b'), true);
  assert.equal(addLowToList(s, 'b'), false, 'not added twice');
  assert.equal(addLowToList(s, 'nope'), false);
  assert.deepEqual(runningLow(s).items.map(i => i.onList), [false, true]);
  const mine = shoppingSections(s, T).find(x => x.id === 'mine');
  assert.deepEqual(mine.groups[0].items.map(i => i.name), ['Black beans']);
  // ...and it leaves the "Running low at home" part, so it isn't listed twice.
  assert.deepEqual(lowPart().groups[0].items.map(i => i.key), ['pantry:r']);
  addLowToList(s, 'r');
  assert.equal(lowPart().groups.length, 0);
  assert.match(lowPart().note, /already under “Added here”/);
  // The Shopping List page keeps where it came from when it saves.
  assert.equal(loadMine(s).extras[0].src, 'pantry:b');

  const stocked = runningLow(fakeStorage({ 'pantry:v1': json({ items: [{ name: 'Onions', qty: 4 }] }) }));
  assert.deepEqual([stocked.items.length, stocked.total], [0, 1]);
});

test('Next trip: the countdown, what is unpacked and what is not booked', () => {
  const trips = { trips: [
    { id: 'past', name: 'Summer', start: '2026-07-01', end: '2026-07-05' },
    { id: 'later', name: 'Ski week', start: '2027-02-01', end: '2027-02-07' },
    { id: 'nyc', name: 'New York', start: d(12), end: d(15), destination: { label: 'New York, NY' },
      packing: [{ name: 'Socks', qty: 4 }, { name: 'Charger', packed: true }, { name: 'Passport' }],
      itinerary: [
        { title: 'Flight out', kind: 'travel', ref: 'ABC123' },
        { title: 'Flight home', kind: 'travel' },
        { title: 'Hotel', kind: 'stay' },
        { title: 'Museum', kind: 'activity' },
      ] },
    { id: 'undated', name: 'Someday' },
  ] };
  const t = nextTrip(fakeStorage({ 'trip-planner:v1': json(trips) }), T);
  assert.equal(t.trip.id, 'nyc');
  assert.deepEqual([t.phase, t.days, t.nights, t.packed, t.total], ['upcoming', 12, 3, 1, 3]);
  assert.deepEqual(t.unpacked, ['Socks ×4', 'Passport']);
  assert.deepEqual(t.unbooked, ['Flight home', 'Hotel']);
  assert.equal(t.url, 'trip-planner/public/#/trip/nyc');

  // A trip under way comes first.
  trips.trips.push({ id: 'now', name: 'Chicago', start: d(-1), end: d(1) });
  const now = nextTrip(fakeStorage({ 'trip-planner:v1': json(trips) }), T);
  assert.deepEqual([now.trip.id, now.phase, now.days], ['now', 'now', -1]);

  const none = nextTrip(fakeStorage({ 'trip-planner:v1': json({ trips: [trips.trips[0]] }) }), T);
  assert.deepEqual(none, { trip: null, count: 1 });
});

test('Party RSVPs: replies for the next party', () => {
  const parties = { parties: [
    { id: 'old', name: 'Halloween', date: '2026-10-31', guests: [{ name: 'A', rsvp: 'yes' }] },
    { id: 'nodate', name: 'Game night' },
    { id: 'xmas', name: 'Holiday dinner', date: d(4), time: '18:00', hostCount: 2, guests: [
      { name: 'Sam', rsvp: 'yes', adults: 2, kids: 1 },
      { name: 'Jo', rsvp: 'yes' },
      { name: 'Pat', rsvp: 'maybe', adults: 2 },
      { name: 'Lee', rsvp: 'no' },
    ] },
  ] };
  const r = partyRsvps(fakeStorage({ 'party-planner:v1': json(parties) }), T);
  assert.equal(r.party.id, 'xmas');
  assert.deepEqual([r.yes, r.maybe, r.no, r.people, r.days], [2, 1, 1, 6, 4]);
  assert.equal(r.url, 'party-planner/public/#/p/xmas');
  const undatedOnly = partyRsvps(fakeStorage({ 'party-planner:v1': json({ parties: [parties.parties[1]] }) }), T);
  assert.deepEqual([undatedOnly.party.id, undatedOnly.days], ['nodate', null]);
  assert.deepEqual(partyRsvps(fakeStorage({ 'party-planner:v1': json({ parties: [parties.parties[0]] }) }), T), { party: null, count: 1 });
});

test('Quick add to Pantry & Freezer saves what its own box would', () => {
  const s = fakeStorage({ 'pantry:v1': pantry });
  const added = quickAddPantry(s, '2 cans black beans, milk, frozen peas', T);
  assert.deepEqual(added.map(i => [i.name, i.qty, i.unit, i.place]), [
    ['Black beans', 2, 'can', 'pantry'], ['Milk', null, '', 'fridge'], ['Frozen peas', null, '', 'freezer'],
  ]);
  // The tool reads it back as its own, and nothing that was there is lost.
  const back = pantryStore(s).state.items;
  assert.equal(back.length, 7);
  assert.deepEqual(back[0], normalizePantry({ items: [back[0]] }).items[0]);
  assert.equal(back.find(i => i.name === 'Frozen peas').addedOn, T);
  assert.equal(back.find(i => i.name === 'Frozen peas').emoji, '🫛');
  assert.deepEqual(quickAddPantry(s, ' , ', T), []);
  // A new pantry starts from nothing.
  const fresh = fakeStorage();
  quickAddPantry(fresh, 'eggs', T);
  assert.deepEqual(runningLow(fresh).total, 1);
});

test('Quick add to Expiry Tracker: the kind, whose it is and the date', () => {
  assert.equal(guessExpiryKind('Passport'), 'passport');
  assert.equal(guessExpiryKind('Tazire’s driver’s license'), 'license');
  assert.equal(guessExpiryKind('Car registration'), 'registration');
  assert.equal(guessExpiryKind('Auto insurance'), 'car-insurance');
  assert.equal(guessExpiryKind('Sam’s Club'), 'sams');
  assert.equal(guessExpiryKind('Costco'), 'costco');
  assert.equal(guessExpiryKind('TSA PreCheck'), 'tsa-precheck');
  assert.equal(guessExpiryKind('Fishing permit'), 'other');

  const s = fakeStorage();
  const { item, numbersRemoved } = quickAddExpiry(s, 'Passport (Tazire)', '2030-03-01');
  assert.deepEqual([item.kind, item.label, item.person, item.expires, item.lead, item.every], ['passport', 'Passport', 'Tazire', '2030-03-01', 270, 10]);
  assert.equal(numbersRemoved, false);
  const back = expiryStore(s).state.items;
  assert.deepEqual(back, normalizeExpiry({ items: back }).items);
  // ID numbers never get saved.
  const x = quickAddExpiry(s, 'Costco 1234 5678 90', '2027-01-10');
  assert.deepEqual([x.item.kind, x.item.label, x.numbersRemoved], ['costco', 'Costco', true]);
  assert.throws(() => quickAddExpiry(s, 'Passport', ''), /expiry date/);
  // It shows in Coming up once it's close.
  quickAddExpiry(s, 'Car registration', d(3));
  assert.ok(comingUp(s, T).some(i => i.title === 'Car registration expires'));
});

test('Quick add to the Shopping List adds under “Added here”', () => {
  const s = fakeStorage();
  assert.equal(quickAddShopping(s, 'paper towels, AA batteries'), 2);
  assert.equal(quickAddShopping(s, '   '), 0);
  const mine = shoppingSections(s, T).find(x => x.id === 'mine');
  assert.deepEqual(mine.groups[0].items.map(i => i.name), ['paper towels', 'AA batteries']);
  assert.deepEqual(splitLine('2,5 lb flour, milk; eggs'), ['2,5 lb flour', 'milk', 'eggs']);
});

test('each widget says which saved data it reads', () => {
  for (const type of Object.keys(KEYS)) assert.ok(TYPES[type], type);
  assert.ok(KEYS.low.includes('dt-shopping'));
});

test('the new widgets show up once in saved settings from before, and stay off once turned off', () => {
  const all = Object.keys(TYPES);
  assert.deepEqual(defaults().list.map(w => w.type), all);
  const before = normalize({ list: [{ type: 'weather', side: 'left' }] }); // stocks turned off back then
  assert.deepEqual(before.list.map(w => w.type), ['weather', 'budget', 'owe', 'low', 'trip', 'rsvp', 'quick']);
  assert.deepEqual(before.known, all);
  // Turning one off afterwards sticks.
  const off = normalize({ ...before, list: before.list.filter(w => w.type !== 'trip') });
  assert.ok(!off.list.some(w => w.type === 'trip'));
  // New ones go on the side with fewer widgets.
  const sides = normalize({ list: [{ type: 'weather', side: 'left' }, { type: 'stocks', side: 'left' }] }).list;
  assert.deepEqual(sides.slice(2, 4).map(w => w.side), ['right', 'right']);
  assert.equal(normalize({ quick: { target: 'expiry' } }).quick.target, 'expiry');
  assert.equal(normalize({ quick: { target: 'bank' } }).quick.target, 'pantry');
});
