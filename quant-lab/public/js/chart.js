// SVG charts for the lab: line charts (with a crosshair tooltip, keyboard
// stepping, end labels and an optional log scale), a histogram, a heatmap
// for parameter sweeps, and a "Show the numbers" table under each chart.
//
// Colours come from CSS custom properties (--s1, --s2, --s3 for series,
// --grid, --axis, --muted for chrome), so light and dark mode swap in CSS.
// Series names and labels always go in as text.
import { h, svg, clear, num, nextId } from './ui.js';

const CHAR = 6.6; // average width of an axis character at 12px

const SERIES = { 1: 'var(--s1)', 2: 'var(--s2)', 3: 'var(--s3)', muted: 'var(--muted)' };
export const seriesColor = slot => SERIES[slot] || SERIES[1];

/* ---------------- Scales and ticks ---------------- */

export function niceTicks(lo, hi, count = 5) {
  if (!(hi > lo)) {
    const d = Math.abs(lo) * 0.1 || 1;
    lo -= d; hi += d;
  }
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw * 0.999);
  const out = [];
  for (let v = Math.floor(lo / step + 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  if (out[out.length - 1] < hi - step * 1e-9) out.push(+(out[out.length - 1] + step).toPrecision(12));
  return out;
}

function logTicks(lo, hi) {
  const out = [];
  for (const mults of [[1, 2, 5], [1, 3], [1]]) {
    out.length = 0;
    for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++) {
      for (const m of mults) { const v = m * 10 ** k; if (v >= lo && v <= hi) out.push(+v.toPrecision(12)); }
    }
    if (out.length <= 7) break;
  }
  return out.length >= 2 ? out : niceTicks(lo, hi, 4).filter(v => v > 0);
}

function dateTicks(lo, hi, maxTicks) {
  const a = new Date(lo), b = new Date(hi);
  const years = (hi - lo) / (365.25 * 864e5);
  const out = [];
  if (years > 2.5) {
    const every = [1, 2, 5, 10, 20, 50].find(s => years / s <= maxTicks) || 100;
    for (let y = Math.ceil(a.getUTCFullYear() / every) * every; y <= b.getUTCFullYear(); y += every) {
      const t = Date.UTC(y, 0, 1);
      if (t >= lo && t <= hi) out.push({ t, label: String(y) });
    }
  } else {
    const months = years * 12;
    const every = [1, 2, 3, 6, 12].find(s => months / s <= maxTicks) || 12;
    const d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1));
    while (d.getTime() <= hi) {
      if (d.getUTCMonth() % every === 0) {
        out.push({ t: d.getTime(), label: d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) });
      }
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
  }
  return out;
}

// Keeps each pixel column's first, lowest, highest and last point so long
// series draw fast without losing their shape.
function decimate(xs, ys, toPx, width) {
  const n = xs.length;
  if (n <= width * 2) return null;
  const keep = [];
  let col = -1, first = -1, lo = -1, hi = -1, last = -1;
  const flush = () => {
    if (first < 0) return;
    for (const i of [...new Set([first, lo, hi, last])].sort((p, q) => p - q)) keep.push(i);
  };
  for (let i = 0; i < n; i++) {
    const c = Math.floor(toPx(xs[i]));
    if (c !== col) { flush(); col = c; first = lo = hi = last = -1; }
    if (!isFinite(ys[i])) { flush(); first = lo = hi = last = -1; keep.push(i); continue; }
    if (first < 0) first = lo = hi = i;
    if (ys[i] < ys[lo]) lo = i;
    if (ys[i] > ys[hi]) hi = i;
    last = i;
  }
  flush();
  return keep;
}

