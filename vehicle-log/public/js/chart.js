// Fuel economy over time: one line (the accent colour), a dashed average,
// a few recessive gridlines, and a tooltip on hover or tap. The log below
// the chart carries the same numbers as text.
import { h } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
const fmt = n => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** Rounds a range out to 3–5 friendly ticks. */
function ticks(lo, hi) {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
  const out = [];
  for (let t = start; t <= end + step / 2; t += step) out.push(Math.round(t * 1e6) / 1e6);
  return out;
}

/** Fuel economy for each full tank. points: [{ date, value, dist, volume }], oldest first. */
export function economyChart(points, { avg, unit, lowerIsBetter, fmtDate, dUnit = '', vUnit = '' }) {
  return lineChart(points, {
    avg, fmtVal: fmt, xLabel: p => fmtDate(p.date),
    label: `Fuel economy for the last ${points.length} full tanks, from ${fmt(points[0].value)} to ${fmt(points.at(-1).value)} ${unit}${avg ? `, averaging ${fmt(avg)}` : ''}.`,
    tip: p => {
      const diff = avg ? p.value - avg : 0;
      const better = lowerIsBetter ? diff < 0 : diff > 0;
      return [h('strong', null, `${fmt(p.value)} ${unit}`), h('span', null, fmtDate(p.date)),
        avg && Math.abs(diff) >= 0.05 ? h('span', { class: 'muted' }, `${fmt(Math.abs(diff))} ${better ? 'better' : 'worse'} than average`) : null,
        h('span', { class: 'muted' }, `${fmt(p.dist)} ${dUnit} on ${fmt(p.volume)} ${vUnit}`)];
    },
  });
}

/**
 * A one-series line chart. points: [{ value, ... }], oldest first.
 * opts: { avg, fmtVal (axis numbers), xLabel(p), tip(p) → nodes, label (for screen readers) }.
 */
export function lineChart(points, { avg, fmtVal = fmt, xLabel, tip: tipOf, label, width = 640, height = 220, avgLabel = 'average' }) {
  const W = width, H = height, L = 44, R = 16, T = 14, B = 30;
  const vals = points.map(p => p.value);
  const tk = ticks(Math.min(...vals, avg ?? Infinity), Math.max(...vals, avg ?? -Infinity));
  const lo = tk[0], hi = tk.at(-1);
  const x = i => L + (points.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (points.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label });
  for (const t of tk) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }));
    const label = svg('text', { x: L - 8, y: y(t) + 4, class: 'axis', 'text-anchor': 'end' });
    label.textContent = fmtVal(t);
    root.append(label);
  }
  // First and last dates on the x axis.
  [[0, 'start'], [points.length - 1, 'end']].forEach(([i, anchor]) => {
    if (points.length < 2 && anchor === 'end') return;
    const t = svg('text', { x: x(i), y: H - 8, class: 'axis', 'text-anchor': anchor });
    t.textContent = xLabel(points[i]);
    root.append(t);
  });
  if (avg) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(avg), y2: y(avg), class: 'avg' }));
    const t = svg('text', { x: L + 6, y: y(avg) - 6, class: 'axis avg-label', 'text-anchor': 'start' });
    t.textContent = `${avgLabel} ${fmtVal(avg)}`;
    root.append(t);
  }
  root.append(svg('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(''), class: 'line' }));
  const last = points.length - 1;
  root.append(svg('circle', { cx: x(last), cy: y(points[last].value), r: 4.5, class: 'dot' }));

  // Hover layer: a column per point, wider than the mark.
  const focus = svg('g', { class: 'focus', visibility: 'hidden' });
  const fLine = svg('line', { y1: T, y2: H - B, class: 'cross' });
  const fDot = svg('circle', { r: 5, class: 'dot' });
  focus.append(fLine, fDot);
  root.append(focus);
  const tip = h('div', { class: 'tip', hidden: true });
  const host = h('div', { class: 'chart-host' }, root, tip);
  const colW = (W - L - R) / Math.max(1, points.length - 1);
  const show = i => {
    const p = points[i];
    fLine.setAttribute('x1', x(i)); fLine.setAttribute('x2', x(i));
    fDot.setAttribute('cx', x(i)); fDot.setAttribute('cy', y(p.value));
    focus.setAttribute('visibility', 'visible');
    tip.replaceChildren(...tipOf(p).filter(Boolean));
    tip.hidden = false;
    const px = (x(i) / W) * 100;
    tip.style.left = `${px}%`;
    tip.style.top = `${(y(p.value) / H) * 100}%`;
    tip.classList.toggle('flip', px > 65);
  };
  const hide = () => { focus.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  points.forEach((p, i) => {
    const hit = svg('rect', { x: x(i) - colW / 2, y: T, width: colW, height: H - T - B, class: 'hit', tabindex: 0, 'aria-label': tipOf(p).filter(Boolean).map(n => n.textContent).join(', ') });
    hit.addEventListener('pointerenter', () => show(i));
    hit.addEventListener('focus', () => show(i));
    hit.addEventListener('blur', hide);
    root.append(hit);
  });
  root.addEventListener('pointerleave', hide);
  return host;
}
