import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRecipe, plain, isoMinutes, textMinutes, fromBookmark, bookmarklet } from '../public/js/importer.js';

const page = `<!doctype html><html><head><title>Best Lentil Soup | Some Blog</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},
{"@type":["Recipe"],"name":"Best Lentil Soup &amp; Bread","recipeYield":["4","4 bowls"],"totalTime":"PT1H5M",
"recipeCategory":"Soup","keywords":"lentils, easy, a-very-long-keyword-that-is-not-a-tag-really",
"recipeIngredient":["1 cup red lentils","2 carrots, diced","1 &frac12; tsp cumin"],
"recipeInstructions":[{"@type":"HowToSection","name":"Soup","itemListElement":[{"@type":"HowToStep","text":"Rinse the lentils."},{"@type":"HowToStep","text":"Simmer &lt;b&gt;30&lt;/b&gt; minutes."}]}],
"url":"https://example.com/lentil-soup"}]}</script></head><body><h1>Best Lentil Soup</h1></body></html>`;

test('reading a page with recipe data', () => {
  const r = readRecipe(page);
  assert.equal(r.name, 'Best Lentil Soup & Bread');
  assert.equal(r.servings, 4);
  assert.equal(r.minutes, 65);
  assert.deepEqual(r.tags, ['Soup', 'lentils', 'easy']);
  assert.equal(r.ingredients, '1 cup red lentils\n2 carrots, diced\n1 ½ tsp cumin');
  assert.equal(r.steps, 'Soup:\nRinse the lentils.\nSimmer 30 minutes.');
  assert.equal(r.url, 'https://example.com/lentil-soup');
});

test('reading pasted page text by its headings', () => {
  const text = `Grandma's Pancakes - My Food Blog
Jump to Recipe
Prep 10 mins Total Time: 25 mins
Servings: 6
Ingredients
▢ 2 cups flour
▢ 2 eggs
▢ 1 ½ cups milk
Instructions
1. Whisk everything together.
2. Fry in a hot pan.
Notes
Freeze leftovers.`;
  const r = readRecipe(text);
  assert.equal(r.name, 'Grandma\'s Pancakes');
  assert.equal(r.servings, 6);
  assert.equal(r.minutes, 25);
  assert.equal(r.ingredients, '2 cups flour\n2 eggs\n1 ½ cups milk');
  assert.equal(r.steps, 'Whisk everything together.\nFry in a hot pan.');
  assert.equal(readRecipe('just some words'), null);
  assert.equal(readRecipe(''), null);
});

test('reading HTML that has no recipe data falls back to its text', () => {
  const html = '<html><head><title>Toast</title></head><body><h2>Ingredients</h2><ul><li>2 slices bread</li><li>1 tbsp butter</li></ul><h2>Method</h2><p>Toast it.</p></body></html>';
  const r = readRecipe(html);
  assert.equal(r.name, 'Toast');
  assert.equal(r.ingredients, '2 slices bread\n1 tbsp butter');
  assert.equal(r.steps, 'Toast it.');
});

test('times and text', () => {
  assert.equal(isoMinutes('PT45M'), 45);
  assert.equal(isoMinutes('P0DT1H'), 60);
  assert.equal(isoMinutes('nope'), null);
  assert.equal(textMinutes('1 hr 20 mins'), 80);
  assert.equal(plain('A &amp; B<br>C &#8211; D'), 'A & B\nC – D');
});

test('the bookmark sends the recipe data back', () => {
  const ld = page.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
  const sent = encodeURIComponent(JSON.stringify({ u: 'https://example.com/x', t: 'X', j: [ld] }));
  assert.equal(fromBookmark(sent).name, 'Best Lentil Soup & Bread');
  const text = encodeURIComponent(JSON.stringify({ u: 'https://example.com/y', t: 'Toast', j: [], x: 'Ingredients\n2 slices bread\nMethod\nToast it.' }));
  assert.equal(fromBookmark(text).ingredients, '2 slices bread');
  assert.equal(fromBookmark('%%%'), null);
  const b = bookmarklet('https://site.test/meal-planner/public/');
  assert.match(b, /^javascript:/);
  assert.doesNotThrow(() => new Function(decodeURIComponent(b.slice(11))));
});
