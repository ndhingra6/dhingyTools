// Strategy backtester: indicators, trading rules, a daily engine with costs
// and no look-ahead, performance metrics, and the checks that tell real
// skill from a lucky parameter choice (parameter sweep, in-sample versus
// out-of-sample, probabilistic and deflated Sharpe ratios).
//
// Timing rule: a signal is worked out from closing prices up to and including
// day t, the trade happens at day t's close, and the position earns day t+1's
// return. Nothing ever uses a price from the future.
import { mean, stdev, moments, normCdf, normInv } from './math.js';

/* ---------------- Indicators ---------------- */

/** Simple moving average; NaN until there are n values. */
export function sma(x, n) {
  const out = new Float64Array(x.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    s += x[i];
    if (i >= n) s -= x[i - n];
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}

/** Rolling population standard deviation of the last n values. */
export function rollingStd(x, n) {
  const out = new Float64Array(x.length).fill(NaN);
  for (let i = n - 1; i < x.length; i++) {
    let m = 0;
    for (let j = i - n + 1; j <= i; j++) m += x[j];
    m /= n;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (x[j] - m) ** 2;
    out[i] = Math.sqrt(v / n);
  }
  return out;
}

/** Wilder's relative strength index (0–100). */
export function rsi(x, n) {
  const out = new Float64Array(x.length).fill(NaN);
  if (x.length <= n) return out;
  let gain = 0, loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = x[i] - x[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= n; loss /= n;
  const val = () => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss));
  out[n] = val();
  for (let i = n + 1; i < x.length; i++) {
    const d = x[i] - x[i - 1];
    gain = (gain * (n - 1) + (d > 0 ? d : 0)) / n;
    loss = (loss * (n - 1) + (d < 0 ? -d : 0)) / n;
    out[i] = val();
  }
  return out;
}

/** Highest and lowest of the n values before index i (not including i). */
export function priorRange(x, n) {
  const hi = new Float64Array(x.length).fill(NaN), lo = new Float64Array(x.length).fill(NaN);
  for (let i = n; i < x.length; i++) {
    let a = -Infinity, b = Infinity;
    for (let j = i - n; j < i; j++) { if (x[j] > a) a = x[j]; if (x[j] < b) b = x[j]; }
    hi[i] = a; lo[i] = b;
  }
  return { hi, lo };
}

/* ---------------- Strategies ----------------
 * signal(close, params, allowShort) gives a target position for each day:
 * 1 long, −1 short, 0 in cash, NaN while the indicator is still warming up.
 * overlays(close, params) gives the lines drawn over the price chart. */

