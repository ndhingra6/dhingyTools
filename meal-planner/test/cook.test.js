import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cookFromPantry, unusedSoon } from '../public/js/cook.js';
import { stockFrom } from '../public/js/pantry.js';

const today = '2026-12-15';
const pantry = items => ({ items: items.map((it, i) => ({ id: `p${i}`, place: 'pantry', ...it })) });
const recipe = (name, ingredients, extra = {}) => ({ id: name, name, ingredients: ingredients.join('\n'), favorite: false, ...extra });

const stock = stockFrom(pantry([
  { name: 'Spinach', qty: 1, unit: 'bag', place: 'fridge', useBy: '2026-12-16' },
  { name: 'Chicken breasts', qty: 2, unit: 'lb', place: 'freezer' },
  { name: 'Black beans', qty: 2, unit: 'can' },
  { name: 'Rice', qty: null, unit: '' },
  { name: 'Yogurt', qty: 1, unit: '', place: 'fridge', useBy: '2026-12-10' },
  { name: 'Tortillas', qty: 0, unit: '' },
]), today);

test('stock knows what to use soon, and leaves out used-up and expired food', () => {
  assert.deepEqual([...stock.keys()].sort(), ['canned black beans', 'chicken breast', 'rice', 'spinach']);
  assert.equal(stock.get('spinach').soon, true);
  assert.equal(stock.get('spinach').useBy, '2026-12-16');
  assert.equal(stock.get('spinach').when, 'Use by tomorrow');
  assert.equal(stock.get('rice').soon, false);
});

test('recipes using food to eat soon come first, then the fewest things to buy', () => {
  const recipes = [
    recipe('Bean bowl', ['2 cans black beans', '1 cup rice', 'Salt to taste']),
    recipe('Spinach chicken', ['1 lb chicken breasts', '4 cups spinach', '1 lemon', '2 cloves garlic']),
    recipe('Tacos', ['8 tortillas', '1 lb ground beef']),
    recipe('Chicken and rice', ['1 lb chicken breast', '1 cup rice', '1 onion']),
  ];
  const out = cookFromPantry(recipes, stock, { staples: ['salt', 'pepper', 'water'] });
  assert.deepEqual(out.map(s => s.recipe.name), ['Spinach chicken', 'Bean bowl', 'Chicken and rice']);
  assert.deepEqual(out[0].soon.map(x => x.key), ['spinach']);
  assert.equal(out[0].firstUse, '2026-12-16');
  assert.deepEqual(out[0].need.map(x => x.key).sort(), ['garlic', 'lemon']);
  // Salt is a staple, so the bean bowl needs nothing
  assert.equal(out[1].need.length, 0);
  // Canned or not, beans match
  assert.equal(cookFromPantry([recipe('Beans', ['1 lb black beans'])], stock).length, 1);
});

test('no pantry food, no suggestions; leftover use-soon food is listed', () => {
  assert.deepEqual(cookFromPantry([recipe('A', ['1 egg'])], new Map()), []);
  const out = cookFromPantry([recipe('Rice', ['1 cup rice'])], stock);
  assert.deepEqual(unusedSoon(stock, out).map(x => x.name), ['Spinach']);
  assert.deepEqual(unusedSoon(stock, cookFromPantry([recipe('S', ['spinach'])], stock)), []);
});
