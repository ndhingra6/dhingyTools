import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceOf, readSource, wanted } from '../public/js/links.js';

const memory = init => { const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)])); return { getItem: k => m.get(k) ?? null }; };

test('Home Maintenance: bought project parts and project costs are spending', () => {
  const src = sourceOf('home-maint');
  const data = readSource(src, memory({ 'home-maint:v1': { tasks: [{ id: 't1', title: 'Filter', history: [{ date: '2026-12-02', cost: 20 }] }], projects: [
    { id: 'p1', title: 'Fan', parts: [{ id: 'a', name: 'Ceiling fan', price: 129.99, bought: true, boughtOn: '2026-12-05' }, { id: 'b', name: 'Box', price: 9, qty: 2 }],
      costs: [{ id: 'c', date: '2026-12-06', note: 'Electrician', amount: 80 }] },
  ] } }));
  const w = wanted(src, data, { on: true, since: '2026-12-01', categoryId: 'rent', skip: [] }, '2026-12-15');
  assert.deepEqual(w.map(x => [x.id, x.amount, x.note]).sort(), [
    ['proj:p1:cost:c', 80, 'Fan: Electrician'], ['proj:p1:part:a', 129.99, 'Fan: Ceiling fan'], ['t1:2026-12-02:0', 20, 'Filter'],
  ].sort());
});

test('Home Maintenance: pros’ charges count once, only when not tied to a task or project', () => {
  const src = sourceOf('home-maint');
  const data = readSource(src, memory({ 'home-maint:v1': {
    tasks: [{ id: 't1', title: 'Gutters', history: [{ date: '2026-12-02', cost: 150 }] }],
    pros: [{ id: 'r1', name: 'Ace Plumbing', jobs: [
      { id: 'j1', date: '2026-12-03', what: 'Fixed leak', cost: 95 },
      { id: 'j2', date: '2026-12-02', taskId: 't1', cost: 150 },
      { id: 'j3', date: '2026-12-04', what: 'Quote', cost: 0 },
    ] }],
  } }));
  const w = wanted(src, data, { on: true, since: '2026-12-01', categoryId: 'rent', skip: [] }, '2026-12-15');
  assert.deepEqual(w.map(x => [x.id, x.amount, x.note]).sort(), [
    ['pro:r1:j1', 95, 'Ace Plumbing: Fixed leak'], ['t1:2026-12-02:0', 150, 'Gutters'],
  ].sort());
});
