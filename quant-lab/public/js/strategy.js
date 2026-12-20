// Multi-leg option positions: what a spread, straddle or condor is worth at
// any underlying price and date, where it breaks even, its best and worst
// case, its Greeks, and the chance it ends in profit.
//
// A leg is { kind: 'call' | 'put' | 'stock', qty, strike, days, iv, premium }.
// qty is signed: +1 buys one contract (or one share for stock), −1 sells.
// days is calendar days to that leg's expiry, iv its volatility in percent,
// premium the price per share paid or received when the position was opened.
// Market is { spot, rate, div, mult } with rate and div in percent and mult
// the contract size (100 shares for US equity options).
import { bsPrice, bsGreeks } from './bs.js';
import { normCdf, bisect } from './math.js';

const YEAR = 365;

/** A sensible strike spacing for a given spot. */
export function strikeStep(spot) {
  const target = spot * 0.025;
  const steps = [0.5, 1, 2.5, 5, 10, 25, 50, 100, 250, 500];
  return steps.find(s => s >= target) || 1000;
}

export const roundStrike = (x, step) => Math.max(step, Math.round(x / step) * step);

/** Black–Scholes value per share of one leg, `elapsed` days from now, with the leg's vol moved by ivShift points. */
export function legValue(leg, S, market, elapsed = 0, ivShift = 0) {
  if (leg.kind === 'stock') return S;
  const T = Math.max(0, (leg.days - elapsed) / YEAR);
  const sigma = Math.max(0.0001, (leg.iv + ivShift) / 100);
  return bsPrice({ S, K: leg.strike, T, r: market.rate / 100, q: market.div / 100, sigma, type: leg.kind });
}

/** Fair premium for a leg today (what the Premium box fills in with). */
export function fairPremium(leg, market) {
  return leg.kind === 'stock' ? market.spot : legValue(leg, market.spot, market, 0, 0);
}

const legSize = (leg, market) => leg.qty * (leg.kind === 'stock' ? 1 : market.mult);

/** Position profit or loss in money at price S, `elapsed` days from now. */
export function pnlAt(legs, S, market, elapsed = 0, ivShift = 0) {
  let total = 0;
  for (const leg of legs) total += legSize(leg, market) * (legValue(leg, S, market, elapsed, ivShift) - leg.premium);
  return total;
}

/** Money paid (positive) or received (negative) to open the position. */
export function netDebit(legs, market) {
  let t = 0;
  for (const leg of legs) t += legSize(leg, market) * leg.premium;
  return t;
}

/** Days until the first option leg expires (the "at expiry" date of the chart). */
export function firstExpiry(legs) {
  const days = legs.filter(l => l.kind !== 'stock').map(l => l.days);
  return days.length ? Math.min(...days) : 0;
}

/** Price range the chart and the searches cover. */
export function priceRange(legs, market) {
  const strikes = legs.filter(l => l.kind !== 'stock').map(l => l.strike);
  const lo = Math.min(market.spot, ...strikes), hi = Math.max(market.spot, ...strikes);
  const vols = legs.filter(l => l.kind !== 'stock').map(l => l.iv / 100);
  const vol = vols.length ? Math.max(...vols) : 0.3;
  const t = Math.max(firstExpiry(legs), 7) / YEAR;
  const swing = Math.max(0.15, Math.min(0.9, 2.5 * vol * Math.sqrt(t)));
  return { min: Math.max(0, Math.min(lo * (1 - swing), lo - (hi - lo) * 0.35)), max: Math.max(hi * (1 + swing), hi + (hi - lo) * 0.35) };
}

/** P&L curve over a price grid; elapsed in days. */
export function curve(legs, market, { min, max, points = 241, elapsed = 0, ivShift = 0 } = {}) {
  const out = [];
  for (let i = 0; i < points; i++) {
    const S = min + (max - min) * i / (points - 1);
    out.push({ S, pnl: pnlAt(legs, S, market, elapsed, ivShift) });
  }
  return out;
}

/**
 * Prices where the P&L at the first expiry crosses zero, found on a fine grid
 * and refined by bisection. Searches out to 5× the highest strike.
 */
export function breakevens(legs, market) {
  const at = firstExpiry(legs);
  const { max } = priceRange(legs, market);
  const top = Math.max(max, 5 * Math.max(market.spot, ...legs.map(l => l.strike || 0)));
  const f = S => pnlAt(legs, S, market, at);
  const n = 4000, out = [];
  let prevS = 1e-9, prev = f(prevS);
  for (let i = 1; i <= n; i++) {
    const S = top * i / n, v = f(S);
    if (prev === 0 && i > 1) out.push(prevS);
    else if (Math.sign(v) !== Math.sign(prev) && v !== 0 && prev !== 0) out.push(bisect(f, prevS, S, 1e-7));
    prevS = S; prev = v;
  }
  return dedupe(out);
}

function dedupe(xs) {
  const out = [];
  for (const x of xs) if (!out.length || Math.abs(x - out[out.length - 1]) > 1e-4) out.push(x);
  return out;
}

/**
 * Best and worst P&L at the first expiry. Beyond the highest strike the P&L
 * keeps a constant slope once every leg has expired; when later legs remain
 * it bends, so the slope is read far out. A rising tail means unlimited
 * profit, a falling one unlimited loss. Returns { maxProfit, maxLoss, at… }
 * with Infinity / −Infinity for unlimited.
 */
