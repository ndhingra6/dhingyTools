// Pantry & Freezer on the home page: Coming up, the Shopping List, backups and search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { comingUp, addDays } from '../js/upnext.js';
import { shoppingSections } from '../js/shopping.js';
import { describe } from '../js/backup.js';
import { buildIndex, search } from '../js/search.js';

const T = '2026-12-15';
const d = n => addDays(T, n);
const json = o => JSON.stringify(o);
const pantry = json({ items: [
  { id: 'm', name: 'Milk', place: 'fridge', qty: 1, unit: 'gallon', useBy: d(1) },
  { id: 'y', name: 'Yogurt', place: 'fridge', qty: 2, useBy: d(-2) },
  { id: 'p', name: 'Peas', place: 'freezer', qty: 1, unit: 'bag', useBy: d(60) },
  { id: 'o', name: 'Onions', place: 'pantry', qty: 5 },
  { id: 'r', name: 'Rice', place: 'pantry', qty: 0, unit: 'bag' },
  { id: 'b', name: 'Black beans', place: 'pantry', qty: 1, unit: 'can', lowAt: 2 },
] });
const meals = json({
  recipes: [{ id: 'chili', name: 'Chili', servings: 4, ingredients: '2 onions\n3 cans black beans\n1 cup rice' }],
  plan: { [T]: [{ recipeId: 'chili', slot: 'dinner', servings: 4 }] },
});

test('Coming up flags food to use soon and food past its date', () => {
  const items = comingUp(fakeStorage({ 'pantry:v1': pantry }), T).filter(x => x.source.id === 'pantry');
  assert.deepEqual(items.map(x => [x.level, x.title]), [
    ['late', 'Yogurt is past its use-by date'],
    ['soon', 'Use up Milk'],
  ]);
  assert.equal(items[1].detail, 'In the fridge');
});

test('the Shopping List leaves out what you have and lists what is running low', () => {
  const sections = shoppingSections(fakeStorage({ 'pantry:v1': pantry, 'meal-planner:v1': meals }), T);
  const groceries = sections.find(s => s.id === 'meal-planner').groups.flatMap(g => g.items);
  const names = groceries.map(i => i.name);
  assert.ok(!names.includes('onions') && !names.includes('Onions'), 'onions are on hand');
  const beans = groceries.find(i => /black beans/i.test(i.name));
  assert.equal(beans.amount, '2 cans');
  assert.match(beans.note, /you have 1 can in the pantry/);
  assert.ok(groceries.some(i => /rice/i.test(i.name)), 'rice is used up, so it is bought');
  const low = sections.find(s => s.id === 'pantry');
  assert.deepEqual(low.groups[0].items.map(i => [i.name, i.note]), [
    ['🍚 Rice', 'None left (pantry)'],
    ['🫘 Black beans', '1 can left (pantry)'],
  ]);
});

test('turning the pantry off in Meal Planner puts everything back on the list', () => {
  const off = JSON.parse(meals);
  off.settings = { usePantry: false };
  const sections = shoppingSections(fakeStorage({ 'pantry:v1': pantry, 'meal-planner:v1': json(off) }), T);
  const names = sections.find(s => s.id === 'meal-planner').groups.flatMap(g => g.items).map(i => i.name.toLowerCase());
  assert.ok(names.some(n => n.includes('onion')));
});

test('backups and search include Pantry & Freezer', () => {
  const info = describe({ 'pantry:v1': pantry, 'pantry:mode': 'dark' });
  assert.equal(info[0].app.id, 'pantry');
  assert.equal(info[0].summary, '6 things');
  const hits = search(buildIndex(fakeStorage({ 'pantry:v1': pantry })), 'milk');
  assert.equal(hits[0].tool, 'Pantry & Freezer');
  assert.equal(hits[0].href, 'pantry/public/#/');
});