// Names vertical reference lines along the top of the plot. Each label sits
// to the right of its line unless that runs off the plot or into the next
// label, in which case it sits to the left; a label with no room either way
// drops to a second row.
function placeRefLabels(refs, X, m, pw) {
  const items = refs.map(r => ({ ...r, lineX: X(r.x), w: (r.label || '').length * CHAR })).sort((a, b) => a.lineX - b.lineX);
  const taken = [];
  const fits = (a, b, row) => !taken.some(t => t.row === row && a < t.b + 8 && b > t.a - 8);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const next = items[i + 1];
    const right = [it.lineX + 4, it.lineX + 4 + it.w], left = [it.lineX - 4 - it.w, it.lineX - 4];
    const rightOk = right[1] <= m.l + pw && (!next || right[1] + 8 < next.lineX || !next.label);
    const leftOk = left[0] >= m.l - 10;
    let row = 0, span = rightOk ? right : leftOk ? left : right;
    if (!fits(span[0], span[1], 0)) {
      const alt = span === right ? left : right;
      if ((alt === left ? leftOk : alt[1] <= m.l + pw) && fits(alt[0], alt[1], 0)) span = alt;
      else row = 1;
    }
    taken.push({ a: span[0], b: span[1], row });
    Object.assign(it, { x: span === right ? right[0] : left[1], anchor: span === right ? 'start' : 'end', y: row ? m.t + 9 : m.t - 7 });
  }
  return items;
}

function nearestIndex(xs, x) {
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m; else hi = m; }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi;
}

/* ---------------- Shared chart frame ---------------- */

function frame(host, ariaLabel) {
  host.classList.add('chart');
  const legend = h('div', { class: 'legend' });
  const tip = h('div', { class: 'tip', 'aria-hidden': 'true' });
  const live = h('div', { class: 'sr', 'aria-live': 'polite' });
  const plot = h('div', { class: 'plot', tabindex: '0', role: 'img', 'aria-label': ariaLabel || 'Chart' }, tip, live);
  host.append(legend, plot);
  let redraw = () => {};
  let lastW = 0;
  const ro = new ResizeObserver(() => {
    if (!plot.isConnected) { ro.disconnect(); return; }
    const w = Math.round(plot.clientWidth);
    if (w && w !== lastW) { lastW = w; requestAnimationFrame(() => redraw()); }
  });
  ro.observe(plot);
  return { legend, plot, tip, live, setRedraw: fn => { redraw = fn; } };
}

function showTip(f, px, py, header, rows) {
  clear(f.tip);
  f.tip.append(h('div', { class: 'tip-head' }, header));
  for (const r of rows) {
    f.tip.append(h('div', { class: 'tip-row' },
      r.color ? h('span', { class: 'tip-key', style: { background: r.color } }) : null,
      h('strong', {}, r.value), h('span', { class: 'muted' }, r.name || '')));
  }
  f.tip.classList.add('show');
  const W = f.plot.clientWidth, tw = f.tip.offsetWidth;
  const left = px + 16 + tw > W ? Math.max(0, px - 16 - tw) : px + 16;
  f.tip.style.left = `${left}px`;
  f.tip.style.top = `${Math.max(0, py)}px`;
}

function hideTip(f) { f.tip.classList.remove('show'); }

function legendItems(f, items, kind = 'line') {
  clear(f.legend);
  if (items.length < 2) { f.legend.hidden = true; return; }
  f.legend.hidden = false;
  for (const it of items) {
    f.legend.append(h('span', { class: 'legend-item' },
      h('span', { class: `key ${kind}${it.dash ? ' dash' : ''}`, style: { '--c': it.color } }), it.name));
  }
}

/* ---------------- Line chart ---------------- */

/**
 * lineChart(host) → { set(spec) }. spec:
 *   x: numbers (or ms timestamps with xType 'date'), sorted ascending
 *   series: [{ name, slot, values, area, dash }]
 *   xLabels: optional strings for the tooltip header
 *   yFormat, xFormat, yLog, zeroLine, refX: [{ x, label }], refY: [{ y, label }]
 *   bands: [{ from, to }] index ranges shaded behind the lines (named by bandName)
 *   height, ariaLabel, endLabels (default true)
 */
