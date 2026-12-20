// What the lab saves: broken or old data never breaks the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, defaults, load, save, KEY } from '../public/js/store.js';

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), map: m };
}

test('nothing saved gives the defaults', () => {
  assert.deepEqual(normalizeState(null), defaults());
  assert.deepEqual(load(fakeStorage()), defaults());
  assert.deepEqual(load(fakeStorage({ [KEY]: '{not json' })), defaults());
});

test('saved values of the right type are kept; wrong types fall back', () => {
  const s = normalizeState({ pricer: { S: 250, type: 'put', days: 'ten' }, backtest: { params: { sma: { fast: 10, slow: 30 } }, volTarget: { on: true } }, extra: 1 });
  assert.equal(s.pricer.S, 250);
  assert.equal(s.pricer.type, 'put');
  assert.equal(s.pricer.days, 30);
  assert.deepEqual(s.backtest.params, { sma: { fast: 10, slow: 30 } });
  assert.equal(s.backtest.volTarget.on, true);
  assert.equal(s.backtest.volTarget.target, 15);
  assert.equal('extra' in s, false);
});

test('legs are cleaned and a broken price file is dropped', () => {
  const s = normalizeState({
    builder: { legs: [{ kind: 'call', qty: -2, strike: 105, days: 30, iv: 22, premium: 1.5, fixed: 1 }, { kind: 'swap', qty: 0, strike: -5 }, 'junk'] },
    backtest: { csv: { dates: ['2024-01-01'], close: [1, 2] } },
  });
  assert.equal(s.builder.legs.length, 2);
  assert.deepEqual(s.builder.legs[0], { kind: 'call', qty: -2, strike: 105, days: 30, iv: 22, premium: 1.5, fixed: true });
  assert.deepEqual(s.builder.legs[1], { kind: 'call', qty: 1, strike: 100, days: 30, iv: 25, premium: 0, fixed: false });
  assert.equal(s.backtest.csv, null);
});

test('save writes JSON that load reads back', () => {
  const st = fakeStorage();
  const state = defaults();
  state.hedge.implied = 31;
  assert.equal(save(state, st, true), true);
  assert.equal(load(st).hedge.implied, 31);
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(save(state, full, true), false);
});
