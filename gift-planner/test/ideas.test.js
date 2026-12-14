import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchInterest, suggestionsFor, budgetFit, searchRange, CATEGORIES } from '../public/js/ideas.js';
import { amazonSearchUrl, googleShoppingUrl, localRange, safeUrl, money } from '../public/js/shop.js';

const label = i => matchInterest(i)?.label ?? null;

test('interests match their categories, ignoring case, plurals and punctuation', () => {
  assert.equal(label('Pottery'), 'Pottery');
  assert.equal(label('coffee'), 'Coffee');
  assert.equal(label('Board Games'), 'Board games & puzzles');
  assert.equal(label('Crosswords'), 'Board games & puzzles');
  assert.equal(label('jigsaw'), 'Board games & puzzles');
  assert.equal(label('Trail running'), 'Running');
  assert.equal(label('home brewing'), 'Beer');
  assert.equal(label('Martial arts'), 'Martial arts & boxing');
  assert.equal(label('Dinosaurs'), 'Dinosaurs');
  assert.equal(label('LEGO'), 'Building toys');
  assert.equal(label('Space'), 'Science & space');
  assert.equal(label("Dungeons & Dragons"), 'Board games & puzzles');
  assert.equal(label('Houseplants'), 'Gardening');
});

test('unknown interests get no category', () => {
  assert.equal(label('Taylor Swift'), null);
  assert.equal(label(''), null);
});

test('every category has ideas with sane price ranges', () => {
  for (const c of CATEGORIES) {
    assert.ok(c.ideas.length >= 5, c.label);
    for (const i of c.ideas) assert.ok(i.min > 0 && i.max >= i.min && i.query, `${c.label}: ${i.title}`);
  }
});

test('budget fit and search range', () => {
  assert.equal(budgetFit(20, 40, 50), 'fits');
  assert.equal(budgetFit(20, 80, 50), 'partly');
  assert.equal(budgetFit(60, 80, 50), 'over');
  assert.equal(budgetFit(60, 80, null), 'unknown');
  assert.deepEqual(searchRange(20, 80, 50), [20, 50]);
  assert.deepEqual(searchRange(60, 80, 50), [60, 80]);
});

test('suggestions put ideas in budget first and build ideas for unknown interests', () => {
  const groups = suggestionsFor(['Coffee', 'Taylor Swift'], { budget: 40 });
  assert.equal(groups.length, 2);
  const coffee = groups[0].ideas;
  const firstOver = coffee.findIndex(i => i.fit === 'over');
  assert.ok(firstOver > 0 && coffee.slice(firstOver).every(i => i.fit === 'over'));
  assert.equal(groups[1].generic, true);
  assert.ok(groups[1].ideas.some(i => i.query === 'Taylor Swift book'));
  assert.ok(groups[1].ideas.some(i => i.title === 'Taylor Swift gift set'));
  const lower = suggestionsFor(['knot tying'])[0].ideas;
  assert.ok(lower.some(i => i.title === 'Knot tying starter kit'));
  assert.ok(suggestionsFor(['iPhone'])[0].ideas.some(i => i.title === 'iPhone accessories'));
});

test('suggestions skip ideas already saved and fall back to crowd-pleasers', () => {
  const groups = suggestionsFor(['Coffee'], { exclude: ['burr coffee grinder'] });
  assert.ok(!groups[0].ideas.some(i => i.title === 'Burr coffee grinder'));
  const none = suggestionsFor([]);
  assert.equal(none[0].interest, 'Crowd-pleasers');
});

test('prices convert to the store region', () => {
  assert.deepEqual(localRange([20, 40], 'us'), [20, 40]);
  assert.deepEqual(localRange([20, 40], 'in'), [1700, 3400]);
  assert.match(money(1234, 'uk'), /£1,234/);
});

test('Amazon and Google links carry the query and the price filter', () => {
  const a = new URL(amazonSearchUrl('pour over set', { min: 20, max: 45 }));
  assert.equal(a.hostname, 'www.amazon.com');
  assert.equal(a.searchParams.get('k'), 'pour over set');
  assert.equal(a.searchParams.get('rh'), 'p_36:2000-4500');
  assert.equal(new URL(amazonSearchUrl('x', { region: 'in' })).hostname, 'www.amazon.in');
  assert.equal(new URL(amazonSearchUrl('x')).searchParams.get('rh'), null);
  const g = new URL(googleShoppingUrl('pour over set', { region: 'uk', min: 20, max: 45 }));
  assert.equal(g.hostname, 'www.google.co.uk');
  assert.equal(g.searchParams.get('tbm'), 'shop');
  assert.equal(g.searchParams.get('tbs'), 'mr:1,price:1,ppr_min:20,ppr_max:45');
});

test('safeUrl only lets http(s) links through', () => {
  assert.equal(safeUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('not a url'), '');
});