export function lineChart(host, ariaLabel) {
  const f = frame(host, ariaLabel);
  let spec = null, idx = null, geom = null;

  function draw() {
    if (!spec) return;
    for (const el of [...f.plot.querySelectorAll('svg')]) el.remove();
    const W = Math.max(280, Math.round(f.plot.clientWidth || 600));
    const H = spec.height || 280;
    const xs = spec.x;
    const yFmt = spec.yFormat || (v => num(v, 2));
    const xFmt = spec.xFormat || (v => num(v, 2));
    const ser = spec.series.filter(s => s.values?.length);
    let lo = Infinity, hi = -Infinity;
    for (const s of ser) for (const v of s.values) if (isFinite(v) && (!spec.yLog || v > 0)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (const r of spec.refY || []) { lo = Math.min(lo, r.y); hi = Math.max(hi, r.y); }
    if (spec.zeroLine && !spec.yLog) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (spec.yMax != null) hi = Math.min(hi, spec.yMax);
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    let ticks, y0, y1;
    if (spec.yLog) {
      y0 = lo / 1.04; y1 = hi * 1.04;
      ticks = logTicks(y0, y1);
    } else {
      const padY = (hi - lo) * 0.04;
      ticks = niceTicks(lo - (lo === 0 ? 0 : padY), hi + (spec.yMax != null ? 0 : padY), Math.max(3, Math.round(H / 64)));
      if (spec.yMax != null) ticks = ticks.filter(t => t <= spec.yMax + 1e-12);
      y0 = Math.min(ticks[0], lo); y1 = spec.yMax != null ? spec.yMax : Math.max(ticks[ticks.length - 1], hi);
    }
    const labels = ticks.map(t => yFmt(t, 'axis'));
    const endLabels = spec.endLabels !== false;
    const ends = endLabels ? ser.map(s => {
      let i = s.values.length - 1;
      while (i >= 0 && !isFinite(s.values[i])) i--;
      return i >= 0 ? { s, i, text: yFmt(s.values[i]) } : null;
    }).filter(Boolean) : [];
    const m = {
      l: Math.max(...labels.map(t => t.length)) * CHAR + 14,
      r: ends.length ? Math.max(...ends.map(e => e.text.length)) * CHAR + 20 : 14,
      t: spec.refX?.length ? 22 : 12,
      b: 28,
    };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const xMin = spec.xMin ?? xs[0], xMax = spec.xMax ?? xs[xs.length - 1];
    const X = v => m.l + (xMax > xMin ? (v - xMin) / (xMax - xMin) : 0.5) * pw;
    const ly0 = Math.log(y0), ly1 = Math.log(y1);
    const Y = spec.yLog
      ? v => m.t + ph - (Math.log(v) - ly0) / (ly1 - ly0) * ph
      : v => m.t + ph - (v - y0) / (y1 - y0) * ph;
    geom = { X, Y, m, pw, ph, W, H };

    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart-svg', 'aria-hidden': 'true' });
    // Bands (e.g. days in the market) go behind everything.
    for (const b of spec.bands || []) {
      const x1 = X(xs[b.from]), x2 = X(xs[Math.min(xs.length - 1, b.to)]);
      root.append(svg('rect', { x: x1, y: m.t, width: Math.max(1, x2 - x1), height: ph, class: 'band' }));
    }
    // Grid and y labels.
    ticks.forEach((t, i) => {
      const y = Y(t);
      if (y < m.t - 0.5 || y > m.t + ph + 0.5) return;
      root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: y, y2: y, class: 'grid' }));
      root.append(svg('text', { x: m.l - 8, y: y + 4, class: 'tick', 'text-anchor': 'end' }, labels[i]));
    });
    if (spec.zeroLine && !spec.yLog && y0 < 0 && y1 > 0) root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: Y(0), y2: Y(0), class: 'axis' }));
    root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: m.t + ph, y2: m.t + ph, class: 'axis' }));
    // X labels.
    const maxTicks = Math.max(2, Math.floor(pw / 80));
    const xt = spec.xType === 'date'
      ? dateTicks(xMin, xMax, maxTicks)
      : niceTicks(xMin, xMax, maxTicks).filter(v => v >= xMin - 1e-9 && v <= xMax + 1e-9).map(t => ({ t, label: xFmt(t, 'axis') }));
    for (const { t, label } of xt) {
      const x = X(t);
      root.append(svg('line', { x1: x, x2: x, y1: m.t + ph, y2: m.t + ph + 4, class: 'axis' }));
      root.append(svg('text', { x, y: m.t + ph + 18, class: 'tick', 'text-anchor': 'middle' }, label));
    }
    // Reference lines: dashed, secondary ink, named at their end.
    for (const r of spec.refY || []) {
      const y = Y(r.y);
      root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: y, y2: y, class: 'ref' }));
      if (r.label) root.append(svg('text', { x: m.l + pw - 4, y: y - 6, class: 'ref-label', 'text-anchor': 'end' }, r.label));
    }
    const refXs = (spec.refX || []).filter(r => r.x >= xMin && r.x <= xMax);
    for (const p of placeRefLabels(refXs, X, m, pw)) {
      root.append(svg('line', { x1: p.lineX, x2: p.lineX, y1: m.t, y2: m.t + ph, class: 'ref' }));
      if (p.label) root.append(svg('text', { x: p.x, y: p.y, class: 'ref-label', 'text-anchor': p.anchor }, p.label));
    }
    // Series.
    const baseY = spec.yLog ? m.t + ph : Y(Math.min(Math.max(0, y0), y1));
    for (const s of ser) {
      const keep = decimate(xs, s.values, X, pw);
      const idxs = keep || s.values.map((_, i) => i);
      let d = '', pen = false, area = '', segStart = null, lastX = null;
      const closeArea = () => { if (segStart != null) area += `L${lastX},${baseY}L${segStart},${baseY}Z`; segStart = null; };
      for (const i of idxs) {
        const v = s.values[i];
        if (!isFinite(v) || (spec.yLog && v <= 0)) { pen = false; closeArea(); continue; }
        const x = X(xs[i]).toFixed(1), y = Y(v).toFixed(1);
        d += `${pen ? 'L' : 'M'}${x},${y}`;
        if (s.area) { area += `${pen ? 'L' : 'M'}${x},${y}`; if (segStart == null) segStart = x; lastX = x; }
        pen = true;
      }
      closeArea();
      const color = seriesColor(s.slot);
      if (s.area && area) root.append(svg('path', { d: area, class: 'area', style: `fill:${color}` }));
      root.append(svg('path', { d, class: `line${s.dash ? ' dash' : ''}${s.thin ? ' thin' : ''}`, style: `stroke:${color}` }));
    }
    // End labels: a dot and the last value, unless they'd collide.
    if (ends.length) {
      const ys = ends.map(e => Y(e.s.values[e.i])).sort((a, b) => a - b);
      const clash = ys.some((y, i) => i && y - ys[i - 1] < 15);
      for (const e of ends) {
        const x = X(xs[e.i]), y = Y(e.s.values[e.i]);
        root.append(svg('circle', { cx: x, cy: y, r: 4, class: 'dot', style: `fill:${seriesColor(e.s.slot)}` }));
        if (!clash) root.append(svg('text', { x: x + 8, y: y + 4, class: 'end-label' }, e.text));
      }
    }
    // Hover layer.
    const hover = svg('g', { class: 'hover' });
    root.append(hover);
    const hit = svg('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'hit' });
    root.append(hit);
    hit.addEventListener('pointermove', e => {
      const r = root.getBoundingClientRect();
      const px = (e.clientX - r.left) * (W / r.width);
      const x = xMin + (px - m.l) / pw * (xMax - xMin);
      point(nearestIndex(xs, x), false);
    });
    hit.addEventListener('pointerleave', () => { idx = null; clear(hover); hideTip(f); });
    f.plot.prepend(root);
    geom.hover = hover;
    if (idx != null) point(Math.min(idx, xs.length - 1), false);
  }

  function point(i, announce) {
    if (!spec || !geom) return;
    idx = i;
    const { X, Y, m, ph, hover } = geom;
    clear(hover);
    const x = X(spec.x[i]);
    hover.append(svg('line', { x1: x, x2: x, y1: m.t, y2: m.t + ph, class: 'cross' }));
    const rows = [];
    for (const s of spec.series) {
      const v = s.values?.[i];
      if (!isFinite(v)) continue;
      if (!(spec.yLog && v <= 0)) hover.append(svg('circle', { cx: x, cy: Y(v), r: 4, class: 'dot', style: `fill:${seriesColor(s.slot)}` }));
      rows.push({ value: (spec.yFormat || (q => num(q, 2)))(v), name: s.name, color: seriesColor(s.slot) });
    }
    const head = spec.xLabels ? spec.xLabels[i] : (spec.xFormat || (q => num(q, 2)))(spec.x[i]);
    showTip(f, x * (f.plot.clientWidth / geom.W), m.t, head, rows);
    if (announce) f.live.textContent = `${head}: ${rows.map(r => `${r.name} ${r.value}`).join(', ')}`;
  }

  f.plot.addEventListener('keydown', e => {
    if (!spec) return;
    const n = spec.x.length, big = Math.max(1, Math.round(n / 20));
    const moves = { ArrowLeft: -1, ArrowRight: 1, PageUp: -big, PageDown: big };
    let i = idx ?? Math.floor(n / 2);
    if (e.key in moves) i = Math.min(n - 1, Math.max(0, (idx == null ? i : i + moves[e.key])));
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else if (e.key === 'Escape') { idx = null; clear(geom.hover); hideTip(f); return; }
    else return;
    e.preventDefault();
    point(i, true);
  });
  f.plot.addEventListener('blur', () => { idx = null; if (geom) clear(geom.hover); hideTip(f); });
  f.setRedraw(draw);

  return {
    set(next) {
      spec = next;
      if (next.ariaLabel) f.plot.setAttribute('aria-label', next.ariaLabel);
      legendItems(f, next.series.filter(s => s.values?.length && s.name).map(s => ({ name: s.name, color: seriesColor(s.slot), dash: s.dash })));
      draw();
    },
  };
}

