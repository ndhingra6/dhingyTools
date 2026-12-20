// Option pricer page: one option priced three ways (Black–Scholes, a
// binomial tree, Monte Carlo), its Greeks, implied volatility from a market
// price, value and Greeks across spot prices, path-dependent options by
// simulation, and how the tree converges.
import { h, clear, put, num, sig, money, pct, numberField, seg, card, debounce, tile } from './ui.js';
import { bsGreeks, bsPrice, scaled, impliedVol, parityGap, payoff } from './bs.js';
import { crr } from './binomial.js';
import { mcEuropean, mcAsian, mcBarrier } from './montecarlo.js';
import { lineChart, tableView, sampleIndexes } from './chart.js';

const YEAR = 365;

export function renderPricer(main, ctx) {
  const st = ctx.state.pricer;
  const opt = () => ({ S: st.S, K: st.K, T: st.days / YEAR, r: st.rate / 100, q: st.div / 100, sigma: st.vol / 100, type: st.type });
  const american = () => st.style === 'american';

  const changed = () => { ctx.save(); refresh(); };
  const fields = [];
  const nf = o => { const f = numberField(o); fields.push(f); return f; };

  const form = h('section', { class: 'card form-card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'The option')),
    h('div', { class: 'seg-row' },
      seg({ label: 'Call or put', options: [['call', 'Call'], ['put', 'Put']], get: () => st.type, set: v => { st.type = v; changed(); } }),
      seg({ label: 'Exercise', options: [['european', 'European'], ['american', 'American']], get: () => st.style, set: v => { st.style = v; changed(); } })),
    h('div', { class: 'grid2' },
      nf({ label: 'Spot price', prefix: '$', get: () => st.S, set: v => { st.S = v; changed(); }, min: 0.01 }),
      nf({ label: 'Strike', prefix: '$', get: () => st.K, set: v => { st.K = v; changed(); }, min: 0.01 }),
      nf({ label: 'Days to expiry', unit: 'days', get: () => st.days, set: v => { st.days = v; changed(); }, min: 0, max: 3650, hint: 'Calendar days; a year is 365.' }),
      nf({ label: 'Volatility', unit: '%', get: () => st.vol, set: v => { st.vol = v; changed(); }, min: 0.1, max: 500, hint: 'Yearly, as a standard deviation.' }),
      nf({ label: 'Risk-free rate', unit: '%', get: () => st.rate, set: v => { st.rate = v; changed(); }, min: -10, max: 50 }),
      nf({ label: 'Dividend yield', unit: '%', get: () => st.div, set: v => { st.div = v; changed(); }, min: 0, max: 50 })),
    h('details', { class: 'more' },
      h('summary', {}, 'Model settings'),
      h('div', { class: 'grid2' },
        nf({ label: 'Tree steps', get: () => st.steps, set: v => { st.steps = Math.round(v); changed(); }, min: 1, max: 5000, step: 1 }),
        nf({ label: 'Monte Carlo paths', get: () => st.paths, set: v => { st.paths = Math.round(v); changed(); }, min: 100, max: 2000000, step: 1000 }),
        nf({ label: 'Random seed', get: () => st.seed, set: v => { st.seed = v; changed(); }, step: 1, hint: 'Same seed, same simulated paths.' }))),
  );

  const resultHost = h('div', { class: 'stack' });
  const ivField = nf({ label: 'Market price of the option', prefix: '$', get: () => st.market, set: v => { st.market = v; ctx.save(); paintIv(); }, min: 0 });
  const ivOut = h('div', { class: 'iv-out', 'aria-live': 'polite' });
  const ivCard = card('Implied volatility',
    h('p', { class: 'muted small pad-b' }, 'The volatility at which Black–Scholes gives the price you see quoted. Traders quote options by it.'),
    ivField, ivOut);

  const chartSeg = seg({
    label: 'What to chart', small: true,
    options: [['value', 'Value'], ['delta', 'Delta'], ['gamma', 'Gamma'], ['theta', 'Theta'], ['vega', 'Vega']],
    get: () => st.chart, set: v => { st.chart = v; ctx.save(); paintCurve(); },
  });
  const curveHost = h('div');
  const curveChart = lineChart(curveHost);
  const curveTable = h('div');
  const curveNote = h('p', { class: 'muted small' });
  const curveCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Across spot prices'), h('span', { class: 'spacer' }), chartSeg),
    curveNote, curveHost, curveTable);

  const exoticHost = h('div', { class: 'stack-sm' });
  const barrierField = nf({ label: 'Barrier level', prefix: '$', get: () => st.barrier, set: v => { st.barrier = v; ctx.save(); paintExoticSoon(); }, min: 0.01 });
  const exoticCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Path-dependent options'), h('span', { class: 'badge' }, 'Monte Carlo')),
    h('p', { class: 'muted small pad-b' }, 'These depend on the whole path of the price, not only where it ends, so there is no Black–Scholes formula. The price is watched once a day.'),
    h('div', { class: 'seg-row' },
      seg({ label: 'Kind', options: [['asian', 'Asian (average price)'], ['barrier', 'Barrier']], get: () => st.exotic, set: v => { st.exotic = v; ctx.save(); paintExotic(); } })),
    h('div', { class: 'grid2 barrier-only' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Barrier is'),
        seg({ label: 'Barrier direction', options: [['up', 'Above spot'], ['down', 'Below spot']], get: () => st.direction, set: v => { st.direction = v; st.barrier = v === 'up' ? Math.round(st.S * 1.15) : Math.round(st.S * 0.85); barrierField.refresh(); ctx.save(); paintExoticSoon(); } })),
      barrierField),
    exoticHost);

  const convHost = h('div');
  const convChart = lineChart(convHost);
  const convNote = h('p', { class: 'muted small' });
  const convCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'How the tree closes in')),
    convNote, convHost);

  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Option pricer'), h('p', { class: 'muted' }, 'Black–Scholes, a binomial tree and Monte Carlo side by side, with the Greeks.'))),
    h('div', { class: 'cols' }, h('div', { class: 'stack' }, form, ivCard), resultHost),
    curveCard,
    h('div', { class: 'cols even' }, exoticCard, convCard),
  );

  /* ---------- Price and Greeks ---------- */

  function paintResult() {
    clear(resultHost);
    const o = opt();
    const g = bsGreeks(o);
    const tree = crr({ ...o, american: american(), steps: st.steps });
    const mc = mcEuropean({ ...o, paths: st.paths, seed: st.seed });
    const isAm = american();
    const headline = isAm ? tree.price : g.price;
    const euTree = isAm ? crr({ ...o, steps: st.steps }) : tree;
    const rows = [
      ['Black–Scholes', money(g.price, 4), isAm ? 'European, for comparison' : 'Closed-form formula'],
      [`Binomial tree, ${num(st.steps, 0)} steps`, money(tree.price, 4), isAm ? 'Checks for early exercise at every node' : `${diff(tree.price, g.price)} from Black–Scholes`],
      [`Monte Carlo, ${num(mc.paths, 0)} paths`, `${money(mc.price, 4)} ± ${num(1.96 * mc.se, 4)}`, isAm ? 'European; can’t exercise early' : `95% range ${money(mc.lo, 3)} to ${money(mc.hi, 3)}`],
    ];
    const hero = h('section', { class: 'card result' },
      h('div', { class: 'result-top' },
        h('span', { class: 'field-label' }, `${isAm ? 'American' : 'European'} ${st.type} value`),
        h('span', { class: 'hero-num' }, money(headline, headline < 1 ? 4 : 2)),
        h('span', { class: 'muted' }, `${money(headline * 100, 2)} for one contract of 100 shares`)),
      h('table', { class: 'parts' },
        h('tbody', {}, rows.map(([a, b, c]) => h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'part-name' }, a, h('small', { class: 'muted' }, c))), h('td', { class: 'num' }, b))))),
      isAm
        ? h('p', { class: 'note' }, h('strong', {}, `Early exercise is worth ${money(tree.price - euTree.price, 4)}`), ` a share: the American ${st.type} on the tree against the European one on the same tree.${st.type === 'call' && st.div === 0 ? ' With no dividends an American call is never worth exercising early, so this is zero.' : ''}`)
        : h('p', { class: 'note' }, 'Put–call parity: call − put = S·e', h('sup', {}, '−qT'), ' − K·e', h('sup', {}, '−rT'), `. Both sides come to ${money(parityAt(o), 4)}${Math.abs(parityGap(o)) < 1e-9 ? '' : `, ${num(parityGap(o), 6)} apart`}.`),
    );
    resultHost.append(hero, greeksCard(o, g, tree));
  }

  function greeksCard(o, g, tree) {
    const isAm = american();
    let G;
    if (isAm) {
      // Delta, gamma and theta come off the tree; vega and rho by re-pricing it.
      const bump = (over, hgt) => (crr({ ...o, ...over(hgt), american: true, steps: st.steps }).price - crr({ ...o, ...over(-hgt), american: true, steps: st.steps }).price) / (2 * hgt);
      G = {
        delta: tree.delta, gamma: tree.gamma, theta: tree.theta / YEAR,
        vega: bump(e => ({ sigma: o.sigma + e }), 0.001) / 100,
        rho: bump(e => ({ r: o.r + e }), 0.0001) / 100,
        vanna: NaN, volga: NaN,
      };
    } else G = scaled(g);
    const rows = [
      ['Delta', num(G.delta, 4), 'Change in value for a $1 move in the stock. Also the shares to hold to hedge one option.'],
      ['Gamma', sig(G.gamma, 4), 'Change in delta for a $1 move. Large near the strike close to expiry.'],
      ['Theta', money(G.theta, 4), 'Value lost to one calendar day passing, all else equal.'],
      ['Vega', money(G.vega, 4), 'Change in value if volatility rises one percentage point.'],
      ['Rho', money(G.rho, 4), 'Change in value if the risk-free rate rises one percentage point.'],
    ];
    if (!isAm) {
      rows.push(['Vanna', sig(G.vanna, 3), 'Change in delta for one point more volatility.']);
      rows.push(['Volga', `$${sig(G.volga, 3)}`, 'Change in vega for one point more volatility.']);
    }
    return card(h('h2', {}, 'Greeks', h('small', { class: 'muted' }, isAm ? ' from the tree' : ' per share')),
      h('table', { class: 'greeks' },
        h('tbody', {}, rows.map(([a, b, c]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', { class: 'num strong' }, b), h('td', { class: 'muted small' }, c))))));
  }

  /* ---------- Implied volatility ---------- */

  function paintIv() {
    clear(ivOut);
    const o = opt();
    if (!(o.T > 0)) { ivOut.append(h('p', { class: 'muted' }, 'Needs some time to expiry.')); return; }
    const res = impliedVol({ ...o, price: st.market });
    if (res.error) { ivOut.append(h('p', { class: 'warn-text' }, res.error)); return; }
    const iv = res.sigma * 100;
    put(ivOut,
      h('div', { class: 'iv-line' },
        h('span', { class: 'iv-num' }, `${num(iv, 2)}%`),
        h('span', { class: 'muted small' }, `${iv > st.vol ? 'above' : iv < st.vol ? 'below' : 'equal to'} the ${num(st.vol, 2)}% you entered · found in ${res.iterations} Newton steps`)),
      h('button', {
        type: 'button', class: 'btn small soft',
        on: { click: () => { st.vol = Math.round(iv * 100) / 100; for (const f of fields) f.refresh(); changed(); } },
      }, 'Use this volatility'),
      american() ? h('p', { class: 'muted small' }, 'Worked out with the European formula.') : null,
    );
  }

  /* ---------- Curve across spot ---------- */

  function paintCurve() {
    const o = opt();
    const isAm = american();
    const lo = Math.max(0.01, Math.min(st.S, st.K) * 0.6), hi = Math.max(st.S, st.K) * 1.4;
    const xs = Array.from({ length: 121 }, (_, i) => lo + (hi - lo) * i / 120);
    const what = st.chart;
    const half = st.days / 2;
    const at = (S, days) => {
      const T = days / YEAR;
      if (isAm) {
        const t = crr({ ...o, S, T, american: true, steps: 150 });
        if (what === 'value') return t.price;
        if (what === 'delta') return t.delta;
        if (what === 'gamma') return t.gamma;
        if (what === 'theta') return t.theta / YEAR;
        const up = crr({ ...o, S, T, sigma: o.sigma + 0.005, american: true, steps: 150 }).price;
        const dn = crr({ ...o, S, T, sigma: Math.max(0.0001, o.sigma - 0.005), american: true, steps: 150 }).price;
        return up - dn; // ±0.5 vol point apart: the change for one point
      }
      const g = scaled(bsGreeks({ ...o, S, T }));
      return what === 'value' ? g.price : g[what];
    };
    const series = [
      { name: `Today (${num(st.days, 0)} days left)`, slot: 1, values: xs.map(S => at(S, st.days)) },
      { name: `Halfway (${num(half, 0)} days left)`, slot: 2, values: xs.map(S => at(S, half)) },
    ];
    if (what === 'value') series.push({ name: 'At expiry', slot: 3, values: xs.map(S => payoff(st.type, S, st.K)) });
    const fmt = what === 'value' || what === 'theta' || what === 'vega' ? (v, axis) => money(v, axis ? (Math.abs(v) < 1 && v !== 0 ? 2 : 0) : 3) : (v, axis) => num(v, axis ? 2 : 4);
    const refX = st.S === st.K ? [{ x: st.S, label: `Spot = strike ${money(st.S, 0)}` }] : [{ x: st.S, label: `Spot ${money(st.S, 0)}` }, { x: st.K, label: `Strike ${money(st.K, 0)}` }];
    curveChart.set({
      x: xs, series, yFormat: fmt, xFormat: (v, axis) => money(v, axis ? 0 : 2), refX, zeroLine: what !== 'value',
      ariaLabel: `${what} of the ${st.type} across spot prices from ${money(lo, 0)} to ${money(hi, 0)}`, height: 300,
    });
    const units = { value: 'a share', delta: 'per $1 move', gamma: 'per $1 move', theta: 'per day', vega: 'per vol point' };
    curveNote.textContent = `${what[0].toUpperCase() + what.slice(1)} ${units[what]}${isAm ? ', from a 150-step tree' : ''}.${what === 'gamma' ? ' Gamma peaks at the strike and gets sharper as expiry nears.' : what === 'theta' ? ' Time decay is fastest at the strike.' : ''}`;
    const idx = sampleIndexes(xs.length, 25);
    clear(curveTable).append(tableView(['Spot', ...series.map(s => s.name)], idx.map(i => [money(xs[i], 2), ...series.map(s => fmt(s.values[i]))])));
  }

  /* ---------- Exotics ---------- */

  function paintExotic() {
    exoticCard.querySelector('.barrier-only').hidden = st.exotic !== 'barrier';
    clear(exoticHost);
    const o = opt();
    const steps = Math.max(1, Math.round(st.days));
    if (!(o.T > 0)) { exoticHost.append(h('p', { class: 'muted' }, 'Needs some time to expiry.')); return; }
    const vanilla = bsPrice(o);
    if (st.exotic === 'asian') {
      const r = mcAsian({ ...o, steps, paths: st.exoticPaths, seed: st.seed });
      exoticHost.append(
        h('div', { class: 'stats three' },
          tile('Asian option', money(r.price, 4), `± ${num(1.96 * r.se, 4)} (95%)`),
          tile('Plain option', money(vanilla, 4), 'Black–Scholes'),
          tile('Error shrunk by', `${num(r.plain.se / r.se, 0)}×`, 'with a control variate')),
        h('p', { class: 'small' }, `Pays on the average of ${steps} daily prices, which swings less than the last price, so it costs less than the plain option. Without help the simulation’s error is ${money(1.96 * r.plain.se, 4)}; using the geometric average, whose price has a formula (${money(r.geometric, 4)}), as a control variate cuts it to ${money(1.96 * r.se, 4)}.`),
      );
    } else {
      const up = st.direction === 'up';
      const r = mcBarrier({ ...o, barrier: st.barrier, direction: st.direction, steps, paths: st.exoticPaths, seed: st.seed });
      exoticHost.append(
        h('div', { class: 'stats three' },
          tile(`${up ? 'Up' : 'Down'}-and-out`, money(r.knockOut.price, 4), `± ${num(1.96 * r.knockOut.se, 4)}`),
          tile(`${up ? 'Up' : 'Down'}-and-in`, money(r.knockIn.price, 4), `± ${num(1.96 * r.knockIn.se, 4)}`),
          tile('Touched the barrier', pct(r.hitRate, 1), `of ${num(r.paths, 0)} paths`)),
        h('p', { class: 'small' }, `A knock-out ${st.type} dies if the price ever closes ${up ? 'at or above' : 'at or below'} ${money(st.barrier, 2)}; a knock-in only comes alive if it does. Together they are the plain option: ${money(r.knockOut.price, 4)} + ${money(r.knockIn.price, 4)} = ${money(r.vanilla.price, 4)} on these paths (Black–Scholes says ${money(vanilla, 4)}).`),
      );
    }
  }
  const paintExoticSoon = debounce(paintExotic, 250);

  /* ---------- Convergence ---------- */

  function paintConvergence() {
    const o = opt();
    const bs = bsPrice(o);
    const n = 150;
    const xs = Array.from({ length: n }, (_, i) => i + 1);
    const vals = xs.map(k => crr({ ...o, steps: k }).price);
    convChart.set({
      x: xs, series: [{ name: 'Binomial tree', slot: 1, values: vals }],
      refY: [{ y: bs, label: `Black–Scholes ${money(bs, 3)}` }],
      yFormat: (v, axis) => money(v, axis ? 2 : 4), xFormat: (v, axis) => (axis ? num(v, 0) : `${num(v, 0)} steps`),
      ariaLabel: 'European option price on the binomial tree for 1 to 150 steps, against Black–Scholes', height: 240, endLabels: false,
    });
    convNote.textContent = `European ${st.type} priced on trees of 1 to ${n} steps. The price zig-zags toward Black–Scholes as the steps grow; at ${n} steps it is ${diff(vals[n - 1], bs)} away.`;
  }

  const refreshSlow = debounce(() => { paintCurve(); paintExotic(); paintConvergence(); }, 200);
  function refresh() {
    paintResult();
    paintIv();
    refreshSlow();
  }

  paintResult();
  paintIv();
  paintCurve();
  paintExotic();
  paintConvergence();
}

function parityAt(o) {
  return o.S * Math.exp(-o.q * o.T) - o.K * Math.exp(-o.r * o.T);
}

function diff(a, b) {
  const d = a - b;
  return `${d >= 0 ? '+' : '−'}${num(Math.abs(d), 4)}`;
}
