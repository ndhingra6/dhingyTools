import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saleData, encodeSale, decodeSale, cleanSale, saleLink } from '../public/js/sharecode.js';
import { renderSale, saleDocument } from '../public/js/salepage.js';
import { normalizeState } from '../public/js/store.js';

const state = normalizeState({
  settings: { pageTitle: 'Moving sale', pageNote: 'Text me', currency: 'USD' },
  items: [
    { name: 'Sofa <b>', price: 120, category: 'furniture', condition: 'good', description: 'Grey "L" shape' },
    { name: 'Hidden', price: 5, onPage: false },
    { name: 'Kettle', price: 10, status: 'pending' },
    { name: 'Old TV', price: 50, status: 'sold', soldPrice: 40 },
  ],
});

test('the page shows items marked for it, and sold ones only when asked', () => {
  assert.deepEqual(saleData(state).i.map(i => i.n), ['Sofa <b>', 'Kettle']);
  const withSold = { ...state, settings: { ...state.settings, pageShowSold: true } };
  const d = saleData(withSold);
  assert.deepEqual(d.i.map(i => [i.n, i.s || '']), [['Sofa <b>', ''], ['Kettle', 'pending'], ['Old TV', 'sold']]);
  assert.equal(d.i[2].p, null); // sold prices stay private
});

test('the link round-trips through compression', async () => {
  const data = saleData(state);
  const code = await encodeSale(data);
  assert.match(code, /^1\.[A-Za-z0-9_-]+$/);
  const back = await decodeSale(code);
  assert.equal(back.t, 'Moving sale');
  assert.deepEqual(back.i.map(i => [i.n, i.p, i.q]), [['Sofa <b>', 120, 'good'], ['Kettle', 10, 'good']]);
  const url = await saleLink(state, 'https://example.github.io/dhingyTools/marketplace-pricer/public/');
  assert.ok(url.startsWith('https://example.github.io/dhingyTools/marketplace-pricer/public/share.html#1.'));
});

test('a damaged link is reported, not shown half-broken', async () => {
  const code = await encodeSale(saleData(state));
  await assert.rejects(decodeSale(code.slice(0, 20)));
  await assert.rejects(decodeSale(''), /no sale list/);
});

test('hand-edited data is cleaned', () => {
  const c = cleanSale({ t: 5, c: 'lol', i: [{ n: 'x', p: -3, k: 'nope', f: 'https://evil.example/x.png' }] });
  assert.equal(c.t, 'Things for sale');
  assert.equal(c.c, 'USD');
  assert.deepEqual(c.i[0], { n: 'x', p: null, k: 'other', q: '', d: '', s: '', f: '' });
});

test('the page escapes every bit of text', () => {
  const html = renderSale(cleanSale(saleData(state)));
  assert.ok(html.includes('Sofa &lt;b&gt;'));
  assert.ok(html.includes('Grey &quot;L&quot; shape'));
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('Pending'));
  assert.ok(html.includes('2 items for sale'));
  const doc = saleDocument(cleanSale(saleData(state)));
  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('<title>Moving sale</title>'));
});
