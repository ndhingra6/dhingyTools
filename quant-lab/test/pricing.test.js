// Black–Scholes, the binomial tree and Monte Carlo, checked against textbook
// values (Hull, "Options, Futures, and Other Derivatives"), against each
// other, and against finite differences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normCdf, normInv, createRng } from '../public/js/math.js';
import { bsPrice, bsGreeks, impliedVol, parityGap, priceBounds, scaled } from '../public/js/bs.js';
import { crr, convergence } from '../public/js/binomial.js';
import { mcEuropean, mcAsian, geometricAsian, mcBarrier } from '../public/js/montecarlo.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b}, got ${a} (tol ${tol})`);
const ATM = { S: 100, K: 100, T: 1, r: 0.05, q: 0, sigma: 0.2 };

test('normal CDF and its inverse are accurate to many digits', () => {
  near(normCdf(0), 0.5, 1e-15);
  near(normCdf(1.96), 0.9750021048517795, 1e-14);
  near(normCdf(-3), 0.0013498980316301, 1e-15);
  near(normCdf(8), 1, 1e-15);
  for (const p of [1e-10, 0.001, 0.025, 0.3, 0.5, 0.8, 0.975, 0.999999]) near(normCdf(normInv(p)), p, 1e-13 * Math.max(1, p * 100));
  near(normInv(0.975), 1.959963984540054, 1e-12);
});

test('the seeded generator repeats exactly and gives standard normals', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 5; i++) assert.equal(a.normal(), b.normal());
  const r = createRng('stats');
  let s = 0, s2 = 0;
  const n = 200000;
  for (let i = 0; i < n; i++) { const z = r.normal(); s += z; s2 += z * z; }
  near(s / n, 0, 0.01);
  near(s2 / n, 1, 0.01);
});

test('Black–Scholes matches the textbook prices', () => {
  near(bsPrice({ ...ATM, type: 'call' }), 10.4506, 1e-4);
  near(bsPrice({ ...ATM, type: 'put' }), 5.5735, 1e-4);
  // Hull's S 42, K 40, r 10%, sigma 20%, six-month example.
  const h = { S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 };
  near(bsPrice({ ...h, type: 'call' }), 4.76, 0.005);
  near(bsPrice({ ...h, type: 'put' }), 0.81, 0.005);
});

test('Greeks match the textbook and finite differences, with dividends', () => {
  const g = bsGreeks({ ...ATM, type: 'call' });
  near(g.delta, 0.6368, 1e-4);
  near(g.gamma, 0.018762, 1e-6);
  near(g.vega, 37.524, 1e-3);
  near(g.theta, -6.414, 1e-3);
  near(g.rho, 53.232, 1e-3);
  for (const type of ['call', 'put']) {
    const o = { S: 95, K: 105, T: 0.75, r: 0.03, q: 0.02, sigma: 0.3, type };
    const x = bsGreeks(o), h = 1e-4;
    const p = over => bsPrice({ ...o, ...over });
    near(x.delta, (p({ S: o.S + h }) - p({ S: o.S - h })) / (2 * h), 1e-6, `${type} delta`);
    near(x.gamma, (p({ S: o.S + 0.01 }) - 2 * p({}) + p({ S: o.S - 0.01 })) / 1e-4, 1e-5, `${type} gamma`);
    near(x.vega, (p({ sigma: o.sigma + h }) - p({ sigma: o.sigma - h })) / (2 * h), 1e-5, `${type} vega`);
    near(x.theta, -(p({ T: o.T + h }) - p({ T: o.T - h })) / (2 * h), 1e-5, `${type} theta`);
    near(x.rho, (p({ r: o.r + h }) - p({ r: o.r - h })) / (2 * h), 1e-5, `${type} rho`);
    const dd = s => bsGreeks({ ...o, sigma: s }).delta;
    near(x.vanna, (dd(o.sigma + h) - dd(o.sigma - h)) / (2 * h), 1e-5, `${type} vanna`);
    const vv = s => bsGreeks({ ...o, sigma: s }).vega;
    near(x.volga, (vv(o.sigma + h) - vv(o.sigma - h)) / (2 * h), 1e-4, `${type} volga`);
  }
  const s = scaled(g);
  near(s.theta, g.theta / 365, 1e-12);
  near(s.vega, g.vega / 100, 1e-12);
});

test('put–call parity holds, and expired or zero-vol options are worth intrinsic value', () => {
  near(parityGap({ S: 120, K: 100, T: 2, r: 0.04, q: 0.03, sigma: 0.35 }), 0, 1e-12);
  assert.equal(bsPrice({ ...ATM, S: 110, T: 0, type: 'call' }), 10);
  assert.equal(bsPrice({ ...ATM, S: 110, T: 0, type: 'put' }), 0);
  near(bsPrice({ ...ATM, sigma: 0, type: 'call' }), 100 - 100 * Math.exp(-0.05), 1e-12);
});

