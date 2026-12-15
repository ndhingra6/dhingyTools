import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sellLink, readPrefill } from '../public/js/prefill.js';

test('a link from another tool round-trips', () => {
  const link = sellLink('../../marketplace-pricer/public/', { name: 'Dragon & castle', category: 'collectibles', condition: 'new', price: 24, floor: 8.456, description: '3D printed in PLA.', from: '3DP Cost Calculator', paid: null });
  assert.ok(link.startsWith('../../marketplace-pricer/public/#/new?'));
  const got = readPrefill(link.slice(link.indexOf('#')));
  assert.deepEqual(got, { name: 'Dragon & castle', category: 'collectibles', condition: 'new', price: 24, floor: 8.46, paid: null, years: null, description: '3D printed in PLA.', from: '3DP Cost Calculator' });
});

test('bad or missing details are cleaned', () => {
  assert.equal(readPrefill('#/'), null);
  assert.equal(readPrefill('#/new?category=furniture'), null); // no name
  const got = readPrefill('#/new?name=%20Desk%20&category=spaceship&condition=mint&price=-5&years=500');
  assert.equal(got.name, 'Desk');
  assert.equal(got.category, 'other');
  assert.equal(got.condition, 'good');
  assert.equal(got.price, null);
  assert.equal(got.years, null);
});
