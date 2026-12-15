// The availability grid: one column per day and one row per time slot (or one
// tile per day for a "whole days" event).
//
//   edit mode: press and drag to paint a block of times free (or, starting on
//   a free slot, not free). Arrow keys move, Space or Enter toggles.
//   view mode: each slot is shaded by how many people are free then; hovering,
//   focusing or tapping a slot reports it so the page can say who.
import { slotsPerDay, slotInfo, fmtTime, weekday } from './lib/event.js';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (date) => {
  const [, m, d] = date.split('-').map(Number);
  return `<span class="g-dow">${DOW[weekday(date)]}</span><span class="g-date">${MON[m - 1]} ${d}</span>`;
};

/**
 * @param host     element to draw into (its contents are replaced)
 * @param event    the event
 * @param opts.mode       'edit' | 'view'
 * @param opts.selected   Set of slot numbers (edit mode)
 * @param opts.counts     free count per slot (view mode)
 * @param opts.total      how many people answered (view mode)
 * @param opts.highlight  Set of slots to outline, e.g. a chosen best time
 * @param opts.onChange   called with the new Set after each paint (edit mode)
 * @param opts.onSlot     called with a slot number, or null, as the pointer or focus moves (view mode)
 * @param opts.label      accessible name for the grid
 */
export function drawGrid(host, event, opts) {
  const { mode, counts = [], total = 0, onChange, onSlot, label = '' } = opts;
  let selected = new Set(opts.selected || []);
  const highlight = opts.highlight || new Set();
  const per = slotsPerDay(event);
  const days = event.dates.length;
  const isDays = event.kind === 'days';

  const cellHtml = (i) => {
    const info = slotInfo(event, i);
    const when = isDays ? info.date : `${info.date} ${fmtTime(info.start)}`;
    const hl = (highlight.has(i) ? ' hl' : '') + (!isDays && info.start % 60 === 0 && info.start !== event.start ? ' hr' : '');
    if (mode === 'edit') {
      return `<button type="button" class="g-cell${selected.has(i) ? ' on' : ''}${hl}" data-i="${i}" aria-pressed="${selected.has(i)}" aria-label="${when}" tabindex="-1">${isDays ? dayLabel(info.date) : ''}</button>`;
    }
    const n = counts[i] || 0;
    const ratio = total ? n / total : 0;
    const cls = n && n === total ? ' all' : n ? '' : ' none';
    return `<button type="button" class="g-cell heat${cls}${hl}" data-i="${i}" style="--heat:${Math.round(ratio * 100)}%" aria-label="${when}: ${n} of ${total} free" tabindex="-1">${isDays ? `${dayLabel(info.date)}<span class="g-count">${n}/${total}</span>` : ''}</button>`;
  };

  if (isDays) {
    host.innerHTML = `<div class="g-days" role="group" aria-label="${label}">${event.dates.map((_, d) => cellHtml(d)).join('')}</div>`;
  } else {
    const head = `<div class="g-corner"></div>${event.dates.map((date, d) => {
      const gap = d > 0 && weekGap(event.dates[d - 1], date) ? ' gap' : '';
      return `<div class="g-head${gap}">${dayLabel(date)}</div>`;
    }).join('')}`;
    let rows = '';
    for (let k = 0; k < per; k++) {
      const start = event.start + k * event.step;
      const onHour = start % 60 === 0;
      rows += `<div class="g-time${onHour ? ' hour' : ''}">${onHour || k === 0 ? fmtTime(start) : ''}</div>`;
      for (let d = 0; d < days; d++) rows += cellHtml(d * per + k);
    }
    host.innerHTML = `<div class="g-scroll"><div class="g-table${mode === 'edit' ? ' edit' : ''}" role="group" aria-label="${label}" style="--days:${days}">${head}${rows}<div class="g-time end">${fmtTime(event.end)}</div></div></div>`;
  }

  const cells = [...host.querySelectorAll('.g-cell')];
  if (cells[0]) cells[0].tabIndex = 0;
  const cellAt = (i) => cells[isDays ? i : (i % per) * days + Math.floor(i / per)];

  function paint() {
    for (const c of cells) {
      const on = selected.has(Number(c.dataset.i));
      c.classList.toggle('on', on);
      c.setAttribute('aria-pressed', on);
    }
  }

  function rect(a, b) {
    const out = [];
    if (isDays) {
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) out.push(i);
      return out;
    }
    const [da, ka] = [Math.floor(a / per), a % per];
    const [db, kb] = [Math.floor(b / per), b % per];
    for (let d = Math.min(da, db); d <= Math.max(da, db); d++) {
      for (let k = Math.min(ka, kb); k <= Math.max(ka, kb); k++) out.push(d * per + k);
    }
    return out;
  }

  // ---------- Painting ----------
  let drag = null;
  const slotFromPoint = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.g-cell');
    return el && host.contains(el) ? Number(el.dataset.i) : null;
  };

  if (mode === 'edit') {
    host.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('.g-cell');
      if (!el || e.button > 0) return;
      e.preventDefault();
      const i = Number(el.dataset.i);
      drag = { anchor: i, last: i, adding: !selected.has(i), base: new Set(selected) };
      el.focus({ preventScroll: true });
      moveFocus(i);
      apply(i);
      host.setPointerCapture?.(e.pointerId);
    });
    host.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const i = slotFromPoint(e);
      if (i == null || i === drag.last) return;
      drag.last = i;
      apply(i);
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      onChange?.(new Set(selected));
    };
    host.addEventListener('pointerup', end);
    host.addEventListener('pointercancel', end);
    host.addEventListener('click', (e) => {
      // Keyboard presses arrive as clicks with no pointer (detail 0).
      const el = e.target.closest('.g-cell');
      if (!el || e.detail !== 0) return;
      const i = Number(el.dataset.i);
      if (selected.has(i)) selected.delete(i); else selected.add(i);
      paint();
      onChange?.(new Set(selected));
    });
  }

  function apply(i) {
    selected = new Set(drag.base);
    for (const j of rect(drag.anchor, i)) {
      if (drag.adding) selected.add(j); else selected.delete(j);
    }
    paint();
  }

  // ---------- Reading the heat map ----------
  if (mode === 'view') {
    const report = (e) => {
      const el = e.target.closest?.('.g-cell');
      onSlot?.(el ? Number(el.dataset.i) : null);
    };
    host.addEventListener('pointerover', report);
    host.addEventListener('focusin', report);
    host.addEventListener('click', report);
  }

  // ---------- Keyboard ----------
  function moveFocus(i) {
    for (const c of cells) c.tabIndex = -1;
    const el = cellAt(i);
    if (el) { el.tabIndex = 0; el.focus({ preventScroll: false }); }
  }
  host.addEventListener('keydown', (e) => {
    const el = e.target.closest?.('.g-cell');
    if (!el) return;
    const i = Number(el.dataset.i);
    const total = cells.length;
    let next = null;
    if (isDays) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = i + 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = i - 1;
    } else {
      const d = Math.floor(i / per);
      const k = i % per;
      if (e.key === 'ArrowDown' && k < per - 1) next = i + 1;
      if (e.key === 'ArrowUp' && k > 0) next = i - 1;
      if (e.key === 'ArrowRight' && d < days - 1) next = i + per;
      if (e.key === 'ArrowLeft' && d > 0) next = i - per;
    }
    if (next != null && next >= 0 && next < total) {
      e.preventDefault();
      moveFocus(next);
    }
  });

  return {
    get selected() { return new Set(selected); },
    set(sel) { selected = new Set(sel); paint(); },
  };
}

function weekGap(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000 > 1;
}
