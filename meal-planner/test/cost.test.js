import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costOf, recipeCost, mealsCost, itemCost, normalizePrice } from '../public/js/cost.js';
import { STARTER_RECIPES, STARTER_PRICES } from '../public/js/starter.js';
import { parseLines } from '../public/js/ingredients.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≈ ${b}`);

test('costing an amount against a price', () => {
  close(costOf(8, 'oz', { price: 4, qty: 1, unit: 'lb' }), 2);
  close(costOf(250, 'g', { price: 4, qty: 1, unit: 'kg' }), 1);
  close(costOf(2, 'tbsp', { price: 10, qty: 500, unit: 'ml' }), 0.59);
  close(costOf(3, '', { price: 3, qty: 12, unit: 'dozen' }), 0.0625);
  close(costOf(6, '', { price: 3, qty: 1, unit: 'dozen' }), 1.5);
  close(costOf(2, 'can', { price: 1.1, qty: 1, unit: 'can' }), 2.2);
  assert.equal(costOf(2, 'cup', { price: 4, qty: 1, unit: 'lb' }), null); // volume vs weight
  assert.equal(costOf(2, 'clove', { price: 1, qty: 1, unit: 'head' }), null);
  assert.equal(costOf(null, 'cup', { price: 4, qty: 1, unit: 'cup' }), null);
  assert.equal(costOf(1, '', null), null);
});

test('prices are cleaned up', () => {
  assert.deepEqual(normalizePrice({ price: '3.499', qty: 0, unit: 'pounds' }), { price: 3.5, qty: 1, unit: '' });
  assert.equal(normalizePrice({ price: -1 }), null);
});

test('a recipe costs what it uses, scaled, and says what is missing', () => {
  const r = { servings: 4, ingredients: '1 lb chicken\n2 tbsp olive oil\n1 onion\nSalt to taste\n2 cups rice' };
  const prices = { chicken: { price: 4, qty: 1, unit: 'lb' }, 'olive oil': { price: 10, qty: 500, unit: 'ml' }, onion: { price: 1, qty: 1, unit: '' }, rice: { price: 2, qty: 1, unit: 'lb' } };
  const c = recipeCost(r, prices);
  close(c.total, 4 + 0.59 + 1);
  close(c.perServing, (4 + 0.59 + 1) / 4);
  assert.equal(c.priced, 3);
  assert.deepEqual(c.missing.map(m => [m.key, m.reason]), [['rice', 'unit']]);
  close(recipeCost(r, prices, 2).total, (4 + 0.59 + 1) / 2);
});

test('a week of meals adds up by day', () => {
  const recipes = [{ id: 'a', servings: 2, ingredients: '1 onion' }, { id: 'b', servings: 1, ingredients: '1 can beans' }];
  const prices = { onion: { price: 1, qty: 1, unit: '' } };
  const w = mealsCost([{ recipeId: 'a', servings: 4, date: 'd1' }, { recipeId: 'b', date: 'd1' }, { recipeId: 'gone', date: 'd2' }, { note: 'Out', date: 'd2' }], recipes, prices);
  close(w.total, 2);
  assert.equal(w.meals, 2);
  assert.equal(w.costed, 1);
  close(w.byDate.d1, 2);
});

test('a shopping-list item, and the sample recipes are all priced', () => {
  close(itemCost({ key: 'onion', amounts: [{ qty: 3, unit: '' }] }, { onion: { price: 1, qty: 1, unit: '' } }), 3);
  assert.equal(itemCost({ key: 'onion', amounts: [{ qty: 3, unit: '' }, { qty: 1, unit: 'cup' }] }, { onion: { price: 1, qty: 1, unit: '' } }), null);
  for (const r of STARTER_RECIPES) {
    const c = recipeCost(r, STARTER_PRICES);
    assert.deepEqual(c.missing, [], r.name);
    assert.ok(c.perServing > 0.3 && c.perServing < 6, `${r.name}: ${c.perServing}`);
  }
  assert.ok(parseLines(STARTER_RECIPES[0].ingredients).length > 5);
});
