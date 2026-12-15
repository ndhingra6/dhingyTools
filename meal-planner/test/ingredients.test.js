import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine, parseLines, readNumber, formatQty, formatAmount, sumAmounts, guessAisle, nameKey, singular } from '../public/js/ingredients.js';

const read = l => { const p = parseLine(l); return [p.qty, p.unit, p.name, p.note]; };

test('numbers the way recipes write them', () => {
  assert.equal(readNumber('1 1/2'), 1.5);
  assert.equal(readNumber('1½'), 1.5);
  assert.equal(readNumber('3/4'), 0.75);
  assert.equal(readNumber('0,5'), 0.5);
  assert.ok(Number.isNaN(readNumber('abc')));
  assert.equal(formatQty(1.5), '1½');
  assert.equal(formatQty(1 / 3), '⅓');
  assert.equal(formatQty(2), '2');
  assert.equal(formatQty(2.29), '2.3');
  assert.equal(formatQty(0.625), '⅝');
});

test('reading ingredient lines', () => {
  assert.deepEqual(read('1 1/2 cups flour, sifted'), [1.5, 'cup', 'flour', 'sifted']);
  assert.deepEqual(read('2 (14 oz) cans diced tomatoes'), [2, 'can', 'diced tomatoes', '14 oz']);
  assert.deepEqual(read('Salt to taste'), [null, '', 'Salt', 'to taste']);
  assert.deepEqual(read('2-3 cloves garlic, minced'), [3, 'clove', 'garlic', 'minced']);
  assert.deepEqual(read('3 large eggs'), [3, '', 'eggs', '']);
  assert.deepEqual(read('a pinch of salt'), [1, 'pinch', 'salt', '']);
  assert.deepEqual(read('200g spaghetti'), [200, 'g', 'spaghetti', '']);
  assert.deepEqual(read('2 T butter'), [2, 'tbsp', 'butter', '']);
  assert.deepEqual(read('2 t salt'), [2, 'tsp', 'salt', '']);
  assert.deepEqual(read('1 dozen eggs'), [12, '', 'eggs', '']);
  assert.deepEqual(read('Juice of 2 limes'), [2, '', 'limes', 'juice']);
  assert.deepEqual(read('- 1 cup milk'), [1, 'cup', 'milk', '']);
  assert.deepEqual(read('a little oil'), [null, '', 'a little oil', '']);
  assert.deepEqual(read('8 fl oz cream'), [8, 'fl oz', 'cream', '']);
});

test('names match across recipes', () => {
  assert.equal(nameKey('Tomatoes'), 'tomato');
  assert.equal(nameKey('large eggs'), 'egg');
  assert.equal(nameKey('finely chopped red onions'), 'red onion');
  assert.equal(singular('berries'), 'berry');
  assert.equal(singular('oats'), 'oats');
  assert.equal(nameKey('Chickpeas'), 'chickpeas');
  assert.equal(parseLine('1 can tomatoes').key, 'canned tomato');
  assert.equal(parseLine('Freshly ground black pepper').key, 'black pepper');
  assert.deepEqual(parseLines('Salt and pepper\nFor the sauce:\n\n1 cup rice').map(p => p.key), ['salt', 'pepper', 'rice']);
});

test('adding amounts up', () => {
  const v = sumAmounts([{ qty: 0.5, unit: 'cup' }, { qty: 2, unit: 'tbsp' }]);
  assert.equal(formatAmount(v.amounts[0].qty, v.amounts[0].unit), '⅝ cup');
  const w = sumAmounts([{ qty: 1, unit: 'lb' }, { qty: 200, unit: 'g' }]);
  assert.equal(w.amounts[0].unit, 'lb');
  assert.ok(Math.abs(w.amounts[0].qty - 1.44) < 0.01);
  const m = sumAmounts([{ qty: 300, unit: 'g' }, { qty: 0.5, unit: 'kg' }, { qty: 1, unit: 'oz' }]);
  assert.equal(formatAmount(m.amounts[0].qty, m.amounts[0].unit), '828 g');
  const c = sumAmounts([{ qty: 2, unit: 'clove' }, { qty: 3, unit: 'clove' }, { qty: 1, unit: '' }, { qty: null, unit: '' }]);
  assert.deepEqual(c.amounts, [{ qty: 5, unit: 'clove' }, { qty: 1, unit: '' }]);
  assert.equal(c.unmeasured, true);
  const same = sumAmounts([{ qty: 1, unit: 'tbsp' }, { qty: 2, unit: 'tbsp' }]);
  assert.deepEqual(same.amounts, [{ qty: 3, unit: 'tbsp' }]);
  assert.equal(formatAmount(2, 'can'), '2 cans');
  assert.equal(formatAmount(1, 'bunch'), '1 bunch');
  assert.equal(formatAmount(2, 'cup'), '2 cups');
  assert.equal(formatAmount(2, 'tbsp'), '2 tbsp');
});

test('guessing aisles', () => {
  const cases = {
    'chicken broth': 'canned', chicken: 'meat', 'chicken thighs': 'meat', 'garlic powder': 'spices', garlic: 'produce',
    'diced tomatoes': 'canned', tomatoes: 'produce', 'frozen peas': 'frozen', 'olive oil': 'condiments', 'rolled oats': 'breakfast',
    'Greek yogurt': 'dairy', eggs: 'dairy', spaghetti: 'pasta', 'ground cumin': 'spices', 'ground beef': 'meat', 'dried oregano': 'spices',
    'baby spinach': 'produce', 'corn tortillas': 'bakery', flour: 'baking', 'paper towels': 'household', 'mystery thing': 'other',
  };
  for (const [name, aisle] of Object.entries(cases)) assert.equal(guessAisle(name), aisle, name);
  assert.equal(guessAisle('coconut milk', 'can'), 'canned');
});
