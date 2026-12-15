import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildList, takeOffHave } from '../public/js/grocery.js';
import { onHandFrom, onHandFor, lookup, pantryKey, readPantry, PANTRY_KEY } from '../public/js/pantry.js';

const today = '2026-12-15';
const fakeStorage = (data = {}) => ({ getItem: k => (k in data ? data[k] : null) });
const pantry = items => ({ items: items.map((it, i) => ({ id: `p${i}`, place: 'pantry', ...it })) });

test('pantry names match shopping-list keys', () => {
  assert.equal(pantryKey({ name: 'Onions', unit: '' }), 'onion');
  assert.equal(pantryKey({ name: 'Black beans', unit: 'can' }), 'canned black beans');
  assert.equal(pantryKey({ name: 'Chicken breasts', unit: 'lb' }), 'chicken breast');
});

test('used-up and expired food does not count as on hand', () => {
  const map = onHandFrom(pantry([
    { name: 'Milk', qty: 1, unit: 'gallon', place: 'fridge', useBy: '2026-12-20' },
    { name: 'Yogurt', qty: 2, unit: '', place: 'fridge', useBy: '2026-12-10' },
    { name: 'Rice', qty: 0, unit: 'bag' },
    { name: 'Flour', qty: null, unit: '' },
  ]), today);
  assert.deepEqual([...map.keys()].sort(), ['flour', 'milk']);
  assert.equal(map.get('milk').text, '1 gallon in the fridge');
  assert.equal(map.get('flour').some, true);
});

test('what you have is taken off what the recipes need', () => {
  assert.deepEqual(takeOffHave([{ qty: 3, unit: '' }], { amounts: [{ qty: 6, unit: '' }] }), { covered: true, unsure: false, left: [] });
  const part = takeOffHave([{ qty: 4, unit: '' }], { amounts: [{ qty: 1, unit: '' }] });
  assert.equal(part.covered, false);
  assert.deepEqual(part.left, [{ qty: 3, unit: '' }]);
  // 2 cups is less than a gallon
  assert.equal(takeOffHave([{ qty: 2, unit: 'cup' }], { amounts: [{ qty: 1, unit: 'gallon' }] }).covered, true);
  // "some" covers it
  assert.equal(takeOffHave([{ qty: 5, unit: '' }], { amounts: [], some: true }).covered, true);
  // amounts that can't be compared (1 breast vs 2 lb, 2 cups vs 1 bag) stay on the list in full, marked unsure
  assert.deepEqual(takeOffHave([{ qty: 1, unit: '' }], { amounts: [{ qty: 2, unit: 'lb' }] }), { covered: false, unsure: true, left: [{ qty: 1, unit: '' }] });
  assert.equal(takeOffHave([{ qty: 2, unit: 'cup' }], { amounts: [{ qty: 1, unit: 'bag' }] }).unsure, true);
});

test('the shopping list leaves out what Pantry & Freezer has, and buys the rest', () => {
  const recipes = [{ id: 'a', name: 'Chili', servings: 4, ingredients: '3 onions\n2 cans black beans\n1 cup rice\n4 eggs' }];
  const onHand = lookup(onHandFrom(pantry([
    { name: 'Onions', qty: 5, unit: '' },
    { name: 'Black beans', qty: 1, unit: 'can' },
    { name: 'Eggs', qty: 12, unit: '', place: 'fridge' },
  ]), today));
  const meals = [{ recipeId: 'a', servings: 4, date: today }];
  const by = list => Object.fromEntries(list.map(i => [i.key, i]));
  const items = by(buildList({ recipes, meals, onHand }));
  assert.equal(items.onion.have, true);
  assert.equal(items.onion.fromPantry, true);
  assert.equal(items['canned black beans'].have, false);
  assert.equal(items['canned black beans'].pantryShort, true);
  assert.equal(items['canned black beans'].amount, '1 can');
  assert.equal(items.rice.have, false);
  assert.equal(items.rice.inPantry, '');
  // 2 cups of rice can't be compared with 1 bag: still to buy, with a "check" note
  const bag = by(buildList({ recipes, meals, onHand: lookup(onHandFrom(pantry([{ name: 'Rice', qty: 1, unit: 'bag' }]), today)) }));
  assert.equal(bag.rice.have, false);
  assert.equal(bag.rice.fromPantry, false);
  assert.equal(bag.rice.pantryCheck, true);
  assert.equal(bag.rice.amount, '1 cup');
  // "buy it anyway" puts the whole amount back
  const again = by(buildList({ recipes, meals, onHand, marks: { need: { egg: true } } }));
  assert.equal(again.egg.have, false);
  assert.equal(again.egg.amount, '4');
});

test('turned off, or nothing saved, means no pantry lookup', () => {
  const data = { [PANTRY_KEY]: JSON.stringify({ items: [{ id: 'x', name: 'Eggs', qty: 6, place: 'fridge' }] }) };
  assert.equal(readPantry(fakeStorage({ [PANTRY_KEY]: 'not json' })), null);
  assert.equal(onHandFor({}, fakeStorage(), today), null);
  assert.equal(onHandFor({ usePantry: false }, fakeStorage(data), today), null);
  assert.equal(onHandFor({ usePantry: true }, fakeStorage(data), today)('egg').text, '6 in the fridge');
});