export const STRATEGIES = {
  sma: {
    label: 'Moving-average crossover',
    blurb: 'Trend following: hold the stock while the fast average is above the slow one.',
    params: [
      { key: 'fast', label: 'Fast average', unit: 'days', min: 2, max: 400, step: 1, def: 50 },
      { key: 'slow', label: 'Slow average', unit: 'days', min: 3, max: 500, step: 1, def: 200 },
    ],
    valid: p => p.fast < p.slow,
    invalidText: 'The fast average needs fewer days than the slow one.',
    warmup: p => p.slow,
    sweep: { x: 'fast', xs: [5, 10, 20, 30, 40, 50, 75, 100], y: 'slow', ys: [50, 75, 100, 125, 150, 200, 250, 300] },
    signal(close, p, short) {
      const f = sma(close, p.fast), s = sma(close, p.slow);
      return Float64Array.from(close, (_, i) => isNaN(s[i]) ? NaN : f[i] > s[i] ? 1 : short ? -1 : 0);
    },
    overlays: (close, p) => [{ name: `${p.fast}-day average`, values: sma(close, p.fast) }, { name: `${p.slow}-day average`, values: sma(close, p.slow) }],
  },
  momentum: {
    label: 'Time-series momentum',
    blurb: 'Hold the stock when its return over the lookback (skipping the most recent days) is positive.',
    params: [
      { key: 'lookback', label: 'Lookback', unit: 'days', min: 5, max: 756, step: 1, def: 252 },
      { key: 'skip', label: 'Skip most recent', unit: 'days', min: 0, max: 126, step: 1, def: 21 },
    ],
    valid: p => p.skip < p.lookback,
    invalidText: 'Skip fewer days than the lookback.',
    warmup: p => p.lookback,
    sweep: { x: 'lookback', xs: [21, 42, 63, 126, 189, 252, 378, 504], y: 'skip', ys: [0, 5, 10, 21, 42, 63] },
    signal(close, p, short) {
      return Float64Array.from(close, (_, i) => {
        if (i < p.lookback) return NaN;
        const r = close[i - p.skip] / close[i - p.lookback] - 1;
        return r > 0 ? 1 : short ? -1 : 0;
      });
    },
    overlays: () => [],
  },
  rsi: {
    label: 'RSI mean reversion',
    blurb: 'Buy when the RSI falls below 50 − band (oversold) and sell when it rises above 50 + band.',
    params: [
      { key: 'period', label: 'RSI period', unit: 'days', min: 2, max: 100, step: 1, def: 14 },
      { key: 'band', label: 'Band around 50', unit: 'points', min: 5, max: 45, step: 1, def: 20 },
    ],
    valid: () => true,
    warmup: p => p.period + 1,
    sweep: { x: 'period', xs: [2, 3, 5, 7, 10, 14, 21, 28], y: 'band', ys: [10, 15, 20, 25, 30, 35, 40] },
    signal(close, p, short) {
      const v = rsi(close, p.period), lo = 50 - p.band, hi = 50 + p.band;
      let pos = 0;
      return Float64Array.from(close, (_, i) => {
        if (isNaN(v[i])) return NaN;
        if (v[i] < lo) pos = 1;
        else if (v[i] > hi) pos = short ? -1 : 0;
        return pos;
      });
    },
    overlays: () => [],
  },
  bollinger: {
    label: 'Bollinger band reversion',
    blurb: 'Buy when the price closes k standard deviations below its average; sell when it gets back to the average.',
    params: [
      { key: 'period', label: 'Average', unit: 'days', min: 3, max: 300, step: 1, def: 20 },
      { key: 'k', label: 'Band width (k)', unit: 'st. dev.', min: 0.5, max: 4, step: 0.1, def: 2 },
    ],
    valid: () => true,
    warmup: p => p.period,
    sweep: { x: 'period', xs: [10, 15, 20, 30, 40, 50, 60, 80], y: 'k', ys: [1, 1.5, 2, 2.5, 3] },
    signal(close, p, short) {
      const m = sma(close, p.period), sd = rollingStd(close, p.period);
      let pos = 0;
      return Float64Array.from(close, (c, i) => {
        if (isNaN(m[i])) return NaN;
        if (pos === 0) {
          if (c < m[i] - p.k * sd[i]) pos = 1;
          else if (short && c > m[i] + p.k * sd[i]) pos = -1;
        } else if (pos === 1 && c >= m[i]) pos = 0;
        else if (pos === -1 && c <= m[i]) pos = 0;
        return pos;
      });
    },
    overlays: (close, p) => {
      const m = sma(close, p.period), sd = rollingStd(close, p.period);
      return [
        { name: `${p.period}-day average`, values: m },
        { name: `Lower band (−${p.k}σ)`, values: m.map((v, i) => v - p.k * sd[i]) },
      ];
    },
  },
  breakout: {
    label: 'Channel breakout',
    blurb: 'Trend following in the style of the Turtle traders: buy a new N-day high, sell a new M-day low.',
    params: [
      { key: 'entry', label: 'Entry channel', unit: 'days', min: 2, max: 400, step: 1, def: 55 },
      { key: 'exit', label: 'Exit channel', unit: 'days', min: 2, max: 400, step: 1, def: 20 },
    ],
    valid: () => true,
    warmup: p => Math.max(p.entry, p.exit),
    sweep: { x: 'entry', xs: [10, 20, 40, 55, 80, 100, 150, 200], y: 'exit', ys: [5, 10, 20, 30, 40, 55] },
    signal(close, p, short) {
      const en = priorRange(close, p.entry), ex = priorRange(close, p.exit);
      const w = Math.max(p.entry, p.exit);
      let pos = 0;
      return Float64Array.from(close, (c, i) => {
        if (i < w) return NaN;
        if (pos === 1 && c < ex.lo[i]) pos = 0;
        else if (pos === -1 && c > ex.hi[i]) pos = 0;
        if (pos === 0) {
          if (c > en.hi[i]) pos = 1;
          else if (short && c < en.lo[i]) pos = -1;
        }
        return pos;
      });
    },
    overlays: (close, p) => {
      const en = priorRange(close, p.entry), ex = priorRange(close, p.exit);
      return [{ name: `${p.entry}-day high`, values: en.hi }, { name: `${p.exit}-day low`, values: ex.lo }];
    },
  },
  buyhold: {
    label: 'Buy and hold',
    blurb: 'Always fully invested. The yardstick every other rule has to beat.',
    params: [],
    valid: () => true,
    warmup: () => 0,
    sweep: null,
    signal: close => new Float64Array(close.length).fill(1),
    overlays: () => [],
  },
};

