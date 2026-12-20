// Delta-hedging page: sell (or buy) an option at one volatility, let the
// stock move with another, rebalance the hedge every few days, and see the
// spread of results over thousands of paths.
import { h, clear, num, money, moneySigned, numberField, seg, debounce, tile, plural } from './ui.js';
import { simulateHedge, histogram } from './hedge.js';
import { histogramChart, tableView } from './chart.js';

const FREQS = [[1, 'Daily'], [2, 'Every 2 days'], [5, 'Weekly'], [10, 'Every 2 weeks'], [21, 'Monthly']];

export function renderHedge(main, ctx) {
  const st = ctx.state.hedge;
  const changed = () => { ctx.save(); update(); };
  const nf = o => numberField(o);

  const form = h('section', { class: 'card form-card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'The trade')),
    h('div', { class: 'seg-row' },
      seg({ label: 'Sell or buy the option', options: [['short', 'Sell the option'], ['long', 'Buy the option']], get: () => st.side, set: v => { st.side = v; changed(); } }),
      seg({ label: 'Call or put', options: [['call', 'Call'], ['put', 'Put']], get: () => st.type, set: v => { st.type = v; changed(); } })),
    h('div', { class: 'grid2' },
      nf({ label: 'Stock price', prefix: '$', get: () => st.S, set: v => { st.S = v; changed(); }, min: 0.01 }),
      nf({ label: 'Strike', prefix: '$', get: () => st.K, set: v => { st.K = v; changed(); }, min: 0.01 }),
      nf({ label: 'Trading days to expiry', unit: 'days', hint: '252 trading days make a year.', get: () => st.days, set: v => { st.days = Math.round(v); changed(); }, min: 1, max: 756, step: 1 }),
      nf({ label: 'Risk-free rate', unit: '%', get: () => st.rate, set: v => { st.rate = v; changed(); }, min: -10, max: 50 }),
      nf({ label: 'Volatility it’s priced at', unit: '%', hint: 'Implied: what the option trades for.', get: () => st.implied, set: v => { st.implied = v; changed(); }, min: 1, max: 300 }),
      nf({ label: 'Volatility the stock has', unit: '%', hint: 'Realized: how much it really moves.', get: () => st.realized, set: v => { st.realized = v; changed(); }, min: 1, max: 300 })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Rebalance the hedge'),
      seg({ label: 'Rebalance the hedge', small: true, options: FREQS, get: () => st.every, set: v => { st.every = v; changed(); } })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Work out delta with'),
      seg({ label: 'Delta from', small: true, options: [['implied', 'Implied volatility'], ['realized', 'Realized volatility']], get: () => st.hedgeWith, set: v => { st.hedgeWith = v; changed(); } }),
      h('span', { class: 'field-hint' }, 'In practice you only know the implied one. The realized one shows the theory.')),
    h('details', { class: 'more' },
      h('summary', {}, 'More settings'),
      h('div', { class: 'grid2' },
        nf({ label: 'Stock’s expected return', unit: '%', hint: 'Its real-world drift. Try changing it: a hedged option barely notices.', get: () => st.drift, set: v => { st.drift = v; changed(); }, min: -50, max: 100 }),
        nf({ label: 'Dividend yield', unit: '%', get: () => st.div, set: v => { st.div = v; changed(); }, min: 0, max: 30 }),
        nf({ label: 'Trading costs', unit: 'bps', hint: 'Of each stock trade.', get: () => st.costBps, set: v => { st.costBps = v; changed(); }, min: 0, max: 200 }),
        nf({ label: 'Paths', get: () => st.paths, set: v => { st.paths = Math.round(v); changed(); }, min: 100, max: 50000, step: 100 }),
        nf({ label: 'Random seed', get: () => st.seed, set: v => { st.seed = v; changed(); }, step: 1 }))),
  );

  const tiles = h('div', { class: 'stats four' });
  const histHost = h('div');
  const chart = histogramChart(histHost);
  const histNote = h('p', { class: 'muted small' });
  const histTable = h('div');
  const freqHost = h('div');
  const explain = h('div', { class: 'small prose' });

  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Delta hedging'), h('p', { class: 'muted' }, 'Trade an option, hedge it with the stock, and see what volatility does to the result.'))),
    h('div', { class: 'cols' }, form, h('div', { class: 'stack' },
      tiles,
      h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Profit or loss on one contract')), histNote, histHost, histTable),
      h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'How often to rebalance')), freqHost),
      h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'What’s going on')), explain))),
  );

  const opts = extra => ({
    S: st.S, K: st.K, days: st.days, r: st.rate, q: st.div, drift: st.drift, implied: st.implied, realized: st.realized,
    type: st.type, side: st.side, every: st.every, hedgeWith: st.hedgeWith, costBps: st.costBps, paths: st.paths, seed: st.seed, mult: 100, ...extra,
  });

  function paint() {
    const r = simulateHedge(opts());
    const short = st.side === 'short';
    clear(tiles).append(
      tile('Average result', moneySigned(r.mean), `± ${money(1.96 * r.se)} (95%)`),
      tile('Theory', moneySigned(r.theory), 'price at implied − price at realized'),
      tile('Spread of results', money(r.sd), `standard deviation · rule of thumb ${money(r.ruleOfThumb)}`),
      tile('Worst 5%', moneySigned(r.p5), `of ${num(st.paths, 0)} paths end below this`),
    );
    chart.set({
      bins: histogram(r.pnl, 40), unit: 'paths', height: 260,
      xFormat: (v, axis) => moneySigned(v, axis ? 0 : 2),
      refX: [{ x: r.mean, label: `Average ${moneySigned(r.mean, 0)}` }, { x: r.theory, label: `Theory ${moneySigned(r.theory, 0)}` }],
      ariaLabel: `Histogram of profit or loss over ${st.paths} simulated paths`,
    });
    histNote.textContent = `${short ? 'You sold' : 'You bought'} one contract (100 shares) for ${money(r.premium)} and hedged it ${FREQS.find(f => f[0] === st.every)[1].toLowerCase()}, ${plural(r.rebalances, 'time')} in all, trading about ${num(r.sharesTraded, 0)} shares on average. Results are in today’s money.`;
    const bins = histogram(r.pnl, 12);
    clear(histTable).append(tableView(['Result from', 'to', 'Paths'], bins.map(b => [moneySigned(b.lo), moneySigned(b.hi), num(b.count, 0)])));
    paintFreqs();
    paintExplain(r);
  }

  function paintFreqs() {
    const n = Math.min(st.paths, 1000);
    const rows = FREQS.filter(([e]) => e < st.days || e === 1).map(([every, name]) => {
      const x = simulateHedge(opts({ every, paths: n }));
      return [name, num(x.rebalances, 0), moneySigned(x.mean), money(x.sd), money(x.ruleOfThumb), moneySigned(x.p5)];
    });
    clear(freqHost).append(
      h('p', { class: 'muted small pad-b' }, `Each row runs ${num(n, 0)} paths. Hedging twice as often cuts the spread by about √2, but every rebalance costs a trade.`),
      h('div', { class: 'tv-wrap' }, h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Rebalance', 'Trades', 'Average', 'Spread', 'Rule of thumb', 'Worst 5%'].map((t, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
        h('tbody', {}, rows.map(r => h('tr', {}, h('th', { scope: 'row' }, r[0]), r.slice(1).map((c, i) => h('td', { class: `num${i === 2 ? ' strong' : ''}` }, c)))))),
      ),
    );
  }

  function paintExplain(r) {
    const edge = st.implied - st.realized;
    const short = st.side === 'short';
    const makes = (short && edge > 0) || (!short && edge < 0);
    clear(explain).append(
      h('p', {}, edge === 0
        ? 'The option is priced at the volatility the stock really has, so hedging should make nothing on average. What’s left is the noise from hedging only every so often.'
        : `The option is priced at ${num(st.implied, 1)}% but the stock moves at ${num(st.realized, 1)}%, so ${short ? 'selling' : 'buying'} it and hedging ${makes ? 'makes' : 'loses'} money on average: Black–Scholes says about ${moneySigned(r.theory)} a contract, the price at implied volatility less the price at realized.`),
      h('p', {}, `The stock’s expected return (${num(st.drift, 1)}%) hardly matters: the hedge cancels the direction, and only how much the price moves counts. That is the idea behind Black–Scholes.`),
      h('p', {}, st.hedgeWith === 'implied'
        ? 'With delta from implied volatility, the profit comes in where gamma is: paths that sit near the strike near expiry make or lose much more than paths that run away from it. That’s why the spread is wide even with daily hedging.'
        : 'With delta from the stock’s true volatility, each path locks in close to the theory figure, and what’s left is only the error from hedging in steps.'),
      h('p', { class: 'muted' }, `Rule of thumb (Derman and Kamal): spread ≈ √(π/4) × vega × volatility ÷ √(number of rebalances) = ${money(r.ruleOfThumb)}.`),
    );
  }

  const update = debounce(paint, 200);
  paint();
}
