// The backtester: indicators, no look-ahead, costs, metrics, the parameter
// sweep with deflated Sharpe, and the hedging simulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sma, rsi, rollingStd, priorRange, STRATEGIES, defaultParams, runBacktest, computeMetrics,
  cumulative, drawdowns, probabilisticSharpe, expectedMaxSharpe, sweep, monthlyTable,
} from '../public/js/backtest.js';
import { simulatePrices } from '../public/js/data.js';
import { simulateHedge, histogram } from '../public/js/hedge.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b}, got ${a}`);
const SERIES = simulatePrices({ seed: 7, years: 10 });

test('indicators', () => {
  const x = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(Array.from(sma(x, 3)).slice(2), [2, 3, 4, 5]);
  assert.ok(isNaN(sma(x, 3)[1]));
  near(rollingStd([2, 4, 4, 4, 5, 5, 7, 9], 8)[7], 2, 1e-12);
  const up = Array.from({ length: 30 }, (_, i) => 100 + i);
  assert.equal(rsi(up, 14)[29], 100);
  const down = up.slice().reverse();
  assert.equal(rsi(down, 14)[29], 0);
  const { hi, lo } = priorRange([5, 1, 9, 3, 4], 2);
  assert.deepEqual([hi[2], lo[2], hi[4], lo[4]], [5, 1, 9, 3]);
});

test('no look-ahead: changing future prices never changes past positions', () => {
  const cut = 1500;
  for (const id of Object.keys(STRATEGIES)) {
    const p = defaultParams(id);
    const full = STRATEGIES[id].signal(SERIES.close, p, true);
    const changed = SERIES.close.slice();
    for (let i = cut; i < changed.length; i++) changed[i] *= i % 2 ? 1.5 : 0.5;
    const alt = STRATEGIES[id].signal(changed, p, true);
    for (let i = 0; i < cut; i++) assert.ok(Object.is(full[i], alt[i]), `${id} day ${i}`);
  }
});

test('a position decided at day t earns day t+1’s return', () => {
  const close = [100, 110, 99, 99, 108.9];
  const dates = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05'];
  const res = runBacktest({ close, dates }, { strategy: 'buyhold', params: {}, ppy: 252 });
  assert.equal(res.start, 0);
  assert.deepEqual(Array.from(res.returns).map(r => +r.toFixed(10)), [0.1, -0.1, 0, 0.1]);
  near(res.equity[4], 1.1 * 0.9 * 1.1, 1e-12);
  assert.equal(res.dates[0], '2024-01-02');
});

test('trading costs come off each change in position; cash earns the risk-free rate', () => {
  const base = { strategy: 'sma', params: { fast: 20, slow: 100 }, ppy: 252 };
  const free = runBacktest(SERIES, base);
  const costly = runBacktest(SERIES, { ...base, costBps: 25 });
  assert.ok(costly.metrics.totalReturn < free.metrics.totalReturn);
  const withRf = runBacktest(SERIES, { ...base, rf: 3 });
  assert.ok(withRf.metrics.totalReturn > free.metrics.totalReturn, 'days in cash earn interest');
  // Buy and hold pays the cost once, on the way in.
  const bh = runBacktest(SERIES, { strategy: 'buyhold', costBps: 10, ppy: 252 });
  near(bh.returns[0], bh.benchReturns[0] - 0.001, 1e-12);
  near(bh.returns[1], bh.benchReturns[1], 1e-12);
  assert.equal(bh.metrics.trades, 1);
});

test('volatility targeting lands near the target', () => {
  const res = runBacktest(SERIES, { strategy: 'buyhold', ppy: 252, volTarget: { on: true, target: 10, lookback: 20, maxLev: 3 } });
  near(res.metrics.vol, 0.1, 0.02);
  assert.ok(res.start >= 20);
});

test('metrics on known returns', () => {
  const r = new Float64Array(252).fill(0.001);
  const m = computeMetrics(r, { ppy: 252 });
  near(m.totalReturn, Math.pow(1.001, 252) - 1, 1e-12);
  near(m.cagr, m.totalReturn, 1e-12);
  assert.equal(m.maxDD, 0);
  assert.ok(isNaN(m.sharpe), 'no variation, no Sharpe');
  const eq = cumulative([0.1, -0.5, 0.2, 1]);
  const dd = drawdowns(eq);
  near(Math.min(...dd), -0.5, 1e-12);
  const m2 = computeMetrics(new Float64Array([0.1, -0.5, 0.2, 1]), { ppy: 252 });
  near(m2.maxDD, -0.5, 1e-12);
  assert.equal(m2.ddPeak, 1);
  assert.equal(m2.ddTrough, 2);
  assert.equal(m2.ddRecovery, 4);
});

