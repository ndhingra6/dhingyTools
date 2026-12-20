// Backtest page: pick prices (simulated or your own file) and a trading
// rule, and see growth, drawdowns, trades, monthly returns and every metric
// against buy and hold, plus a parameter sweep that shows how much of a good
// result could be luck.
import { h, clear, put, num, money, pct, pctSigned, numberField, seg, selectField, check, debounce, tile, longDate, monthName, plural } from './ui.js';
import { STRATEGIES, defaultParams, runBacktest, drawdowns, monthlyTable, sweep } from './backtest.js';
import { simulatePrices, parseCsv } from './data.js';
import { lineChart, tableView, heatmap, divergingKey, divergingFill, strongFill, sampleIndexes } from './chart.js';

const STRAT_IDS = ['sma', 'momentum', 'breakout', 'rsi', 'bollinger', 'buyhold'];
let simCache = null;

export function renderBacktest(main, ctx) {
  const st = ctx.state.backtest;
  if (!STRATEGIES[st.strategy]) st.strategy = 'sma';
  const params = () => ({ ...defaultParams(st.strategy), ...(st.params[st.strategy] || {}) });
  const setParam = (k, v) => { st.params[st.strategy] = { ...params(), [k]: v }; };

  function series() {
    if (st.source === 'csv' && st.csv) return st.csv;
    if (!simCache || simCache.seed !== st.seed) simCache = { seed: st.seed, data: simulatePrices({ seed: st.seed }) };
    return simCache.data;
  }

  const update = debounce(() => paint(), 120);
  const changed = () => { ctx.save(); update(); };

  /* ---------- Data row ---------- */

  const fileIn = h('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv', class: 'sr', id: 'csv-file', tabindex: '-1' });
  fileIn.addEventListener('change', async () => {
    const file = fileIn.files?.[0];
    fileIn.value = '';
    if (!file) return;
    if (file.size > 20e6) { ctx.toast('That file is over 20 MB. Use daily prices for one stock or index.'); return; }
    const res = parseCsv(await file.text(), file.name.replace(/\.[^.]+$/, ''));
    if (res.error) { ctx.toast(res.error); return; }
    st.csv = res;
    st.source = 'csv';
    ctx.save(true);
    ctx.toast(`Loaded ${plural(res.dates.length, 'row')} from ${file.name}${res.skipped ? ` (${plural(res.skipped, 'row')} skipped)` : ''}, using “${res.closeCol}”.`);
    paintData(); paint();
  });
  const dataRow = h('div', { class: 'filter-row' });
  const dataInfo = h('p', { class: 'muted small data-info' });

  function paintData() {
    clear(dataRow);
    dataRow.append(
      h('span', { class: 'field-label' }, 'Prices'),
      seg({
        label: 'Prices', options: [['sim', 'Simulated'], ['csv', 'My price file']], get: () => st.source,
        set: v => { st.source = v; ctx.save(); paintData(); if (v === 'csv' && !st.csv) fileIn.click(); else paint(); },
      }),
    );
    if (st.source === 'sim') {
      const f = numberField({ label: 'Seed', get: () => st.seed, set: v => { st.seed = Math.round(v); changed(); paintInfo(); }, step: 1, min: 0, max: 1e9 });
      f.classList.add('inline');
      dataRow.append(f, h('button', { type: 'button', class: 'btn small ghost', on: { click: () => { st.seed = Math.floor(Math.random() * 1e6); ctx.save(); paintData(); paint(); } } }, 'New market'));
    } else {
      dataRow.append(h('label', { class: 'btn small', for: 'csv-file', tabindex: '0', role: 'button', on: { keydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } } } }, st.csv ? 'Load another file' : 'Load a price file'), fileIn);
    }
    paintInfo();
  }

  function paintInfo() {
    const s = series();
    clear(dataInfo);
    if (st.source === 'csv' && !st.csv) {
      dataInfo.append('Load a CSV of daily prices: from Yahoo Finance (Historical Data, then Download), Stooq or Nasdaq.com, or any file with a Date and a Close column. It’s read on this device and never uploaded. Until then, the simulated market is shown.');
      return;
    }
    dataInfo.append(
      h('strong', {}, s.name), ` · ${plural(s.dates.length, 'price')}, ${longDate(s.dates[0])} to ${longDate(s.dates[s.dates.length - 1])}`,
      s.simulated ? ' · made up by a two-regime random model, so results say nothing about real markets' : ` · column “${s.closeCol}”, ${s.ppy === 252 ? 'daily' : s.ppy === 52 ? 'weekly' : s.ppy === 12 ? 'monthly' : `${s.ppy} a year`}`,
    );
  }

  /* ---------- Controls ---------- */

  const controls = h('section', { class: 'card side' });
  function paintControls() {
    clear(controls);
    const strat = STRATEGIES[st.strategy];
    const p = params();
    const valid = strat.valid(p);
    put(controls,
      h('div', { class: 'card-head' }, h('h2', {}, 'The rule')),
      selectField({ label: 'Strategy', options: STRAT_IDS.map(id => [id, STRATEGIES[id].label]), get: () => st.strategy, set: v => { st.strategy = v; ctx.save(); paintControls(); paint(); } }),
      h('p', { class: 'muted small pad-b' }, strat.blurb),
      strat.params.length ? h('div', { class: 'grid2' }, strat.params.map(q => numberField({
        label: q.label, unit: q.unit === 'days' ? 'days' : '', get: () => p[q.key], min: q.min, max: q.max, step: q.step,
        set: v => { setParam(q.key, q.step === 1 ? Math.round(v) : v); ctx.save(); checkValid(); update(); },
      }))) : null,
      (invalid = h('p', { class: 'warn-text small', hidden: valid }, strat.invalidText || '')),
      st.strategy !== 'buyhold' ? check({ label: 'Allow short selling', hint: 'Bet on falls instead of sitting in cash.', get: () => st.allowShort, set: v => { st.allowShort = v; changed(); } }) : null,
      h('div', { class: 'grid2 top-gap' },
        numberField({ label: 'Trading costs', unit: 'bps', hint: 'Of each trade, for commission and slippage. 5 bps = 0.05%.', get: () => st.costBps, set: v => { st.costBps = v; changed(); }, min: 0, max: 500 }),
        numberField({ label: 'Cash interest', unit: '%', hint: 'Earned on uninvested cash; also the Sharpe ratio’s hurdle.', get: () => st.rf, set: v => { st.rf = v; changed(); }, min: -5, max: 30 }),
        numberField({ label: 'Starting capital', prefix: '$', get: () => st.capital, set: v => { st.capital = v; changed(); }, min: 1 })),
      check({ label: 'Volatility targeting', hint: 'Size the position so its recent volatility matches a target.', get: () => st.volTarget.on, set: v => { st.volTarget.on = v; ctx.save(); vtBox.hidden = !v; update(); } }),
      (vtBox = h('div', { class: 'grid2 top-gap', hidden: !st.volTarget.on },
        numberField({ label: 'Target', unit: '%', get: () => st.volTarget.target, set: v => { st.volTarget.target = v; changed(); }, min: 1, max: 100 }),
        numberField({ label: 'Measured over', unit: 'days', get: () => st.volTarget.lookback, set: v => { st.volTarget.lookback = Math.round(v); changed(); }, min: 5, max: 252, step: 1 }),
        numberField({ label: 'Most leverage', unit: '×', get: () => st.volTarget.maxLev, set: v => { st.volTarget.maxLev = v; changed(); }, min: 0.1, max: 10 }))),
      h('p', { class: 'muted small rule-note' }, 'Signals use closing prices up to each day; the trade happens at that close and earns the next day’s return. No future prices are used.'),
    );
    function checkValid() { invalid.hidden = STRATEGIES[st.strategy].valid(params()); }
  }
  let invalid, vtBox;

  /* ---------- Results ---------- */

  const badge = h('p', { class: 'sim-badge' }, 'Simulated prices');
  const tiles = h('div', { class: 'stats four' });
  const eqHost = h('div'), eqChart = lineChart(eqHost);
  const eqTable = h('div'), eqNote = h('p', { class: 'muted small' });
  const eqTitle = h('h2', {});
  const eqCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, eqTitle, h('span', { class: 'spacer' }),
      seg({ label: 'Scale', small: true, options: [[true, 'Log scale'], [false, 'Linear']], get: () => st.logScale, set: v => { st.logScale = v; ctx.save(); paintEquity(); } })),
    eqNote, eqHost, eqTable);
  const ddHost = h('div'), ddChart = lineChart(ddHost);
  const ddNote = h('p', { class: 'muted small' }), ddTable = h('div');
  const ddCard = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Drawdowns')), ddNote, ddHost, ddTable);
  const pxHost = h('div'), pxChart = lineChart(pxHost);
  const pxNote = h('p', { class: 'muted small' });
  const pxCard = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Price and positions')), pxNote, pxHost);
  const metricsHost = h('div');
  const monthsHost = h('div', { class: 'months-wrap' });
  const tradesHost = h('div');
  const sweepHost = h('div', { class: 'stack-sm' });
  const sweepCard = h('section', { class: 'card' });
  const results = h('div', { class: 'stack' },
    badge, tiles, eqCard, ddCard, pxCard,
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Every number')), metricsHost),
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Monthly returns')), monthsHost),
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Trades')), tradesHost),
    sweepCard);

  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Backtest'), h('p', { class: 'muted' }, 'Run a trading rule over past prices, with costs, and see whether it beats buying and holding.'))),
    h('div', { class: 'card filter-card' }, dataRow, dataInfo),
    h('div', { class: 'cols side-main' }, controls, results),
  );

  let res = null, s = null;

  function paint() {
    s = series();
    badge.hidden = !s.simulated;
    const strat = STRATEGIES[st.strategy];
    const p = params();
    if (!strat.valid(p)) return;
    try {
      res = runBacktest(s, { strategy: st.strategy, params: p, allowShort: st.allowShort, costBps: st.costBps, rf: st.rf, ppy: s.ppy, volTarget: st.volTarget });
    } catch (e) {
      ctx.toast(`Couldn’t run the backtest: ${e.message}`);
      return;
    }
    if (res.returns.length < 2) {
      clear(tiles).append(h('p', { class: 'warn-text' }, `Not enough prices: the rule needs ${plural(strat.warmup(p), 'day')} of history before its first trade.`));
      return;
    }
    paintTiles(); paintEquity(); paintDrawdown(); paintPrice(); paintMetrics(); paintMonths(); paintTrades(); paintSweep();
  }

  function paintTiles() {
    const m = res.metrics, b = res.benchMetrics;
    const vs = (fmt, k) => `Buy and hold: ${fmt(b[k])}`;
    clear(tiles).append(
      tile('Yearly return', pctSigned(m.cagr, 1), vs(x => pctSigned(x, 1), 'cagr')),
      tile('Sharpe ratio', num(m.sharpe, 2), vs(x => num(x, 2), 'sharpe')),
      tile('Worst drawdown', pct(m.maxDD, 1), vs(x => pct(x, 1), 'maxDD')),
      tile('Volatility', pct(m.vol, 1), vs(x => pct(x, 1), 'vol')),
    );
  }

  const xDates = () => [res.startDate, ...res.dates];

  function paintEquity() {
    const dates = xDates();
    const x = dates.map(d => Date.parse(d));
    const eq = Array.from(res.equity, v => v * st.capital), bh = Array.from(res.benchEquity, v => v * st.capital);
    eqTitle.textContent = `Growth of ${money(st.capital, 0)}`;
    eqChart.set({
      x, xType: 'date', xLabels: dates.map(longDate), yLog: st.logScale, height: 320,
      series: [{ name: STRATEGIES[st.strategy].label, slot: 1, values: eq }, { name: 'Buy and hold', slot: 2, values: bh }],
      yFormat: (v, axis) => (axis ? compactMoney(v) : money(v, 0)),
      ariaLabel: `Growth of ${money(st.capital, 0)} with the strategy and with buy and hold, ${longDate(dates[0])} to ${longDate(dates[dates.length - 1])}`,
    });
    const m = res.metrics;
    eqNote.textContent = `From ${longDate(dates[0])}, the first day the rule could trade. ${st.logScale ? 'On a log scale equal heights are equal percentage moves.' : ''} Ends at ${money(eq[eq.length - 1], 0)} against ${money(bh[bh.length - 1], 0)} (${pctSigned(m.totalReturn, 0)} against ${pctSigned(res.benchMetrics.totalReturn, 0)}).`;
    const yearEnds = [];
    for (let i = 0; i < dates.length; i++) if (i === dates.length - 1 || dates[i + 1].slice(0, 4) !== dates[i].slice(0, 4)) yearEnds.push(i);
    clear(eqTable).append(tableView(['Date', 'Strategy', 'Buy and hold'], yearEnds.map(i => [longDate(dates[i]), money(eq[i], 0), money(bh[i], 0)])));
  }

  function paintDrawdown() {
    const dates = xDates();
    const dd = drawdowns(res.equity), bd = drawdowns(res.benchEquity);
    ddChart.set({
      x: dates.map(d => Date.parse(d)), xType: 'date', xLabels: dates.map(longDate), height: 220, zeroLine: true, yMax: 0,
      series: [{ name: STRATEGIES[st.strategy].label, slot: 1, values: Array.from(dd), area: true }, { name: 'Buy and hold', slot: 2, values: Array.from(bd) }],
      yFormat: (v, axis) => pct(v, axis ? 0 : 1),
      ariaLabel: 'Drawdown from the previous peak, strategy and buy and hold',
    });
    const m = res.metrics;
    const peak = dates[m.ddPeak], trough = dates[m.ddTrough];
    ddNote.textContent = m.maxDD < 0
      ? `How far below its last high each one was. The strategy’s worst fall was ${pct(m.maxDD, 1)}, from ${longDate(peak)} to ${longDate(trough)}, and it ${m.ddRecovery >= 0 ? `was back at its high on ${longDate(dates[m.ddRecovery])}` : 'hasn’t got back to that high yet'}. Its longest time under water was ${plural(m.longestDD, 'trading day')}.`
      : 'The strategy never fell below a previous high.';
    const idx = sampleIndexes(dates.length, 40);
    clear(ddTable).append(tableView(['Date', 'Strategy', 'Buy and hold'], idx.map(i => [longDate(dates[i]), pct(dd[i], 1), pct(bd[i], 1)])));
  }

  function paintPrice() {
    const strat = STRATEGIES[st.strategy];
    const from = res.start;
    const dates = s.dates.slice(from);
    const close = s.close.slice(from);
    const ov = strat.overlays(s.close, params()).slice(0, 2);
    const series = [{ name: 'Price', slot: 1, values: close }, ...ov.map((o, i) => ({ name: o.name, slot: i + 2, values: Array.from(o.values).slice(from) }))];
    const bands = [];
    let b = null;
    for (let k = 0; k < res.positions.length; k++) {
      const on = res.positions[k] !== 0;
      if (on && !b) b = { from: k, to: k + 1 };
      else if (on) b.to = k + 1;
      else if (b) { bands.push(b); b = null; }
    }
    if (b) bands.push(b);
    pxChart.set({
      x: dates.map(d => Date.parse(d)), xType: 'date', xLabels: dates.map(longDate), height: 300, yLog: st.logScale,
      series, bands, yFormat: (v, axis) => money(v, axis ? 0 : 2), endLabels: false,
      ariaLabel: 'Price with the strategy’s indicator lines; shaded stretches are days in the market',
    });
    pxNote.textContent = `Shaded stretches are days with a position${st.allowShort ? ' (long or short)' : ''}: ${pct(res.metrics.exposure, 0)} of the time.`;
  }

  function paintMetrics() {
    const m = res.metrics, b = res.benchMetrics;
    const rows = [
      ['Total return', pctSigned(m.totalReturn, 1), pctSigned(b.totalReturn, 1)],
      ['Yearly return (CAGR)', pctSigned(m.cagr, 2), pctSigned(b.cagr, 2)],
      ['Volatility (yearly)', pct(m.vol, 1), pct(b.vol, 1)],
      ['Sharpe ratio', num(m.sharpe, 2), num(b.sharpe, 2)],
      ['Sortino ratio', num(m.sortino, 2), num(b.sortino, 2)],
      ['Chance Sharpe is above 0 (PSR)', pct(m.psr, 0), pct(b.psr, 0)],
      ['Worst drawdown', pct(m.maxDD, 1), pct(b.maxDD, 1)],
      ['Longest time under water', plural(m.longestDD, 'day'), plural(b.longestDD, 'day')],
      ['Calmar ratio', num(m.calmar, 2), num(b.calmar, 2)],
      ['Best day', pctSigned(m.best, 2), pctSigned(b.best, 2)],
      ['Worst day', pctSigned(m.worst, 2), pctSigned(b.worst, 2)],
      ['Skew', num(m.skew, 2), num(b.skew, 2)],
      ['Excess kurtosis', num(m.kurt - 3, 2), num(b.kurt - 3, 2)],
      ['Days that beat cash', pct(m.hitRate, 0), pct(b.hitRate, 0)],
      ['Time in the market', pct(m.exposure, 0), '100%'],
      ['Turnover a year', `${num(m.turnover, 1)}×`, '0×'],
      ['Trades', num(m.trades, 0), '1'],
      ['Winning trades', pct(m.winRate, 0), '—'],
      ['Average win / loss', `${pctSigned(m.avgWin, 1)} / ${pctSigned(m.avgLoss, 1)}`, '—'],
      ['Profit factor', num(m.profitFactor, 2), '—'],
      ['Average trade length', isFinite(m.avgBars) ? plural(Math.round(m.avgBars), 'day') : '—', '—'],
      ['Beta to buy and hold', num(m.beta, 2), '1.00'],
      ['Alpha (yearly)', pctSigned(m.alpha, 2), '—'],
      ['Correlation', num(m.correlation, 2), '1.00'],
    ];
    clear(metricsHost).append(
      h('div', { class: 'tv-wrap' }, h('table', { class: 'data metrics' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), h('th', { scope: 'col', class: 'num' }, 'Strategy'), h('th', { scope: 'col', class: 'num' }, 'Buy and hold'))),
        h('tbody', {}, rows.map(([a, x, y]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', { class: 'num strong' }, x), h('td', { class: 'num' }, y)))))),
      h('p', { class: 'muted small top-gap' }, `Sharpe and Sortino are yearly, over ${num(st.rf, 2)}% cash interest. PSR is the probabilistic Sharpe ratio (Bailey and López de Prado): how sure you can be the true Sharpe is above zero, given how long the test ran and how lopsided and fat-tailed the returns were. Trades are round trips; their returns include costs.`),
    );
  }

  function paintMonths() {
    const rows = monthlyTable(res.returns, res.dates);
    const cell = (v, scale) => h('td', {
      class: `num mcell${v != null && strongFill(v / scale) ? ' strong' : ''}`,
      style: v == null ? null : { background: divergingFill(v / scale) },
    }, v == null ? '' : pctSigned(v, 1));
    clear(monthsHost).append(
      h('table', { class: 'data months' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Year'), Array.from({ length: 12 }, (_, i) => h('th', { scope: 'col', class: 'num' }, monthName(i))), h('th', { scope: 'col', class: 'num' }, 'Year'))),
        h('tbody', {}, rows.map(r => h('tr', {}, h('th', { scope: 'row' }, String(r.year)), r.months.map(v => cell(v, 0.08)), cell(r.total, 0.3))))),
      divergingKey(0.08, v => pctSigned(v, 0), 'Monthly return'),
    );
  }

  function paintTrades() {
    const trades = res.trades.slice().reverse();
    clear(tradesHost);
    if (!trades.length) { tradesHost.append(h('p', { class: 'muted' }, 'The rule never traded.')); return; }
    const show = n => {
      clear(tradesHost);
      const body = trades.slice(0, n).map(t => h('tr', {},
        h('th', { scope: 'row' }, longDate(t.entry)),
        h('td', {}, t.open ? 'still open' : longDate(t.exit)),
        h('td', {}, t.side > 0 ? 'Long' : 'Short'),
        h('td', { class: 'num' }, num(t.bars, 0)),
        h('td', { class: `num strong ${t.ret > 0 ? 'up' : t.ret < 0 ? 'down' : ''}` }, pctSigned(t.ret, 2))));
      put(tradesHost,
        h('p', { class: 'muted small pad-b' }, `${plural(trades.length, 'trade')}, newest first. ${pct(res.metrics.winRate, 0)} made money; the winners averaged ${pctSigned(res.metrics.avgWin, 1)} and the losers ${pctSigned(res.metrics.avgLoss, 1)}.`),
        h('div', { class: 'tv-wrap' }, h('table', { class: 'data' },
          h('thead', {}, h('tr', {}, ['Opened', 'Closed', 'Side', 'Days', 'Return'].map((t, i) => h('th', { scope: 'col', class: i >= 3 ? 'num' : '' }, t)))),
          h('tbody', {}, body))),
        n < trades.length ? h('button', { type: 'button', class: 'show-more', on: { click: () => show(trades.length) } }, `Show all ${num(trades.length, 0)}`) : null);
    };
    show(12);
  }

  /* ---------- Sweep ---------- */

  let sweepView = 'is';
  const runSweepSoon = debounce(() => paintSweep(true), 300);

  function paintSweep(force) {
    const strat = STRATEGIES[st.strategy];
    clear(sweepCard);
    sweepCard.hidden = !strat.sweep;
    if (!strat.sweep) return;
    const g = strat.sweep;
    const label = k => strat.params.find(q => q.key === k).label;
    const splitOut = h('output', {}, `${st.split}%`);
    const split = h('input', { type: 'range', min: '50', max: '90', step: '5', value: String(st.split), id: 'split' });
    split.addEventListener('input', () => { st.split = Number(split.value); splitOut.textContent = `${st.split}%`; ctx.save(); if (st.sweepOn) runSweepSoon(); });
    sweepCard.append(
      h('div', { class: 'card-head' }, h('h2', {}, 'Is it skill or luck?'), h('span', { class: 'badge' }, 'Parameter sweep')),
      h('p', { class: 'small' }, `Tries every pair of ${label(g.x).toLowerCase()} and ${label(g.y).toLowerCase()} on the grid, all from the same start. The pair with the best Sharpe in the first part of the data (in-sample) is the one a researcher would pick; the rest of the data (out-of-sample) shows whether it held up. Trying many pairs makes the best one look better than it is, so its Sharpe is also deflated for the number of tries.`),
      h('div', { class: 'slider' }, h('label', { for: 'split' }, 'In-sample share ', splitOut), split),
      sweepHost,
    );
    if (!st.sweepOn && !force) {
      clear(sweepHost).append(h('button', { type: 'button', class: 'btn primary', on: { click: () => { st.sweepOn = true; ctx.save(); paintSweep(true); } } }, `Run ${num(g.xs.length * g.ys.length, 0)} backtests`));
      return;
    }
    const out = sweep(s, { strategy: st.strategy, params: params(), allowShort: st.allowShort, costBps: st.costBps, rf: st.rf, ppy: s.ppy, volTarget: st.volTarget }, { split: st.split / 100 });
    clear(sweepHost);
    if (!out || out.error || !out.best) { sweepHost.append(h('p', { class: 'warn-text' }, out?.error || 'No pair could be scored.')); return; }
    const best = out.best;
    const cur = params();
    const key = sweepView;
    const vals = out.combos.filter(c => c.valid).map(c => c[key].sharpe).filter(isFinite);
    const scale = Math.max(0.5, ...vals.map(Math.abs));
    const bxi = out.xs.indexOf(best.x), byi = out.ys.indexOf(best.y);
    const cxi = out.xs.indexOf(cur[g.x]), cyi = out.ys.indexOf(cur[g.y]);
    const at = (xi, yi) => out.combos[yi * out.xs.length + xi];
    sweepHost.append(
      h('div', { class: 'stats four' },
        tile('Best in-sample pair', `${best.x} / ${best.y}`, `${label(g.x)} / ${label(g.y)}`.toLowerCase()),
        tile('Its Sharpe', `${num(best.is.sharpe, 2)} → ${num(best.oos.sharpe, 2)}`, `in-sample → out-of-sample (after ${longDate(out.splitDate)})`),
        tile('Luck alone', num(out.luckySharpe, 2), `best Sharpe expected from ${out.trials} tries with no edge`),
        tile('Deflated Sharpe', pct(out.deflated, 0), 'chance the best pair beats luck')),
      h('div', { class: 'card-head sub' },
        seg({ label: 'Color the grid by', small: true, options: [['is', 'In-sample Sharpe'], ['oos', 'Out-of-sample Sharpe']], get: () => sweepView, set: v => { sweepView = v; paintSweep(true); } }),
        h('span', { class: 'spacer' }),
        h('span', { class: 'muted small' }, 'Pick a square to use that pair')),
    );
    const heatHost = h('div');
    sweepHost.append(heatHost);
    heatmap(heatHost, {
      xs: out.xs, ys: out.ys, xLabel: `${label(g.x)} →`, yLabel: `${label(g.y)} ↑`,
      ariaLabel: `${key === 'is' ? 'In-sample' : 'Out-of-sample'} Sharpe ratio for each pair`,
      scale,
      marks: [[bxi, byi]],
      selected: cxi >= 0 && cyi >= 0 ? [cxi, cyi] : null,
      cell: (xi, yi) => {
        const c = at(xi, yi);
        const head = `${label(g.x)} ${c.x}, ${label(g.y).toLowerCase()} ${c.y}`;
        if (!c.valid) return { valid: false, aria: `${head}: not a valid pair` };
        const v = c[key].sharpe;
        return {
          valid: isFinite(v), value: v, label: num(v, 2), head,
          aria: `${head}: Sharpe ${num(c.is.sharpe, 2)} in-sample, ${num(c.oos.sharpe, 2)} out-of-sample${c === best ? ', best in-sample' : ''}. Press to use.`,
          tip: [[num(c.is.sharpe, 2), 'Sharpe in-sample'], [num(c.oos.sharpe, 2), 'Sharpe out-of-sample'], [pctSigned(c.full.cagr, 1), 'yearly return, whole period'], [pct(c.full.maxDD, 1), 'worst drawdown']],
        };
      },
      onPick: (xi, yi) => {
        st.params[st.strategy] = { ...params(), [g.x]: out.xs[xi], [g.y]: out.ys[yi] };
        ctx.save(); paintControls(); paint();
      },
    });
    sweepHost.append(
      divergingKey(scale, v => num(v, 1), 'Sharpe ratio'),
      h('p', { class: 'small' }, verdict(best, out)),
      tableView([label(g.x), label(g.y), 'Sharpe in', 'Sharpe out', 'Yearly return', 'Worst drawdown'],
        out.combos.filter(c => c.valid).map(c => [String(c.x), String(c.y), num(c.is.sharpe, 2), num(c.oos.sharpe, 2), pctSigned(c.full.cagr, 1), pct(c.full.maxDD, 1)]),
        `Show all ${out.trials} pairs`),
    );
  }

  paintData();
  paintControls();
  paint();
}

function verdict(best, out) {
  const drop = best.is.sharpe - best.oos.sharpe;
  const parts = [];
  if (out.deflated < 0.5) parts.push(`After allowing for ${out.trials} tries, the best pair is more likely luck than skill (deflated Sharpe ${pct(out.deflated, 0)}).`);
  else if (out.deflated < 0.95) parts.push(`The best pair beats what luck alone would give, but not convincingly (deflated Sharpe ${pct(out.deflated, 0)}; 95% is the usual bar).`);
  else parts.push(`The best pair clears the bar even after allowing for ${out.trials} tries (deflated Sharpe ${pct(out.deflated, 0)}).`);
  if (drop > 0.3) parts.push(`Its Sharpe fell from ${num(best.is.sharpe, 2)} to ${num(best.oos.sharpe, 2)} on data it wasn’t picked on, the usual sign of fitting noise.`);
  else parts.push(`Out-of-sample its Sharpe was ${num(best.oos.sharpe, 2)}, close to or better than in-sample (${num(best.is.sharpe, 2)}).`);
  return parts.join(' ');
}

function compactMoney(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return `$${num(v / 1e6, a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e4) return `$${num(v / 1e3, 0)}K`;
  return money(v, 0);
}
