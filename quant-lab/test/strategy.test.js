// Multi-leg option positions: breakevens, best and worst case, Greeks and the
// chance of profit, checked against what each strategy is known to do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreset, breakevens, extremes, netDebit, pnlAt, positionGreeks, probabilityOfProfit,
  firstExpiry, strikeStep, roundStrike, curve, priceRange, PRESETS,
} from '../public/js/strategy.js';
import { bsPrice, bsGreeks } from '../public/js/bs.js';
import { normCdf } from '../public/js/math.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b}, got ${a}`);
const M = { spot: 100, rate: 4, div: 0, mult: 100 };

test('strike spacing suits the price', () => {
  assert.equal(strikeStep(20), 0.5);
  assert.equal(strikeStep(100), 2.5);
  assert.equal(strikeStep(450), 25);
  assert.equal(roundStrike(101.2, 2.5), 100);
});

test('every preset builds and premiums are fair prices', () => {
  for (const p of PRESETS) {
    const legs = buildPreset(p.id, M, { days: 30, iv: 25 });
    assert.ok(legs.length >= 1, p.id);
    for (const l of legs) {
      if (l.kind === 'stock') assert.equal(l.premium, 100);
      else near(l.premium, bsPrice({ S: 100, K: l.strike, T: l.days / 365, r: 0.04, q: 0, sigma: 0.25, type: l.kind }), 1e-4);
    }
    // Opened at fair prices, the position is worth nothing today.
    near(pnlAt(legs, 100, M, 0), 0, 0.05, p.id);
  }
});

test('long call: breakeven is strike plus premium, loss capped at the premium, profit unlimited', () => {
  const legs = buildPreset('long-call', M, { days: 45, iv: 30 });
  const c = legs[0].premium;
  const [be] = breakevens(legs, M);
  near(be, 100 + c, 1e-5);
  const x = extremes(legs, M);
  near(x.maxLoss, -c * 100, 1e-6);
  assert.equal(x.maxProfit, Infinity);
  near(netDebit(legs, M), c * 100, 1e-9);
});

test('iron condor: keeps the credit at best, loses the wing width less the credit at worst', () => {
  const legs = buildPreset('iron-condor', M, { days: 30, iv: 25 });
  const credit = -netDebit(legs, M);
  assert.ok(credit > 0);
  const x = extremes(legs, M);
  near(x.maxProfit, credit, 1e-6);
  near(x.maxLoss, -(5 * 100 - credit), 1e-6);
  const be = breakevens(legs, M);
  assert.equal(be.length, 2);
  near(be[0], 95 - credit / 100, 1e-5);
  near(be[1], 105 + credit / 100, 1e-5);
});

test('short strangle has unlimited loss; covered call is capped above', () => {
  assert.equal(extremes(buildPreset('short-strangle', M), M).maxLoss, -Infinity);
  const cc = buildPreset('covered-call', M, { days: 30, iv: 25 });
  const x = extremes(cc, M);
  near(x.maxProfit, (105 - 100 + cc[1].premium) * 100, 1e-6);
  near(x.maxLoss, -(100 - cc[1].premium) * 100, 1e-6);
});

test('calendar spread: the long leg is valued with Black–Scholes at the first expiry', () => {
  const legs = buildPreset('calendar', M, { days: 30, iv: 25 });
  assert.equal(firstExpiry(legs), 30);
  const atStrike = pnlAt(legs, 100, M, 30);
  const longLeft = bsPrice({ S: 100, K: 100, T: 30 / 365, r: 0.04, q: 0, sigma: 0.25, type: 'call' });
  near(atStrike, (longLeft - legs[1].premium + legs[0].premium) * 100, 1e-9);
  const x = extremes(legs, M);
  assert.ok(isFinite(x.maxProfit) && isFinite(x.maxLoss));
});

test('position Greeks add up the legs; stock has delta 1 a share', () => {
  const legs = buildPreset('covered-call', M, { days: 30, iv: 25 });
  const g = positionGreeks(legs, M);
  const call = bsGreeks({ S: 100, K: 105, T: 30 / 365, r: 0.04, q: 0, sigma: 0.25, type: 'call' });
  near(g.delta, 100 - 100 * call.delta, 1e-9);
  near(g.gamma, -100 * call.gamma, 1e-12);
  near(g.theta, -100 * call.theta / 365, 1e-9);
});

test('chance of profit for a long call is the risk-neutral chance of finishing above breakeven', () => {
  const legs = buildPreset('long-call', M, { days: 60, iv: 30 });
  const be = 100 + legs[0].premium, T = 60 / 365, s = 0.3;
  const expected = 1 - normCdf((Math.log(be / 100) - (0.04 - 0.5 * s * s) * T) / (s * Math.sqrt(T)));
  near(probabilityOfProfit(legs, M, 30), expected, 1e-6);
  const ic = buildPreset('iron-condor', M, { days: 30, iv: 25 });
  const p = probabilityOfProfit(ic, M, 25);
  assert.ok(p > 0.5 && p < 0.8, `iron condor usually wins more often than not, got ${p}`);
});

test('the chart range covers the strikes and the curve is sampled evenly', () => {
  const legs = buildPreset('iron-condor', M);
  const r = priceRange(legs, M);
  assert.ok(r.min < 90 && r.max > 110);
  const c = curve(legs, M, { ...r, points: 11 });
  assert.equal(c.length, 11);
  near(c[0].S, r.min, 1e-12);
  near(c[10].S, r.max, 1e-9);
});
