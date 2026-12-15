import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from '../test-support/fake-storage.js';
import { buildIndex, search } from '../js/search.js';

const json = o => JSON.stringify(o);
const st = () => fakeStorage({
  'friend-atlas:friends:v1': json([{ name: 'Priya Shah', occupation: 'Nurse', city: 'Austin', state: 'TX' }]),
  'gift-planner:v1': json({ people: [{ id: 'mom', name: 'Mom', interests: ['gardening', 'tea'] }], occasions: [], gifts: [{ id: 'g', personId: 'mom', title: 'Tea sampler' }] }),
  'subscription-tracker:v1': json({ subs: [{ id: 's', name: 'Netflix', amount: 15, every: 1, unit: 'month', anchor: '2026-12-01' }] }),
  'budget-sleuth:v1': json({ categories: [{ id: 'groceries', name: 'Groceries', emoji: '🛒', kind: 'expense', budget: 400 }], goals: [{ id: 'h', name: 'Holiday', target: 2000 }] }),
  '3dp-cost:v1': json({ prints: [{ id: 'p', name: 'Dragon', date: '2026-12-01' }] }),
  'mkt-pricer:v1': json({ items: [{ id: 'i', name: 'Teak bench', price: 50 }] }),
  'meal-planner:v1': json({ recipes: [{ id: 'r', name: 'Crème brûlée', ingredients: '4 egg yolks\n2 cups cream' }] }),
  'home-maint:v1': json({ tasks: [{ id: 't', title: 'Flush the water heater', every: 1, unit: 'year', nextDue: '2027-01-01' }], appliances: [{ id: 'a', name: 'Furnace', brand: 'Carrier', model: '59SC5', filter: '16x25x1' }] }),
  'vehicle-log:v1': json({ vehicles: [{ id: 'c', name: 'Civic', make: 'Honda', plate: 'ABC123', reminders: [] }], entries: [] }),
  'bill-splitter:v1': json({ people: [{ id: 'p-t', name: 'Tazire', venmo: 'taz' }], entries: [{ id: 'e', type: 'expense', title: 'Costco run', date: '2026-12-12', participants: [{ who: 'p-t' }], items: [{ name: 'Rotisserie chicken', cents: 499, who: ['p-t'] }] }] }),
});

test('finds things in every tool, with links to the right page', () => {
  const index = buildIndex(st());
  const find = q => search(index, q).map(r => [r.tool, r.title, r.href]);
  assert.deepEqual(find('priya')[0], ['Friend Atlas', 'Priya Shah', 'friend-atlas/public/']);
  assert.deepEqual(find('mom')[0], ['Gift Planner', 'Mom', 'gift-planner/public/#/person/mom']);
  assert.deepEqual(find('netflix')[0], ['Subscription Tracker', 'Netflix', 'subscription-tracker/public/#/subscriptions']);
  assert.equal(find('holiday')[0][1], '🎯 Holiday');
  assert.deepEqual(find('dragon')[0], ['3DP Cost Calculator', 'Dragon', '3dp-cost-calculator/public/#/prints']);
  assert.deepEqual(find('civic')[0], ['Vehicle Log', 'Civic', 'vehicle-log/public/#/car/c']);
  assert.equal(find('abc123')[0][1], 'Civic'); // the plate
  assert.equal(find('16x25')[0][1], 'Furnace'); // the filter size
  assert.equal(find('creme')[0][1], 'Crème brûlée'); // accents don't matter
  assert.equal(find('egg yolks')[0][1], 'Crème brûlée'); // ingredients
  assert.deepEqual(find('tazire')[0], ['Bill Splitter', 'Tazire', 'bill-splitter/public/#/person/p-t']);
  assert.equal(find('chicken')[0][1], 'Costco run'); // an item in a split by item
});

test('ranks title matches first and needs every word', () => {
  const index = buildIndex(st());
  const tea = search(index, 'tea').map(r => r.title);
  assert.equal(tea[0], 'Tea sampler'); // starts with it
  assert.ok(tea.includes('Teak bench'));
  assert.ok(tea.includes('Mom')); // interest
  assert.deepEqual(search(index, 'tea bench').map(r => r.title), ['Teak bench']);
  assert.deepEqual(search(index, '   '), []);
  assert.deepEqual(buildIndex(fakeStorage({ 'vehicle-log:v1': '{bad' })), []);
});
