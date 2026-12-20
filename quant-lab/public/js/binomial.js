// Cox–Ross–Rubinstein binomial tree, for European and American options.
// American options can be exercised early, which Black–Scholes can't price;
// the tree checks at every node whether exercising beats holding.
import { payoff } from './bs.js';

/**
 * Prices an option on a recombining tree with `steps` steps.
 * Returns { price, delta, gamma, theta } (theta per year), the Greeks read
 * off the first nodes of the tree.
 */
export function crr({ S, K, T, r, q = 0, sigma, type, american = false, steps = 500 }) {
  const n = Math.max(1, Math.round(steps));
  if (!(T > 0) || !(sigma > 0)) {
    // Nothing random left: fall back to the deterministic value.
    const fwd = T > 0 ? payoff(type, S * Math.exp((r - q) * T), K) * Math.exp(-r * T) : payoff(type, S, K);
    return { price: american ? Math.max(fwd, payoff(type, S, K)) : fwd, delta: NaN, gamma: NaN, theta: NaN };
  }
  const dt = T / n;
  const u = Math.exp(sigma * Math.sqrt(dt)), d = 1 / u;
  const disc = Math.exp(-r * dt);
  const p = (Math.exp((r - q) * dt) - d) / (u - d);
  if (!(p > 0 && p < 1)) {
    return { price: NaN, delta: NaN, gamma: NaN, theta: NaN, error: 'Too few steps for these inputs: the tree’s up-probability falls outside 0–1. Add steps.' };
  }
  const pu = disc * p, pd = disc * (1 - p);
  // Values at expiry, from the lowest node (all downs) up.
  const v = new Float64Array(n + 1);
  for (let j = 0; j <= n; j++) v[j] = payoff(type, S * Math.pow(u, 2 * j - n), K);
  let s2 = null, s1 = null;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = 0; j <= i; j++) {
      let val = pd * v[j] + pu * v[j + 1];
      if (american) {
        const ex = payoff(type, S * Math.pow(u, 2 * j - i), K);
        if (ex > val) val = ex;
      }
      v[j] = val;
    }
    if (i === 2) s2 = [v[0], v[1], v[2]];
    if (i === 1) s1 = [v[0], v[1]];
  }
  const price = v[0];
  let delta = NaN, gamma = NaN, theta = NaN;
  if (s1) delta = (s1[1] - s1[0]) / (S * u - S * d);
  if (s2) {
    const suu = S * u * u, sdd = S * d * d;
    const dUp = (s2[2] - s2[1]) / (suu - S), dDn = (s2[1] - s2[0]) / (S - sdd);
    gamma = (dUp - dDn) / (0.5 * (suu - sdd));
    theta = (s2[1] - price) / (2 * dt);
  }
  return { price, delta, gamma, theta };
}

/** Prices for 1..maxSteps steps, to show how the tree closes in on the answer. */
export function convergence(opts, maxSteps = 120) {
  const out = [];
  for (let n = 1; n <= maxSteps; n++) out.push({ steps: n, price: crr({ ...opts, steps: n }).price });
  return out;
}