test('implied volatility recovers the volatility that made the price', () => {
  for (const type of ['call', 'put']) {
    for (const K of [60, 90, 100, 115, 160]) {
      for (const sigma of [0.05, 0.2, 0.6, 1.5]) {
        const o = { S: 100, K, T: 0.4, r: 0.03, q: 0.01, type };
        const price = bsPrice({ ...o, sigma });
        const { lower } = priceBounds(o);
        if (price - lower < 1e-9) continue; // too deep to carry vol information
        const iv = impliedVol({ ...o, price });
        assert.ok(!iv.error, iv.error);
        near(iv.sigma, sigma, 1e-6, `${type} K=${K} sigma=${sigma}`);
      }
    }
  }
  assert.match(impliedVol({ ...ATM, type: 'call', price: 120 }).error, /ceiling/);
  assert.match(impliedVol({ ...ATM, S: 150, type: 'call', price: 40 }).error, /floor/);
});

test('the binomial tree reproduces Hull’s American put and converges', () => {
  // Hull's five-step American put: S 50, K 50, r 10%, sigma 40%, five months.
  const am = { S: 50, K: 50, T: 5 / 12, r: 0.1, sigma: 0.4, type: 'put', american: true };
  near(crr({ ...am, steps: 5 }).price, 4.49, 0.005);
  near(crr({ ...am, steps: 500 }).price, 4.283, 0.002);
  const eu = crr({ ...am, american: false, steps: 2000 }).price;
  near(eu, bsPrice(am), 0.003);
  assert.ok(crr({ ...am, steps: 500 }).price > eu, 'early exercise is worth something for a put');
  // Without dividends an American call is never exercised early.
  near(crr({ ...ATM, type: 'call', american: true, steps: 400 }).price, crr({ ...ATM, type: 'call', steps: 400 }).price, 1e-10);
  // With a big dividend yield it can be.
  const div = { ...ATM, q: 0.08, type: 'call', steps: 400 };
  assert.ok(crr({ ...div, american: true }).price > crr(div).price + 0.05);
  const tree = crr({ ...ATM, type: 'call', steps: 1000 });
  const g = bsGreeks({ ...ATM, type: 'call' });
  near(tree.delta, g.delta, 2e-3);
  near(tree.gamma, g.gamma, 2e-4);
  near(tree.theta, g.theta, 0.05);
  const c = convergence({ ...ATM, type: 'call' }, 50);
  assert.equal(c.length, 50);
  near(c[49].price, g.price, 0.05);
});

test('Monte Carlo agrees with Black–Scholes inside its error band, and repeats with the same seed', () => {
  for (const type of ['call', 'put']) {
    const o = { ...ATM, q: 0.02, type };
    const mc = mcEuropean({ ...o, paths: 200000, seed: 11 });
    near(mc.price, bsPrice(o), 4 * mc.se, type);
    assert.ok(mc.lo < mc.price && mc.price < mc.hi);
  }
  const a = mcEuropean({ ...ATM, type: 'call', paths: 1000, seed: 5 });
  const b = mcEuropean({ ...ATM, type: 'call', paths: 1000, seed: 5 });
  assert.equal(a.price, b.price);
  // Antithetic pairs cut the error.
  const plain = mcEuropean({ ...ATM, type: 'call', paths: 20000, seed: 5, antithetic: false });
  const anti = mcEuropean({ ...ATM, type: 'call', paths: 20000, seed: 5 });
  assert.ok(anti.se < plain.se);
});

test('Asian options: the control variate shrinks the error and agrees with plain simulation', () => {
  const o = { ...ATM, type: 'call', steps: 12 };
  const geo = geometricAsian(o);
  // One observation at expiry makes the geometric Asian a plain European option.
  near(geometricAsian({ ...o, steps: 1 }), bsPrice({ ...ATM, type: 'call' }), 1e-12);
  const res = mcAsian({ ...o, paths: 40000, seed: 3 });
  assert.ok(res.se < res.plain.se / 5, 'control variate should cut the error a lot');
  near(res.price, res.plain.price, 4 * res.plain.se);
  assert.ok(res.price > geo, 'arithmetic average is at least the geometric one');
  assert.ok(res.price < bsPrice({ ...ATM, type: 'call' }), 'averaging lowers volatility, so the Asian is cheaper');
  near(res.geometric, geo, 1e-12);
});

test('barrier options: knock-in plus knock-out equals the plain option, path by path', () => {
  for (const [direction, barrier, type] of [['up', 125, 'call'], ['down', 85, 'put'], ['down', 90, 'call']]) {
    const res = mcBarrier({ ...ATM, type, barrier, direction, steps: 50, paths: 20000, seed: 9 });
    near(res.knockIn.price + res.knockOut.price, res.vanilla.price, 1e-9, direction);
    assert.ok(res.knockOut.price <= res.vanilla.price);
    near(res.vanilla.price, bsPrice({ ...ATM, type }), 4 * res.vanilla.se);
  }
  const far = mcBarrier({ ...ATM, type: 'call', barrier: 1000, direction: 'up', steps: 20, paths: 5000, seed: 1 });
  assert.equal(far.knockIn.price, 0);
  assert.equal(far.hitRate, 0);
  const started = mcBarrier({ ...ATM, type: 'call', barrier: 90, direction: 'up', steps: 20, paths: 5000, seed: 1 });
  assert.equal(started.knockOut.price, 0, 'already through the barrier: knocked out from the start');
});