/* ---------------- Histogram ---------------- */

/** histogram(host) → { set({ bins: [{lo, hi, count}], xFormat, refX, height, ariaLabel, unit }) } */
export function histogramChart(host, ariaLabel) {
  const f = frame(host, ariaLabel);
  let spec = null, geom = null, idx = null;

  function draw() {
    if (!spec) return;
    for (const el of [...f.plot.querySelectorAll('svg')]) el.remove();
    const W = Math.max(280, Math.round(f.plot.clientWidth || 600)), H = spec.height || 260;
    const bins = spec.bins;
    const maxC = Math.max(1, ...bins.map(b => b.count));
    const ticks = niceTicks(0, maxC, 4);
    const top = ticks[ticks.length - 1];
    const m = { l: Math.max(...ticks.map(t => num(t, 0).length)) * CHAR + 14, r: 14, t: spec.refX?.length ? 22 : 12, b: 28 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const x0 = bins[0].lo, x1 = bins[bins.length - 1].hi;
    const X = v => m.l + (v - x0) / (x1 - x0) * pw;
    const Y = c => m.t + ph - c / top * ph;
    geom = { X, Y, m, pw, ph, W };
    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'chart-svg', 'aria-hidden': 'true' });
    for (const t of ticks) {
      root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), class: 'grid' }));
      root.append(svg('text', { x: m.l - 8, y: Y(t) + 4, class: 'tick', 'text-anchor': 'end' }, num(t, 0)));
    }
    const bars = [];
    for (const b of bins) {
      const x = X(b.lo) + 1, w = Math.max(1, X(b.hi) - X(b.lo) - 2);
      const y = Y(b.count), hh = m.t + ph - y;
      const el = svg('path', { d: hh > 0 ? topRounded(x, y, w, hh, w >= 8 ? 4 : 1) : '', class: 'bar' });
      bars.push(el);
      root.append(el);
    }
    root.append(svg('line', { x1: m.l, x2: m.l + pw, y1: m.t + ph, y2: m.t + ph, class: 'axis' }));
    const xt = niceTicks(x0, x1, Math.max(2, Math.floor(pw / 90))).filter(v => v >= x0 && v <= x1);
    for (const t of xt) {
      root.append(svg('line', { x1: X(t), x2: X(t), y1: m.t + ph, y2: m.t + ph + 4, class: 'axis' }));
      root.append(svg('text', { x: X(t), y: m.t + ph + 18, class: 'tick', 'text-anchor': 'middle' }, spec.xFormat(t, 'axis')));
    }
    const refs = (spec.refX || []).filter(r => r.x >= x0 && r.x <= x1);
    for (const p of placeRefLabels(refs, X, m, pw)) {
      root.append(svg('line', { x1: p.lineX, x2: p.lineX, y1: m.t, y2: m.t + ph, class: 'ref' }));
      root.append(svg('text', { x: p.x, y: p.y, class: 'ref-label', 'text-anchor': p.anchor }, p.label));
    }
    const hit = svg('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'hit' });
    root.append(hit);
    hit.addEventListener('pointermove', e => {
      const r = root.getBoundingClientRect();
      const px = (e.clientX - r.left) * (W / r.width);
      point(Math.min(bins.length - 1, Math.max(0, Math.floor((px - m.l) / pw * bins.length))), false);
    });
    hit.addEventListener('pointerleave', () => { idx = null; paint(); hideTip(f); });
    geom.bars = bars;
    f.plot.prepend(root);
  }

  function paint() { geom?.bars.forEach((b, i) => b.classList.toggle('on', i === idx)); }

  function point(i, announce) {
    idx = i;
    paint();
    const b = spec.bins[i];
    const head = `${spec.xFormat(b.lo)} to ${spec.xFormat(b.hi)}`;
    const total = spec.bins.reduce((s, x) => s + x.count, 0);
    const value = `${num(b.count, 0)} ${spec.unit || ''}`.trim();
    showTip(f, geom.X((b.lo + b.hi) / 2) * (f.plot.clientWidth / geom.W), geom.m.t, head, [{ value, name: `${num(total ? b.count / total * 100 : 0, 1)}%` }]);
    if (announce) f.live.textContent = `${head}: ${value}`;
  }

  f.plot.addEventListener('keydown', e => {
    if (!spec) return;
    const n = spec.bins.length;
    let i = idx ?? Math.floor(n / 2);
    if (e.key === 'ArrowLeft') i = Math.max(0, idx == null ? i : i - 1);
    else if (e.key === 'ArrowRight') i = Math.min(n - 1, idx == null ? i : i + 1);
    else if (e.key === 'Escape') { idx = null; paint(); hideTip(f); return; }
    else return;
    e.preventDefault();
    point(i, true);
  });
  f.plot.addEventListener('blur', () => { idx = null; paint(); hideTip(f); });
  f.setRedraw(draw);
  return {
    set(next) {
      spec = next;
      if (next.ariaLabel) f.plot.setAttribute('aria-label', next.ariaLabel);
      legendItems(f, []);
      draw();
    },
  };
}

