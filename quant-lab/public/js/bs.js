// Black–Scholes–Merton for European options on a stock paying a continuous
// dividend yield q: price, Greeks and implied volatility.
//
// Inputs everywhere: S spot, K strike, T years to expiry, r risk-free rate,
// q dividend yield, sigma volatility (all rates as decimals, 0.05 = 5%),
// type 'call' or 'put'.
import { normCdf, normPdf } from './math.js';

const isCall = type => type !== 'put';

/** Value at expiry. */
export function payoff(type, S, K) {
  return isCall(type) ? Math.max(S - K, 0) : Math.max(K - S, 0);
}

/** d1 and d2; null when T or sigma is zero (the option is then deterministic). */
export function d1d2({ S, K, T, r, q = 0, sigma }) {
  if (!(T > 0) || !(sigma > 0) || !(S > 0) || !(K > 0)) return null;
  const v = sigma * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / v;
  return { d1, d2: d1 - v };
}

export function bsPrice(o) {
  const { S, K, T, r, q = 0, type } = o;
  const dfr = Math.exp(-r * Math.max(T, 0)), dfq = Math.exp(-q * Math.max(T, 0));
  const d = d1d2(o);
  if (!d) {
    // No time or no volatility left: the forward is known, so the option is
    // worth its discounted intrinsic value.
    if (!(T > 0)) return payoff(type, S, K);
    return isCall(type) ? Math.max(S * dfq - K * dfr, 0) : Math.max(K * dfr - S * dfq, 0);
  }
  return isCall(type)
    ? S * dfq * normCdf(d.d1) - K * dfr * normCdf(d.d2)
    : K * dfr * normCdf(-d.d2) - S * dfq * normCdf(-d.d1);
}

/**
 * Price and Greeks. Units are the textbook ones: vega and volga per 1.00 of
 * volatility, theta per year, rho per 1.00 of rate. The UI scales them to
 * per vol point, per day and per 1% (see scaled()).
 */
export function bsGreeks(o) {
  const { S, K, T, r, q = 0, sigma, type } = o;
  const price = bsPrice(o);
  const d = d1d2(o);
  if (!d) {
    const itm = isCall(type) ? S > K : S < K;
    const dfq = Math.exp(-q * Math.max(T, 0));
    return { price, delta: itm ? (isCall(type) ? dfq : -dfq) : 0, gamma: 0, vega: 0, theta: 0, rho: 0, vanna: 0, volga: 0, d1: NaN, d2: NaN };
  }
  const { d1, d2 } = d;
  const sqT = Math.sqrt(T);
  const dfr = Math.exp(-r * T), dfq = Math.exp(-q * T);
  const pdf = normPdf(d1);
  const gamma = dfq * pdf / (S * sigma * sqT);
  const vega = S * dfq * pdf * sqT;
  const decay = -S * dfq * pdf * sigma / (2 * sqT);
  let delta, theta, rho;
  if (isCall(type)) {
    delta = dfq * normCdf(d1);
    theta = decay - r * K * dfr * normCdf(d2) + q * S * dfq * normCdf(d1);
    rho = K * T * dfr * normCdf(d2);
  } else {
    delta = dfq * (normCdf(d1) - 1);
    theta = decay + r * K * dfr * normCdf(-d2) - q * S * dfq * normCdf(-d1);
    rho = -K * T * dfr * normCdf(-d2);
  }
  const vanna = -dfq * pdf * d2 / sigma;
  const volga = vega * d1 * d2 / sigma;
  return { price, delta, gamma, vega, theta, rho, vanna, volga, d1, d2 };
}

/** Greeks in trader units: vega per vol point, theta per calendar day, rho per 1% of rate. */
export function scaled(g) {
  return {
    ...g,
    vega: g.vega / 100,
    volga: g.volga / 10000,
    vanna: g.vanna / 100,
    theta: g.theta / 365,
    rho: g.rho / 100,
  };
}

/** No-arbitrage bounds a European option's price must sit inside. */
export function priceBounds({ S, K, T, r, q = 0, type }) {
  const fs = S * Math.exp(-q * T), fk = K * Math.exp(-r * T);
  return isCall(type)
    ? { lower: Math.max(fs - fk, 0), upper: fs }
    : { lower: Math.max(fk - fs, 0), upper: fk };
}

/**
 * The volatility that makes Black–Scholes match a market price. Newton's
 * method on vega, kept inside a bracket that shrinks by bisection whenever a
 * Newton step would leave it, so it always converges when a solution exists.
 * Returns { sigma, iterations } or { error }.
 */
export function impliedVol({ price, S, K, T, r, q = 0, type }, { tol = 1e-10, maxIter = 100 } = {}) {
  if (!(price >= 0) || !(T > 0) || !(S > 0) || !(K > 0)) return { error: 'Needs a price, spot, strike and time to expiry above zero.' };
  const { lower, upper } = priceBounds({ S, K, T, r, q, type });
  if (price <= lower + 1e-12) return { error: `The price is at or below the no-arbitrage floor of ${lower.toFixed(4)}, so no volatility fits.` };
  if (price >= upper - 1e-12) return { error: `The price is at or above the ceiling of ${upper.toFixed(4)}, so no volatility fits.` };
  let lo = 1e-6, hi = 10;
  // Brenner–Subrahmanyam starting guess, good near the money.
  let sigma = Math.min(Math.max(Math.sqrt(2 * Math.PI / T) * price / S, 0.05), 3);
  for (let i = 1; i <= maxIter; i++) {
    const g = bsGreeks({ S, K, T, r, q, sigma, type });
    const diff = g.price - price;
    if (Math.abs(diff) < tol) return { sigma, iterations: i };
    if (diff > 0) hi = sigma; else lo = sigma;
    let next = g.vega > 1e-12 ? sigma - diff / g.vega : NaN;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - sigma) < 1e-14) return { sigma: next, iterations: i };
    sigma = next;
  }
  return { sigma, iterations: maxIter };
}

/** C − P against S·e^(−qT) − K·e^(−rT): the gap should be zero for European options. */
export function parityGap({ S, K, T, r, q = 0, sigma }) {
  const c = bsPrice({ S, K, T, r, q, sigma, type: 'call' });
  const p = bsPrice({ S, K, T, r, q, sigma, type: 'put' });
  return (c - p) - (S * Math.exp(-q * T) - K * Math.exp(-r * T));
}