test('probabilistic and deflated Sharpe behave', () => {
  // A higher Sharpe or a longer record is more convincing.
  assert.ok(probabilisticSharpe(0.1, 500, 0, 3) > probabilisticSharpe(0.05, 500, 0, 3));
  assert.ok(probabilisticSharpe(0.05, 2000, 0, 3) > probabilisticSharpe(0.05, 200, 0, 3));
  near(probabilisticSharpe(0, 100, 0, 3), 0.5, 1e-12);
  // Fat tails and negative skew make it less convincing.
  assert.ok(probabilisticSharpe(0.1, 500, -1, 8) < probabilisticSharpe(0.1, 500, 0, 3));
  // The more you try, the higher the Sharpe luck alone hands you.
  assert.ok(expectedMaxSharpe(100, 0.01) > expectedMaxSharpe(10, 0.01));
  assert.equal(expectedMaxSharpe(1, 0.01), 0);
});

test('the sweep scores every valid pair, picks the best in-sample and deflates it', () => {
  const res = sweep(SERIES, { strategy: 'sma', params: {}, ppy: 252, costBps: 5 });
  const valid = res.combos.filter(c => c.valid);
  assert.ok(valid.length > 40);
  assert.ok(res.combos.some(c => !c.valid), 'fast ≥ slow pairs are skipped');
  assert.ok(valid.every(c => c.is.sharpe <= res.best.is.sharpe));
  assert.ok(res.deflated >= 0 && res.deflated <= 1);
  assert.ok(res.luckySharpe > 0);
  assert.equal(res.trials, valid.length);
  // All pairs start on the same day, so they're compared fairly.
  const starts = new Set(valid.map(c => c.full.periods));
  assert.equal(starts.size, 1);
});

test('trades are round trips with returns that compound the daily ones', () => {
  const res = runBacktest(SERIES, { strategy: 'sma', params: { fast: 20, slow: 100 }, ppy: 252, allowShort: true });
  assert.ok(res.trades.length > 5);
  assert.ok(res.trades.some(t => t.side === -1) && res.trades.some(t => t.side === 1));
  const total = res.trades.reduce((g, t) => g * (1 + t.ret), 1);
  near(total, res.equity[res.equity.length - 1], 1e-9, 'always in the market, so trades cover every day');
});

test('monthly table compounds days into months and years', () => {
  const rows = monthlyTable([0.1, 0.1, -0.5, 0.2], ['2023-12-29', '2024-01-02', '2024-01-03', '2024-02-01']);
  assert.equal(rows.length, 2);
  near(rows[0].months[11], 0.1, 1e-12);
  near(rows[1].months[0], 1.1 * 0.5 - 1, 1e-12);
  near(rows[1].total, 1.1 * 0.5 * 1.2 - 1, 1e-12);
  assert.equal(rows[1].months[5], null);
});

test('delta hedging: fair vol makes nothing on average; vol edge shows up as profit', () => {
  const base = { S: 100, K: 100, days: 63, r: 4, implied: 20, realized: 20, type: 'call', side: 'short', paths: 3000, seed: 2 };
  const fair = simulateHedge(base);
  near(fair.mean, 0, 4 * fair.se, 'no edge');
  assert.ok(fair.sd < fair.premium / 4, 'hedging removes most of the risk');
  near(fair.sd, fair.ruleOfThumb, fair.ruleOfThumb * 0.3, 'Derman–Kamal rule of thumb');
  const edge = simulateHedge({ ...base, implied: 25, hedgeWith: 'realized' });
  near(edge.mean, edge.theory, 4 * edge.se + 2, 'locks in price(implied) − price(realized)');
  assert.ok(edge.theory > 0);
  const weekly = simulateHedge({ ...base, every: 5 });
  assert.ok(weekly.sd > fair.sd * 1.5, 'hedging less often leaves more risk');
  const long = simulateHedge({ ...base, side: 'long', implied: 25, realized: 20 });
  assert.ok(long.mean < 0, 'buying expensive vol loses');
  const h = histogram([1, 2, 2, 3, 10], 3);
  assert.deepEqual(h.map(b => b.count), [4, 0, 1]);
});