function topRounded(x, y, w, hh, r) {
  r = Math.min(r, w / 2, hh);
  return `M${x},${y + hh}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hh}Z`;
}

/* ---------------- Diverging colour ---------------- */

/** Fill for a value t in [−1, 1]: blue for positive, red for negative, grey at zero. */
export function divergingFill(t) {
  if (!isFinite(t)) return 'var(--surface-2)';
  const a = Math.round(Math.min(1, Math.abs(t)) * 100);
  return `color-mix(in oklab, var(${t >= 0 ? '--div-pos' : '--div-neg'}) ${a}%, var(--div-mid))`;
}
export const strongFill = t => Math.abs(t) > 0.55;

/* ---------------- Heatmap ---------------- */

/**
 * A grid of buttons, one per parameter pair, coloured by value.
 * opts: { xs, ys, xLabel, yLabel, cell(xi, yi) → { value, valid, label, tip: [[value, name], …] },
 *         scale (the value that gets full colour), marks: [[xi, yi], …] (cells that print their value),
 *         selected: [xi, yi], onPick(xi, yi) }
 */
export function heatmap(host, opts) {
  clear(host);
  host.classList.add('heat');
  const tip = h('div', { class: 'tip', 'aria-hidden': 'true' });
  const grid = h('div', { class: 'heat-grid', role: 'grid', 'aria-label': opts.ariaLabel || 'Heatmap', style: { gridTemplateColumns: `auto repeat(${opts.xs.length}, minmax(34px, 1fr))` } });
  const marked = new Set((opts.marks || []).map(([a, b]) => `${a},${b}`));
  for (let yi = opts.ys.length - 1; yi >= 0; yi--) {
    const row = h('div', { class: 'heat-row', role: 'row' });
    row.append(h('span', { class: 'heat-y', role: 'rowheader' }, String(opts.ys[yi])));
    for (let xi = 0; xi < opts.xs.length; xi++) {
      const c = opts.cell(xi, yi);
      const t = c.valid ? c.value / opts.scale : NaN;
      const sel = opts.selected && opts.selected[0] === xi && opts.selected[1] === yi;
      const btn = h('button', {
        type: 'button', role: 'gridcell',
        class: `heat-cell${c.valid ? '' : ' void'}${c.valid && strongFill(t) ? ' strong' : ''}${sel ? ' sel' : ''}`,
        style: c.valid ? { background: divergingFill(t) } : null,
        disabled: !c.valid,
        'aria-label': c.aria,
        on: { click: () => opts.onPick?.(xi, yi) },
      }, c.valid && (marked.has(`${xi},${yi}`) || sel) ? c.label : '');
      if (c.valid) {
        const show = () => {
          clear(tip);
          tip.append(h('div', { class: 'tip-head' }, c.head));
          for (const [v, n] of c.tip) tip.append(h('div', { class: 'tip-row' }, h('strong', {}, v), h('span', { class: 'muted' }, n)));
          tip.classList.add('show');
          const hr = host.getBoundingClientRect(), br = btn.getBoundingClientRect();
          let left = br.right - hr.left + 8;
          if (left + tip.offsetWidth > hr.width) left = br.left - hr.left - tip.offsetWidth - 8;
          tip.style.left = `${Math.max(0, left)}px`;
          tip.style.top = `${br.top - hr.top}px`;
        };
        btn.addEventListener('pointerenter', show);
        btn.addEventListener('focus', show);
        btn.addEventListener('pointerleave', () => tip.classList.remove('show'));
        btn.addEventListener('blur', () => tip.classList.remove('show'));
      }
      row.append(btn);
    }
    grid.append(row);
  }
  const xrow = h('div', { class: 'heat-row heat-xrow', 'aria-hidden': 'true' }, h('span', {}));
  for (const x of opts.xs) xrow.append(h('span', { class: 'heat-x' }, String(x)));
  grid.append(xrow);
  host.append(
    h('div', { class: 'heat-ylabel' }, opts.yLabel),
    grid,
    h('div', { class: 'heat-xlabel' }, opts.xLabel),
    tip,
  );
}