export function defaultParams(id) {
  return Object.fromEntries((STRATEGIES[id]?.params || []).map(p => [p.key, p.def]));
}

/* ---------------- Engine ---------------- */

/**
 * Runs one strategy over a price series.
 * series: { dates: ['YYYY-MM-DD', …], close: [numbers] }
 * opts: { strategy, params, allowShort, costBps, rf (annual %), ppy (periods a year),
 *         volTarget: { on, target (annual %), lookback, maxLev }, start }
 * Returns the period-by-period returns of the strategy and of buy-and-hold
 * from the first day the strategy can trade (or opts.start), positions,
 * trades, and metrics for both.
 */
export function runBacktest(series, opts) {
  const { close, dates } = series;
  const n = close.length;
  const strat = STRATEGIES[opts.strategy];
  if (!strat) throw new Error(`Unknown strategy ${opts.strategy}`);
  const params = { ...defaultParams(opts.strategy), ...opts.params };
  const ppy = opts.ppy || 252;
  const rfP = Math.pow(1 + (opts.rf || 0) / 100, 1 / ppy) - 1;
  const cost = (opts.costBps || 0) / 1e4;

  const rets = new Float64Array(n);
  for (let i = 1; i < n; i++) rets[i] = close[i] / close[i - 1] - 1;
  const raw = strat.signal(close, params, !!opts.allowShort);

  // Optional volatility targeting: scale the position so its expected
  // volatility is the target, using realized volatility up to day t.
  const w = new Float64Array(n);
  const vt = opts.volTarget?.on ? opts.volTarget : null;
  let ready = -1;
  for (let i = 0; i < n; i++) {
    let x = raw[i];
    if (vt && !isNaN(x)) {
      const L = Math.max(2, vt.lookback | 0);
      if (i < L) x = NaN;
      else {
        let m = 0;
        for (let j = i - L + 1; j <= i; j++) m += rets[j];
        m /= L;
        let v = 0;
        for (let j = i - L + 1; j <= i; j++) v += (rets[j] - m) ** 2;
        const rv = Math.sqrt(v / (L - 1)) * Math.sqrt(ppy);
        x = rv > 0 ? x * Math.min(vt.maxLev ?? 2, (vt.target / 100) / rv) : 0;
      }
    }
    if (isNaN(x)) w[i] = 0;
    else { w[i] = x; if (ready < 0) ready = i; }
  }
  if (ready < 0) ready = n - 1;
  const start = Math.min(n - 1, Math.max(ready, opts.start ?? 0));

  const m = n - 1 - start; // number of return periods
  const strategyRets = new Float64Array(Math.max(0, m));
  const benchRets = new Float64Array(Math.max(0, m));
  const pos = new Float64Array(Math.max(0, m)); // position held during each period
  let turnover = 0, prevW = 0, invested = 0;
  for (let k = 0; k < m; k++) {
    const t = start + k; // decide at t's close, earn t+1's return
    const wt = w[t];
    const trade = Math.abs(wt - prevW);
    turnover += trade;
    strategyRets[k] = wt * rets[t + 1] + (1 - wt) * rfP - trade * cost;
    benchRets[k] = rets[t + 1];
    pos[k] = wt;
    if (wt !== 0) invested++;
    prevW = wt;
  }
  const periodDates = dates.slice(start + 1);
  const trades = findTrades(pos, strategyRets, dates, start);
  const years = yearsBetween(dates[start], dates[n - 1]) || m / ppy;
  const info = { ppy, rf: opts.rf || 0, startDate: dates[start], endDate: dates[n - 1] };
  const metrics = {
    ...computeMetrics(strategyRets, info),
    exposure: m ? invested / m : 0,
    turnover: years > 0 ? turnover / years : 0,
    ...tradeStats(trades),
    ...relative(strategyRets, benchRets, rfP, ppy),
  };
  const benchMetrics = { ...computeMetrics(benchRets, info), exposure: 1, turnover: 0 };
  return {
    params, start, dates: periodDates, startDate: dates[start],
    returns: strategyRets, benchReturns: benchRets, positions: pos,
    equity: cumulative(strategyRets), benchEquity: cumulative(benchRets),
    trades, metrics, benchMetrics, raw, weights: w,
  };
}

