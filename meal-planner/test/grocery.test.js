import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildList, groupByAisle, listAsText, scaleOf, toBuy } from '../public/js/grocery.js';
import { DEFAULT_AISLES } from '../public/js/ingredients.js';

const recipes = [
  { id: 'a', name: 'Chili', servings: 4, ingredients: '1 onion, chopped\n2 cloves garlic\n1 can black beans\n1 tbsp olive oil\nSalt to taste' },
  { id: 'b', name: 'Pasta', servings: 2, ingredients: '1 large onion\n1 clove garlic\n2 tbsp olive oil\n200 g spaghetti' },
];

test('scaling to planned servings', () => {
  assert.equal(scaleOf({ servings: 2 }, { servings: 4 }), 0.5);
  assert.equal(scaleOf({ servings: null }, { servings: 4 }), 1);
});

test('the same ingredient adds up across recipes, scaled', () => {
  const items = buildList({ recipes, meals: [{ recipeId: 'a', servings: 4, date: '2026-12-14' }, { recipeId: 'b', servings: 4, date: '2026-12-15' }], settings: { staples: ['salt'] } });
  const by = Object.fromEntries(items.map(i => [i.key, i]));
  assert.equal(by.onion.amount, '3');
  assert.equal(by.garlic.amount, '4 cloves');
  assert.equal(by['olive oil'].amount, '5 tbsp'); // same unit stays as typed
  assert.equal(by.spaghetti.amount, '400 g');
  assert.equal(by.onion.uses.length, 2);
  assert.equal(by.salt.staple, true);
  assert.equal(by.onion.aisle, 'produce');
});

test('counted things round up to what you can buy', () => {
  assert.deepEqual(toBuy([{ qty: 0.5, unit: '' }]), { amounts: [{ qty: 1, unit: '' }], needed: '½' });
  assert.deepEqual(toBuy([{ qty: 2.5, unit: 'clove' }]).amounts, [{ qty: 3, unit: 'clove' }]);
  assert.equal(toBuy([{ qty: 0.5, unit: 'cup' }]).needed, '');
  const items = buildList({ recipes, meals: [{ recipeId: 'a', servings: 2, date: '2026-12-14' }] });
  const onion = items.find(i => i.key === 'onion');
  assert.equal(onion.amount, '1');
  assert.equal(onion.needed, '½');
});

test('typed-in extras, aisle overrides, ticks and things you have', () => {
  const items = buildList({
    recipes, meals: [{ recipeId: 'a', servings: 4, date: '2026-12-14' }],
    extras: [{ id: 'x', text: '2 onions' }, { id: 'y', text: 'paper towels' }],
    settings: { aisleFor: { 'canned black beans': 'international' } },
    marks: { checked: { garlic: true }, have: { 'olive oil': true } },
  });
  const by = Object.fromEntries(items.map(i => [i.key, i]));
  assert.equal(by.onion.amount, '3');
  assert.deepEqual(by.onion.extraIds, ['x']);
  assert.equal(by['canned black beans'].aisle, 'international');
  const { groups, pantry } = groupByAisle(items, DEFAULT_AISLES);
  assert.deepEqual(pantry.map(i => i.key), ['olive oil']);
  const produce = groups.find(g => g.aisle.id === 'produce');
  assert.equal(produce.items.at(-1).key, 'garlic'); // ticked items sink
  assert.equal(groups[0].aisle.id, 'produce');
  const text = listAsText({ groups }, 'List');
  assert.match(text, /FRUIT & VEG\n☐ Onion – 3/);
  assert.doesNotMatch(text, /Garlic/);
  assert.match(text, /☐ Paper towels/);
});