/** A colour scale key for a diverging heatmap: −scale … 0 … +scale. */
export function divergingKey(scale, fmt, label) {
  const stops = [-1, -0.5, 0, 0.5, 1];
  return h('div', { class: 'heat-key' },
    h('span', { class: 'muted small' }, label),
    h('span', { class: 'heat-key-bar', style: { background: `linear-gradient(90deg, ${stops.map(divergingFill).join(', ')})` } }),
    h('span', { class: 'heat-key-ticks small muted' }, stops.filter((_, i) => i % 2 === 0).map(s => h('span', {}, fmt(s * scale)))));
}

/* ---------------- Table view ---------------- */

/** <details> with every number behind a chart. rows: arrays of strings. */
export function tableView(headers, rows, summary = 'Show the numbers') {
  const id = nextId('tv');
  return h('details', { class: 'table-view' },
    h('summary', {}, summary),
    h('div', { class: 'tv-wrap', id },
      h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, headers.map((t, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
        h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => (i ? h('td', { class: 'num' }, c) : h('th', { scope: 'row' }, c)))))))));
}

/** Picks about `max` evenly spaced indexes (always the first and last). */
export function sampleIndexes(n, max = 60) {
  if (n <= max) return Array.from({ length: n }, (_, i) => i);
  const out = new Set();
  for (let k = 0; k < max; k++) out.add(Math.round(k * (n - 1) / (max - 1)));
  return [...out];
}