/** Growth of 1: length returns + 1, starting at 1. */
export function cumulative(returns) {
  const out = new Float64Array(returns.length + 1);
  out[0] = 1;
  for (let i = 0; i < returns.length; i++) out[i + 1] = out[i] * (1 + returns[i]);
  return out;
}

/** Drawdown from the running peak at each point of an equity curve (0 or negative). */
export function drawdowns(equity) {
  const out = new Float64Array(equity.length);
  let peak = -Infinity;
  for (let i = 0; i < equity.length; i++) {
    if (equity[i] > peak) peak = equity[i];
    out[i] = equity[i] / peak - 1;
  }
  return out;
}

export function yearsBetween(a, b) {
  const ta = Date.parse(a), tb = Date.parse(b);
  return isFinite(ta) && isFinite(tb) && tb > ta ? (tb - ta) / (365.25 * 864e5) : 0;
}

// Round trips: a trade opens when the position goes from flat (or the other
// side) to long or short, and closes when it goes flat or flips.
function findTrades(pos, rets, dates, start) {
  const trades = [];
  let cur = null;
  const side = x => Math.sign(x);
  for (let k = 0; k < pos.length; k++) {
    const s = side(pos[k]);
    if (cur && s !== cur.side) {
      cur.exit = dates[start + k]; cur.bars = k - cur.k0; cur.ret = cur.growth - 1;
      trades.push(cur); cur = null;
    }
    if (!cur && s !== 0) cur = { side: s, entry: dates[start + k], k0: k, growth: 1 };
    if (cur) cur.growth *= 1 + rets[k];
  }
  if (cur) {
    cur.exit = dates[start + pos.length]; cur.bars = pos.length - cur.k0; cur.ret = cur.growth - 1; cur.open = true;
    trades.push(cur);
  }
  return trades.map(({ side, entry, exit, bars, ret, open }) => ({ side, entry, exit, bars, ret, open: !!open }));
}

function tradeStats(trades) {
  const closed = trades;
  const wins = closed.filter(t => t.ret > 0), losses = closed.filter(t => t.ret <= 0);
  const gw = wins.reduce((s, t) => s + t.ret, 0), gl = -losses.reduce((s, t) => s + t.ret, 0);
  return {
    trades: closed.length,
    winRate: closed.length ? wins.length / closed.length : NaN,
    avgWin: wins.length ? gw / wins.length : NaN,
    avgLoss: losses.length ? -gl / losses.length : NaN,
    profitFactor: gl > 0 ? gw / gl : wins.length ? Infinity : NaN,
    avgBars: closed.length ? closed.reduce((s, t) => s + t.bars, 0) / closed.length : NaN,
  };
}

function relative(rs, rb, rfP, ppy) {
  const n = rs.length;
  if (n < 3) return { beta: NaN, alpha: NaN, correlation: NaN };
  const ms = mean(rs), mb = mean(rb);
  let cov = 0, vb = 0, vs = 0;
  for (let i = 0; i < n; i++) {
    cov += (rs[i] - ms) * (rb[i] - mb); vb += (rb[i] - mb) ** 2; vs += (rs[i] - ms) ** 2;
  }
  const beta = vb > 0 ? cov / vb : NaN;
  return {
    beta,
    alpha: ((ms - rfP) - beta * (mb - rfP)) * ppy,
    correlation: vb > 0 && vs > 0 ? cov / Math.sqrt(vb * vs) : NaN,
  };
}