export function extremes(legs, market) {
  const at = firstExpiry(legs);
  const strikes = legs.map(l => l.strike || market.spot);
  const top = 5 * Math.max(market.spot, ...strikes);
  const f = S => pnlAt(legs, S, market, at);
  const pts = new Set([0.0001, ...strikes, market.spot]);
  for (let i = 0; i <= 2000; i++) pts.add(top * i / 2000);
  let best = -Infinity, bestS = 0, worst = Infinity, worstS = 0;
  for (const S of pts) {
    const v = f(S);
    if (v > best) { best = v; bestS = S; }
    if (v < worst) { worst = v; worstS = S; }
  }
  const far = 20 * Math.max(market.spot, ...strikes);
  const slope = (f(far * 1.01) - f(far)) / (far * 0.01);
  const tol = 1e-6 * market.mult;
  if (slope > tol) { best = Infinity; bestS = Infinity; }
  if (slope < -tol) { worst = -Infinity; worstS = Infinity; }
  return { maxProfit: best, maxLoss: worst, profitAt: bestS, lossAt: worstS };
}

/** Position Greeks in money: delta in shares, gamma in shares per $1, theta per day, vega per vol point. */
export function positionGreeks(legs, market) {
  const g = { delta: 0, gamma: 0, theta: 0, vega: 0 };
  for (const leg of legs) {
    const size = legSize(leg, market);
    if (leg.kind === 'stock') { g.delta += size; continue; }
    const T = Math.max(0, leg.days / YEAR);
    const x = bsGreeks({ S: market.spot, K: leg.strike, T, r: market.rate / 100, q: market.div / 100, sigma: Math.max(0.0001, leg.iv / 100), type: leg.kind });
    g.delta += size * x.delta;
    g.gamma += size * x.gamma;
    g.theta += size * x.theta / YEAR;
    g.vega += size * x.vega / 100;
  }
  return g;
}

/**
 * Chance the position is in profit at the first expiry, if the price follows
 * a lognormal path with drift r − q and volatility `vol` (percent). This is
 * the risk-neutral probability, not a forecast.
 */
export function probabilityOfProfit(legs, market, vol) {
  const at = firstExpiry(legs);
  const T = at / YEAR;
  const S0 = market.spot;
  if (!(T > 0)) return pnlAt(legs, S0, market, 0) > 0 ? 1 : 0;
  const sigma = vol / 100, r = market.rate / 100, q = market.div / 100;
  const cdf = S => S <= 0 ? 0 : !isFinite(S) ? 1 : normCdf((Math.log(S / S0) - (r - q - 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T)));
  const cuts = [0, ...breakevens(legs, market), Infinity];
  let p = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1];
    const mid = isFinite(b) ? (a + b) / 2 : Math.max(a * 1.5, a + 1);
    if (pnlAt(legs, mid, market, at) > 0) p += cdf(b) - cdf(a);
  }
  return Math.min(1, Math.max(0, p));
}

/**
 * Ready-made strategies. Each builds legs around the spot with the strike
 * spacing from strikeStep(); premiums are filled in by the caller.
 */
export const PRESETS = [
  { id: 'long-call', label: 'Long call', build: k => [opt('call', 1, k(0))] },
  { id: 'long-put', label: 'Long put', build: k => [opt('put', 1, k(0))] },
  { id: 'covered-call', label: 'Covered call', build: k => [stock(100), opt('call', -1, k(2))] },
  { id: 'protective-put', label: 'Protective put', build: k => [stock(100), opt('put', 1, k(-2))] },
  { id: 'collar', label: 'Collar', build: k => [stock(100), opt('put', 1, k(-2)), opt('call', -1, k(2))] },
  { id: 'bull-call', label: 'Bull call spread', build: k => [opt('call', 1, k(0)), opt('call', -1, k(2))] },
  { id: 'bear-put', label: 'Bear put spread', build: k => [opt('put', 1, k(0)), opt('put', -1, k(-2))] },
  { id: 'straddle', label: 'Long straddle', build: k => [opt('call', 1, k(0)), opt('put', 1, k(0))] },
  { id: 'short-strangle', label: 'Short strangle', build: k => [opt('put', -1, k(-2)), opt('call', -1, k(2))] },
  { id: 'iron-condor', label: 'Iron condor', build: k => [opt('put', 1, k(-4)), opt('put', -1, k(-2)), opt('call', -1, k(2)), opt('call', 1, k(4))] },
  { id: 'butterfly', label: 'Call butterfly', build: k => [opt('call', 1, k(-2)), opt('call', -2, k(0)), opt('call', 1, k(2))] },
  { id: 'calendar', label: 'Calendar spread', build: (k, days) => [opt('call', -1, k(0)), { ...opt('call', 1, k(0)), days: days * 2 }] },
];

function opt(kind, qty, strike) { return { kind, qty, strike }; }
function stock(qty) { return { kind: 'stock', qty, strike: 0 }; }

/** Builds a preset's legs with fair premiums at the market's spot. */
export function buildPreset(id, market, { days = 30, iv = 25 } = {}) {
  const preset = PRESETS.find(p => p.id === id);
  if (!preset) return [];
  const step = strikeStep(market.spot);
  const atm = roundStrike(market.spot, step);
  const k = n => roundStrike(atm + n * step, step);
  return preset.build(k, days).map(l => {
    const leg = { days, iv, ...l };
    if (leg.kind === 'stock') leg.days = 0;
    return { ...leg, premium: round4(fairPremium(leg, market)) };
  });
}

const round4 = x => Math.round(x * 1e4) / 1e4;
