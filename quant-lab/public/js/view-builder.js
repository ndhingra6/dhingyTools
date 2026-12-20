// Strategy builder page: put calls, puts and stock together and see the
// profit or loss at any price, today, on a later day, or at expiry, with
// the breakevens, best and worst case, chance of profit and Greeks.
import { h, clear, num, money, moneySigned, pct, numberField, seg, debounce, tile, plural } from './ui.js';
import {
  PRESETS, buildPreset, fairPremium, netDebit, firstExpiry, priceRange, curve,
  breakevens, extremes, positionGreeks, probabilityOfProfit,
} from './strategy.js';
import { lineChart, tableView, sampleIndexes } from './chart.js';

export function renderBuilder(main, ctx) {
  const st = ctx.state.builder;
  const market = () => ({ spot: st.spot, rate: st.rate, div: st.div, mult: st.mult });
  if (!st.legs) st.legs = buildPreset(st.preset, market(), { days: st.days, iv: st.iv });

  const reprice = leg => { if (!leg.fixed) leg.premium = round4(fairPremium(leg, market())); };
  const repriceAll = () => st.legs.forEach(reprice);
  const changed = () => { ctx.save(); paint(); };
  const marketFields = [];
  const mf = o => { const f = numberField(o); marketFields.push(f); return f; };

  const presetSel = h('select', { id: 'preset', 'aria-label': 'Strategy' }, PRESETS.map(p => h('option', { value: p.id, text: p.label })));
  presetSel.value = st.preset;
  presetSel.addEventListener('change', () => loadPreset(presetSel.value));

  const setup = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Market and starting point')),
    h('div', { class: 'grid4' },
      mf({ label: 'Stock price', prefix: '$', get: () => st.spot, set: v => { st.spot = v; repriceAll(); paintLegs(); changed(); }, min: 0.01 }),
      mf({ label: 'Risk-free rate', unit: '%', get: () => st.rate, set: v => { st.rate = v; repriceAll(); paintLegs(); changed(); }, min: -10, max: 50 }),
      mf({ label: 'Dividend yield', unit: '%', get: () => st.div, set: v => { st.div = v; repriceAll(); paintLegs(); changed(); }, min: 0, max: 50 }),
      mf({ label: 'Contract size', unit: 'shares', get: () => st.mult, set: v => { st.mult = Math.round(v); changed(); }, min: 1, max: 10000, step: 1 })),
    h('div', { class: 'preset-row' },
      h('div', { class: 'field grow' }, h('label', { class: 'field-label', for: 'preset' }, 'Ready-made strategy'), presetSel),
      mf({ label: 'Days to expiry', unit: 'days', get: () => st.days, set: v => { st.days = v; ctx.save(); }, min: 1, max: 3650 }),
      mf({ label: 'Volatility', unit: '%', get: () => st.iv, set: v => { st.iv = v; ctx.save(); }, min: 1, max: 500 }),
      h('button', { type: 'button', class: 'btn', on: { click: () => loadPreset(presetSel.value) } }, 'Load strategy')),
  );

  const legsHost = h('div', { class: 'legs' });
  const legsCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Legs'), h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn small', on: { click: addLeg } }, '+ Add leg'),
      h('button', {
        type: 'button', class: 'btn small ghost', title: 'Set every premium to its Black–Scholes value at today’s price',
        on: { click: () => { st.legs.forEach(l => { l.fixed = false; reprice(l); }); paintLegs(); changed(); ctx.toast('Premiums reset to today’s fair values.'); } },
      }, 'Reprice all')),
    h('p', { class: 'muted small pad-b' }, 'Premiums fill in with the Black–Scholes value. Type over one to use the price you really paid or got; it then stays put.'),
    legsHost);

  const statsHost = h('div', { class: 'stats five' });
  const greeksHost = h('div', { class: 'stats four' });
  const sliders = h('div', { class: 'sliders' });
  const chartHost = h('div');
  const chart = lineChart(chartHost);
  const tableHost = h('div');
  const chartNote = h('p', { class: 'muted small' });
  const chartCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', {}, 'Profit or loss by stock price')),
    sliders, chartNote, chartHost, tableHost);

  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Strategy builder'), h('p', { class: 'muted' }, 'Combine calls, puts and stock, and see what the position makes or loses at any price.'))),
    setup, legsCard, statsHost, chartCard, h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Position Greeks'), h('span', { class: 'muted small' }, `today, for the whole position`)), greeksHost),
  );

  function loadPreset(id) {
    st.preset = id;
    st.legs = buildPreset(id, market(), { days: st.days, iv: st.iv });
    st.elapsed = 0; st.ivShift = 0;
    paintSliders(); paintLegs(); changed();
  }

  function addLeg() {
    if (st.legs.length >= 12) { ctx.toast('Up to 12 legs.'); return; }
    const leg = { kind: 'call', qty: 1, strike: Math.round(st.spot), days: st.days, iv: st.iv, premium: 0, fixed: false };
    reprice(leg);
    st.legs.push(leg);
    paintLegs(); changed();
    legsHost.querySelector('.leg:last-child select')?.focus();
  }

  /* ---------- Legs ---------- */

  function paintLegs() {
    clear(legsHost);
    legsHost.append(h('div', { class: 'leg leg-head', 'aria-hidden': 'true' },
      ...['Side', 'Qty', 'Type', 'Strike', 'Days', 'Vol %', 'Premium', ''].map(t => h('span', {}, t))));
    st.legs.forEach((leg, i) => legsHost.append(legRow(leg, i)));
    if (!st.legs.length) legsHost.append(h('p', { class: 'empty small' }, 'No legs yet. Add one or load a ready-made strategy.'));
  }

  function legRow(leg, i) {
    const isStock = leg.kind === 'stock';
    const n = i + 1;
    const input = (label, get, set, o = {}) => {
      const el = h('input', { type: 'number', inputmode: 'decimal', step: o.step || 'any', value: String(get()), 'aria-label': `Leg ${n} ${label}`, disabled: o.disabled, min: o.min != null ? String(o.min) : null });
      el.addEventListener('input', () => {
        const v = Number(el.value);
        const ok = el.value !== '' && isFinite(v) && (o.min == null || v >= o.min);
        el.setAttribute('aria-invalid', ok ? 'false' : 'true');
        if (ok) { set(v); changed(); }
      });
      el.addEventListener('blur', () => { el.value = String(get()); el.setAttribute('aria-invalid', 'false'); });
      return el;
    };
    const premiumIn = input(isStock ? 'price paid' : 'premium', () => leg.premium, v => { leg.premium = v; leg.fixed = true; resetBtn.hidden = false; }, { min: 0 });
    const refreshPremium = () => { reprice(leg); if (document.activeElement !== premiumIn) premiumIn.value = String(leg.premium); };
    const resetBtn = h('button', {
      type: 'button', class: 'icon-btn sm', title: 'Back to the fair value', 'aria-label': `Leg ${n}: premium back to the fair value`, hidden: !leg.fixed,
      on: { click: () => { leg.fixed = false; refreshPremium(); resetBtn.hidden = true; changed(); } },
    }, '↺');
    const kind = h('select', { 'aria-label': `Leg ${n} type`, on: { change: () => { leg.kind = kind.value; if (leg.kind === 'stock') { leg.qty = Math.sign(leg.qty) * 100; leg.fixed = false; } else if (Math.abs(leg.qty) >= 100) leg.qty = Math.sign(leg.qty); reprice(leg); paintLegs(); changed(); } } },
      [['call', 'Call'], ['put', 'Put'], ['stock', 'Stock']].map(([v, t]) => h('option', { value: v, text: t })));
    kind.value = leg.kind;
    const side = seg({
      label: `Leg ${n} buy or sell`, small: true, options: [[1, 'Buy'], [-1, 'Sell']],
      get: () => Math.sign(leg.qty), set: v => { leg.qty = v * Math.abs(leg.qty); changed(); },
    });
    return h('div', { class: 'leg' },
      side,
      input(isStock ? 'shares' : 'contracts', () => Math.abs(leg.qty), v => { leg.qty = Math.sign(leg.qty || 1) * Math.max(1, Math.round(v)); }, { step: 1, min: 1 }),
      kind,
      input('strike', () => (isStock ? '' : leg.strike), v => { leg.strike = v; refreshPremium(); }, { disabled: isStock, min: 0.01 }),
      input('days to expiry', () => (isStock ? '' : leg.days), v => { leg.days = v; refreshPremium(); }, { disabled: isStock, min: 0 }),
      input('volatility', () => (isStock ? '' : leg.iv), v => { leg.iv = v; refreshPremium(); }, { disabled: isStock, min: 0.1 }),
      h('span', { class: 'prem' }, premiumIn, resetBtn),
      h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove leg ${n}`, title: 'Remove', on: { click: () => { st.legs.splice(i, 1); paintLegs(); changed(); } } }, '×'),
    );
  }

  /* ---------- Sliders ---------- */

  function paintSliders() {
    clear(sliders);
    const end = firstExpiry(st.legs);
    sliders.dataset.end = String(end);
    st.elapsed = Math.min(st.elapsed, Math.max(0, end));
    const dayOut = h('output', {}, '');
    const volOut = h('output', {}, '');
    const day = h('input', { type: 'range', min: '0', max: String(Math.max(0, end)), step: '1', value: String(st.elapsed), id: 'elapsed' });
    const vol = h('input', { type: 'range', min: '-30', max: '30', step: '1', value: String(st.ivShift), id: 'ivshift' });
    const show = () => {
      dayOut.textContent = st.elapsed === 0 ? 'today' : `in ${plural(st.elapsed, 'day')}`;
      volOut.textContent = st.ivShift === 0 ? 'no change' : `${st.ivShift > 0 ? '+' : '−'}${Math.abs(st.ivShift)} points`;
    };
    const later = debounce(() => ctx.save(), 400);
    day.addEventListener('input', () => { st.elapsed = Number(day.value); show(); paintChart(); later(); });
    vol.addEventListener('input', () => { st.ivShift = Number(vol.value); show(); paintChart(); later(); });
    show();
    sliders.append(
      h('div', { class: 'slider' }, h('label', { for: 'elapsed' }, 'Value it ', dayOut), day),
      h('div', { class: 'slider' }, h('label', { for: 'ivshift' }, 'Volatility ', volOut), vol));
  }

  /* ---------- Results ---------- */

  function paint() {
    const legs = st.legs;
    clear(statsHost); clear(greeksHost);
    if (!legs.length) { chartCard.hidden = true; return; }
    chartCard.hidden = false;
    const m = market();
    const debit = netDebit(legs, m);
    const x = extremes(legs, m);
    const be = breakevens(legs, m);
    const options = legs.filter(l => l.kind !== 'stock');
    const atmVol = options.length ? options.reduce((s, l) => s + l.iv, 0) / options.length : 25;
    const pop = options.length ? probabilityOfProfit(legs, m, atmVol) : NaN;
    const end = firstExpiry(legs);
    if (sliders.dataset.end !== String(end)) paintSliders();
    statsHost.append(
      tile(debit >= 0 ? 'Costs to open' : 'Collects to open', money(Math.abs(debit)), debit >= 0 ? 'net debit' : 'net credit'),
      tile('Most it can make', x.maxProfit === Infinity ? 'Unlimited' : moneySigned(x.maxProfit), end ? `at expiry (day ${num(end, 0)})` : ''),
      tile('Most it can lose', x.maxLoss === -Infinity ? 'Unlimited' : moneySigned(x.maxLoss), x.maxLoss === -Infinity ? 'losses keep growing as the price rises' : ''),
      tile('Breakeven', be.length ? be.map(b => money(b, 2)).join(' and ') : 'None', be.length ? 'stock price at expiry' : 'never crosses zero'),
      tile('Chance of profit', pct(pop, 0), `at expiry, at ${num(atmVol, 0)}% volatility`),
    );
    const g = positionGreeks(legs, m);
    greeksHost.append(
      tile('Delta', num(g.delta, 1), 'shares of stock it acts like'),
      tile('Gamma', num(g.gamma, 2), 'change in delta per $1'),
      tile('Theta', moneySigned(g.theta), 'a day, from time passing'),
      tile('Vega', moneySigned(g.vega), 'per volatility point'),
    );
    paintChart();
  }

  function paintChart() {
    const legs = st.legs, m = market();
    if (!legs.length) return;
    const end = firstExpiry(legs);
    const range = priceRange(legs, m);
    const pts = 241;
    const atEnd = curve(legs, m, { ...range, points: pts, elapsed: end, ivShift: st.ivShift });
    const today = curve(legs, m, { ...range, points: pts, elapsed: 0, ivShift: st.ivShift });
    const xs = atEnd.map(p => p.S);
    const series = [
      { name: end ? `At first expiry (day ${num(end, 0)})` : 'Now', slot: 1, values: atEnd.map(p => p.pnl) },
      { name: 'Today', slot: 2, values: today.map(p => p.pnl) },
    ];
    if (st.elapsed > 0 && st.elapsed < end) {
      series.push({ name: `In ${plural(st.elapsed, 'day')}`, slot: 3, values: curve(legs, m, { ...range, points: pts, elapsed: st.elapsed, ivShift: st.ivShift }).map(p => p.pnl) });
    }
    chart.set({
      x: xs, series, zeroLine: true, height: 320,
      yFormat: (v, axis) => (axis ? moneySigned(v, 0) : moneySigned(v, 2)),
      xFormat: (v, axis) => money(v, axis ? 0 : 2),
      refX: [{ x: st.spot, label: `Now ${money(st.spot, 2)}` }],
      ariaLabel: `Profit or loss of the position for stock prices from ${money(range.min, 0)} to ${money(range.max, 0)}`,
    });
    const later = legs.some(l => l.kind !== 'stock' && l.days > end);
    chartNote.textContent = `Lines above zero make money. “Today” values every leg with Black–Scholes at its own volatility${st.ivShift ? `, moved ${st.ivShift > 0 ? 'up' : 'down'} ${Math.abs(st.ivShift)} points` : ''}.${later ? ' Legs that expire later are still valued with Black–Scholes at the first expiry.' : ''}`;
    const idx = sampleIndexes(xs.length, 25);
    clear(tableHost).append(tableView(['Stock price', ...series.map(s => s.name)], idx.map(i => [money(xs[i], 2), ...series.map(s => moneySigned(s.values[i]))])));
  }

  paintLegs();
  paintSliders();
  paint();
}

const round4 = x => Math.round(x * 1e4) / 1e4;
