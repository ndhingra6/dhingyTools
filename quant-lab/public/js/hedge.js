// Delta-hedging simulator. You sell (or buy) an option at one volatility,
// the stock then moves with another, and you trade the stock every few days
// to stay delta-neutral. The question: how much do you make, and how much
// does it vary from path to path?
//
// Theory to compare against: hedging with deltas worked out at the
// volatility the stock really has locks in price(implied) − price(realized)
// as rebalancing gets more frequent. Hedging with the implied volatility's
// delta makes the same on average but path-dependent, because the profit
// arrives where gamma is.
import { bsPrice, bsGreeks, payoff } from './bs.js';
import { createRng, mean, stdev, quantileSorted } from './math.js';

const TRADING_DAYS = 252;

/**
 * opts: { S, K, days (trading days), r, q, drift (annual %), implied, realized (annual %),
 *         type, side: 'short' | 'long', every (days between hedges), hedgeWith: 'implied' | 'realized',
 *         costBps, paths, seed, mult }
 * All P&L is for one contract (mult shares), in today's money.
 */
export function simulateHedge(opts) {
  const {
    S, K, days, type = 'call', side = 'short', every = 1, hedgeWith = 'implied',
    costBps = 0, paths = 2000, seed = 1, mult = 100,
  } = opts;
  const r = (opts.r || 0) / 100, q = (opts.q || 0) / 100, mu = (opts.drift ?? opts.r ?? 0) / 100;
  const sImp = opts.implied / 100, sReal = opts.realized / 100;
  const sHedge = hedgeWith === 'realized' ? sReal : sImp;
  const steps = Math.max(1, Math.round(days));
  const dt = 1 / TRADING_DAYS, T = steps * dt;
  const sign = side === 'long' ? 1 : -1; // +1 we own the option
  const cost = costBps / 1e4;
  const v0 = bsPrice({ S, K, T, r, q, sigma: sImp, type });
  const growth = Math.exp(r * dt);
  const drift = (mu - q - 0.5 * sReal * sReal) * dt, vol = sReal * Math.sqrt(dt);
  const rng = createRng(`hedge:${seed}`);
  const out = new Float64Array(paths);
  let traded = 0;
  const deltaAt = (s, tau) => bsGreeks({ S: s, K, T: tau, r, q, sigma: sHedge, type }).delta;
  for (let p = 0; p < paths; p++) {
    let s = S;
    let cash = -sign * v0; // pay for a long option, receive for a short one
    let h = -sign * deltaAt(s, T); // shares held against it
    cash -= h * s + Math.abs(h) * s * cost;
    traded += Math.abs(h);
    for (let i = 1; i <= steps; i++) {
      cash *= growth;
      s *= Math.exp(drift + vol * rng.normal());
      cash += h * s * q * dt; // dividends on shares held (paid on shorts)
      if (i < steps && i % every === 0) {
        const hn = -sign * deltaAt(s, (steps - i) * dt);
        cash -= (hn - h) * s + Math.abs(hn - h) * s * cost;
        traded += Math.abs(hn - h);
        h = hn;
      }
    }
    cash += h * s - Math.abs(h) * s * cost; // unwind the hedge
    cash += sign * payoff(type, s, K); // settle the option
    out[p] = cash * Math.exp(-r * T) * mult;
  }
  const sorted = Float64Array.from(out).sort();
  const vReal = bsPrice({ S, K, T, r, q, sigma: sReal, type });
  const sd = stdev(out);
  // Derman & Kamal's rule of thumb for the spread that hedging only every
  // so often leaves: sqrt(pi/4) x vega x sigma / sqrt(number of rebalances).
  const rebalances = Math.ceil(steps / every);
  const vega = bsGreeks({ S, K, T, r, q, sigma: sReal, type }).vega;
  const ruleOfThumb = Math.sqrt(Math.PI / 4) * vega * sReal / Math.sqrt(rebalances) * mult;
  return {
    pnl: out,
    mean: mean(out),
    sd,
    se: sd / Math.sqrt(paths),
    p5: quantileSorted(sorted, 0.05),
    p50: quantileSorted(sorted, 0.5),
    p95: quantileSorted(sorted, 0.95),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    premium: v0 * mult,
    theory: sign * (vReal - v0) * mult,
    rebalances,
    ruleOfThumb,
    sharesTraded: traded / paths * mult,
  };
}

/** Equal-width bins for a histogram: [{ lo, hi, count }]. */
export function histogram(values, bins = 40) {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!isFinite(lo)) return [];
  if (hi === lo) { lo -= 0.5; hi += 0.5; }
  const w = (hi - lo) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ lo: lo + i * w, hi: lo + (i + 1) * w, count: 0 }));
  for (const v of values) out[Math.min(bins - 1, Math.floor((v - lo) / w))].count++;
  return out;
}