/* ---------------- Metrics ---------------- */

/**
 * Performance of a return series. info: { ppy, rf (annual %), startDate, endDate }.
 * Sharpe and Sortino are annualized and measured over the risk-free rate.
 */
export function computeMetrics(returns, { ppy = 252, rf = 0, startDate, endDate } = {}) {
  const n = returns.length;
  const rfP = Math.pow(1 + rf / 100, 1 / ppy) - 1;
  const eq = cumulative(returns);
  const total = eq[n] - 1;
  const years = yearsBetween(startDate, endDate) || n / ppy;
  const cagr = years > 0 && eq[n] > 0 ? Math.pow(eq[n], 1 / years) - 1 : NaN;
  const ex = Array.from(returns, r => r - rfP);
  const sdEx = stdev(ex), mEx = mean(ex);
  const sd = stdev(returns);
  const sharpeP = sdEx > 1e-12 ? mEx / sdEx : NaN;
  let down = 0;
  for (const x of ex) if (x < 0) down += x * x;
  const dd = Math.sqrt(down / Math.max(1, n));
  const { skew, kurt } = moments(Array.from(returns));
  const dds = drawdowns(eq);
  let maxDD = 0, troughI = 0;
  for (let i = 0; i < dds.length; i++) if (dds[i] < maxDD) { maxDD = dds[i]; troughI = i; }
  let peakI = troughI;
  while (peakI > 0 && dds[peakI] < 0) peakI--;
  let recI = -1;
  for (let i = troughI; i < dds.length; i++) if (dds[i] === 0) { recI = i; break; }
  let longest = 0, run = 0;
  for (const d of dds) { run = d < 0 ? run + 1 : 0; if (run > longest) longest = run; }
  // Days that beat cash: a day spent in cash earns exactly the risk-free
  // rate, so it doesn't count as a win.
  let pos = 0, best = -Infinity, worst = Infinity;
  for (let i = 0; i < n; i++) { const r = returns[i]; if (ex[i] > 1e-15) pos++; if (r > best) best = r; if (r < worst) worst = r; }
  return {
    periods: n, years, totalReturn: total, cagr,
    vol: sd * Math.sqrt(ppy),
    sharpe: sharpeP * Math.sqrt(ppy),
    sortino: dd > 1e-12 ? mEx / dd * Math.sqrt(ppy) : NaN,
    maxDD, ddPeak: peakI, ddTrough: troughI, ddRecovery: recI, longestDD: longest,
    calmar: maxDD < 0 ? cagr / -maxDD : NaN,
    skew, kurt,
    psr: probabilisticSharpe(sharpeP, n, skew, kurt, 0),
    hitRate: n ? pos / n : NaN,
    best: n ? best : NaN, worst: n ? worst : NaN,
  };
}

/**
 * Probabilistic Sharpe ratio (Bailey & López de Prado, 2012): the chance
 * that the true per-period Sharpe ratio is above `benchmark`, given the
 * measured one, the sample length and the skew and kurtosis of the returns.
 */
export function probabilisticSharpe(sr, n, skew, kurt, benchmark = 0) {
  if (!isFinite(sr) || n < 3) return NaN;
  const g3 = isFinite(skew) ? skew : 0, g4 = isFinite(kurt) ? kurt : 3;
  const den = 1 - g3 * sr + (g4 - 1) / 4 * sr * sr;
  if (!(den > 0)) return NaN;
  return normCdf((sr - benchmark) * Math.sqrt(n - 1) / Math.sqrt(den));
}

const EULER = 0.5772156649015329;

/**
 * The Sharpe ratio (per period) the best of `trials` tries would reach by
 * luck alone, if every try had true Sharpe 0 and the tries' Sharpe ratios
 * vary with variance `variance` (the expected maximum, Bailey & López de Prado 2014).
 */
