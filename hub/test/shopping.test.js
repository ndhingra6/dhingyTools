import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { shoppingSections, asText, loadMine, saveMine } from '../js/shopping.js';

const T = '2026-12-15'; // a Tuesday
const json = o => JSON.stringify(o);

function storage(extra = {}) {
  return fakeStorage({
    'meal-planner:v1': json({
      recipes: [
        { id: 'chili', name: 'Chili', servings: 4, ingredients: '1 onion\n2 cans beans\n1 lb ground beef' },
        { id: 'soup', name: 'Soup', servings: 2, ingredients: '1 onion\n1 carrot' },
      ],
      plan: { '2026-12-15': [{ recipeId: 'chili', slot: 'dinner' }], '2026-12-17': [{ recipeId: 'soup', slot: 'dinner' }], '2026-12-30': [{ recipeId: 'soup', slot: 'dinner' }] },
      lists: { '2026-12-14': { checked: { carrot: true } } },
    }),
    'gift-planner:v1': json({
      people: [{ id: 'sam', name: 'Sam' }],
      occasions: [{ id: 'x', name: 'Christmas', date: '2026-12-25', recipients: [{ personId: 'sam' }] }],
      gifts: [
        { id: 'g1', personId: 'sam', occasionId: 'x', title: 'Lego set', price: 49.99, status: 'idea', store: 'Target' },
        { id: 'g2', personId: 'sam', occasionId: 'x', title: 'Socks', status: 'bought' },
      ],
    }),
    'home-maint:v1': json({ home: { setUp: true, features: ['forced-air'] }, tasks: [
      { id: 't1', title: 'Replace the HVAC air filter', feature: 'forced-air', every: 3, unit: 'month', nextDue: '2026-12-20' },
      { id: 't2', title: 'Tune up the furnace', feature: 'forced-air', every: 1, unit: 'year', nextDue: '2027-09-01' },
    ], appliances: [{ id: 'a', feature: 'forced-air', name: 'Furnace', filter: '16x25x1' }] }),
    ...extra,
  });
}

test('each tool adds its part of the list', () => {
  const sections = shoppingSections(storage(), T);
  const by = Object.fromEntries(sections.map(s => [s.id, s]));
  const meal = by['meal-planner'].groups.flatMap(g => g.items);
  const onion = meal.find(i => i.name === 'Onion');
  assert.equal(onion.amount, '2'); // one for chili, one for soup; the soup on the 30th is next week
  assert.equal(onion.note, 'Chili, Soup');
  assert.equal(meal.find(i => i.name === 'Carrot').checked, true); // ticked in Meal Planner
  const gifts = by['gift-planner'].groups;
  assert.equal(gifts[0].title, 'Target');
  assert.deepEqual(gifts[0].items.map(i => [i.name, i.amount, i.note]), [['Lego set', '$49.99', 'For Sam · Christmas']]);
  const home = by['home-maint'].groups[0].items;
  assert.equal(home.length, 1);
  assert.equal(home[0].name, '16x25x1');
  assert.match(home[0].note, /Replace the HVAC air filter \(Furnace\)/);
  assert.equal(by.mine.groups[0].items.length, 0);
});

test('ticks and added items are kept by this page', () => {
  const st = storage();
  saveMine({ checked: { 'gift:g1': true, 'mine:1': true }, extras: [{ id: '1', text: 'Paper towels' }, { id: '2', text: '  ' }] }, st);
  assert.equal(loadMine(st).extras.length, 1);
  const sections = shoppingSections(st, T);
  const all = sections.flatMap(s => s.groups.flatMap(g => g.items));
  assert.equal(all.find(i => i.key === 'gift:g1').checked, true);
  assert.equal(all.find(i => i.name === 'Paper towels').checked, true);
  const text = asText(sections);
  assert.match(text, /^Shopping list/);
  assert.match(text, /- Onion \(2\)/);
  assert.doesNotMatch(text, /Lego|Paper towels|Carrot/);
  assert.match(text, /16x25x1/);
});

test('tools never used are left out; broken data too', () => {
  const sections = shoppingSections(fakeStorage({ 'gift-planner:v1': '{oops' }), T);
  assert.deepEqual(sections.map(s => s.id), ['mine']);
});
