import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestFill, fillOrder, nextChoice, shuffle } from '../public/js/fill.js';

// A repeatable "random" sequence
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pool = ['a', 'b', 'c', 'd'].map(id => ({ id }));
const days = ['d1', 'd2', 'd3'];

test('shuffle keeps every item', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], seeded(3)).sort(), [1, 2, 3, 4, 5]);
});

test('no repeats while the pool lasts, and recent recipes come last', () => {
  const recent = new Map([['a', '2026-12-10'], ['b', '2026-12-12']]);
  for (let s = 1; s < 20; s++) {
    const picks = suggestFill({ days, pool, recent, rand: seeded(s) });
    assert.equal(picks.length, 3);
    assert.equal(new Set(picks.map(p => p.recipeId)).size, 3);
    // c and d haven't been had recently, so they come first; then a (older) before b
    assert.deepEqual(picks.slice(0, 2).map(p => p.recipeId).sort(), ['c', 'd']);
    assert.equal(picks[2].recipeId, 'a');
  }
});

test('repeats only once the pool runs out', () => {
  const picks = suggestFill({ days: ['1', '2', '3', '4', '5'], pool: pool.slice(0, 2), rand: seeded(5) });
  assert.equal(picks[0].recipeId, picks[2].recipeId);
  assert.notEqual(picks[0].recipeId, picks[1].recipeId);
  assert.deepEqual(suggestFill({ days, pool: [] }), []);
});

test('swapping one pick skips recipes already picked', () => {
  const order = fillOrder(pool, new Map(), seeded(2));
  const picked = order.slice(0, 2).map(r => r.id);
  const next = nextChoice(order, picked, picked[0]);
  assert.ok(!picked.includes(next));
});