export function expectedMaxSharpe(trials, variance) {
  if (trials < 2 || !(variance > 0)) return 0;
  return Math.sqrt(variance) * ((1 - EULER) * normInv(1 - 1 / trials) + EULER * normInv(1 - 1 / (trials * Math.E)));
}

/* ---------------- Parameter sweep ---------------- */

/**
 * Backtests every pair of parameter values in the strategy's sweep grid, all
 * from the same start date. Each one is scored in-sample (the first
 * `split` share of the period) and out-of-sample (the rest). The best
 * in-sample pair is picked, as a researcher would, and its out-of-sample
 * result shows whether it held up. The deflated Sharpe ratio corrects the
 * best in-sample Sharpe for the number of pairs tried.
 */
export function sweep(series, opts, { split = 0.7, xs, ys } = {}) {
  const strat = STRATEGIES[opts.strategy];
  if (!strat?.sweep) return null;
  const g = strat.sweep;
  xs = xs || g.xs; ys = ys || g.ys;
  const base = { ...defaultParams(opts.strategy), ...opts.params };
  const combos = [];
  for (const y of ys) for (const x of xs) {
    const params = { ...base, [g.x]: x, [g.y]: y };
    combos.push({ x, y, params, valid: strat.valid(params) });
  }
  const valid = combos.filter(c => c.valid);
  if (!valid.length) return null;
  const extra = opts.volTarget?.on ? opts.volTarget.lookback : 0;
  const start = Math.max(...valid.map(c => strat.warmup(c.params))) + extra;
  if (start >= series.close.length - 20) return { error: 'Not enough prices for these parameter ranges.' };
  const ppy = opts.ppy || 252;
  for (const c of valid) {
    const res = runBacktest(series, { ...opts, params: c.params, start });
    const cut = Math.max(2, Math.min(res.returns.length - 2, Math.round(res.returns.length * split)));
    const isR = res.returns.subarray(0, cut), oosR = res.returns.subarray(cut);
    const d = res.dates;
    c.full = res.metrics;
    c.is = computeMetrics(isR, { ppy, rf: opts.rf, startDate: res.startDate, endDate: d[cut - 1] });
    c.oos = computeMetrics(oosR, { ppy, rf: opts.rf, startDate: d[cut - 1], endDate: d[d.length - 1] });
    c.splitDate = d[cut - 1];
  }
  const scored = valid.filter(c => isFinite(c.is.sharpe));
  if (!scored.length) return { combos, xKey: g.x, yKey: g.y, xs, ys, best: null, trials: 0 };
  const best = scored.reduce((a, b) => (b.is.sharpe > a.is.sharpe ? b : a));
  const perPeriod = scored.map(c => c.is.sharpe / Math.sqrt(ppy));
  const mu = mean(perPeriod);
  const variance = perPeriod.length > 1 ? perPeriod.reduce((s, v) => s + (v - mu) ** 2, 0) / (perPeriod.length - 1) : 0;
  const sr0 = expectedMaxSharpe(scored.length, variance);
  const deflated = probabilisticSharpe(best.is.sharpe / Math.sqrt(ppy), best.is.periods, best.is.skew, best.is.kurt, sr0);
  return {
    combos, xKey: g.x, yKey: g.y, xs, ys, best, trials: scored.length,
    luckySharpe: sr0 * Math.sqrt(ppy), deflated, splitDate: best.splitDate, start,
  };
}

/* ---------------- Calendar views ---------------- */

/** Compounded returns by calendar month and year: { years: [{ year, months: [12], total }] }. */
export function monthlyTable(returns, dates) {
  const byYear = new Map();
  for (let i = 0; i < returns.length; i++) {
    const d = dates[i];
    if (!d) continue;
    const y = +d.slice(0, 4), mo = +d.slice(5, 7) - 1;
    if (!byYear.has(y)) byYear.set(y, { year: y, growth: Array(12).fill(null), total: 1 });
    const row = byYear.get(y);
    row.growth[mo] = (row.growth[mo] ?? 1) * (1 + returns[i]);
    row.total *= 1 + returns[i];
  }
  return [...byYear.values()].sort((a, b) => a.year - b.year).map(r => ({
    year: r.year, months: r.growth.map(g => (g == null ? null : g - 1)), total: r.total - 1,
  }));
}
