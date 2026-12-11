// The hexagon colour wheel that pops up when someone picks their own
// colours for the map's gradient. Up to 5 picks; the map blends them from
// west to east in the order they were picked, and previews every change.
import { h, setChildren } from './util.js';
import {
  hexWheelCells, hexPoints, wheelCellColor, colorName, textColorFor, cellInDirection,
} from './lib/hexwheel.js';
import { MAX_GRADIENT_COLORS, normalizeColors, gradientCss } from './lib/shading.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = 13; // cell size in SVG units, centre to corner
const CELLS = hexWheelCells(6);
const CENTER = CELLS.findIndex((c) => c.ring === 0);
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];

function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  el.append(...children.filter(Boolean));
  return el;
}

const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * @param opts.colors    colours picked before, if any
 * @param opts.theme     'light' | 'dark'
 * @param opts.onChange(colors)  called after every change, for a live preview
 * @returns Promise of the picked colours (1 to 5), or null if cancelled
 */
export function pickGradientColors({ colors = [], theme = 'light', onChange } = {}) {
  const dialog = document.getElementById('color-dialog');
  let picked = normalizeColors(colors);
  let brightness = 1;
  let result = null;

  // ---------- The wheel ----------
  const pad = SIZE + 3;
  const xs = CELLS.map((c) => c.x * SIZE);
  const ys = CELLS.map((c) => c.y * SIZE);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const viewBox = `${minX} ${minY} ${Math.max(...xs) + pad - minX} ${Math.max(...ys) + pad - minY}`;
  const colorAt = (i) => wheelCellColor(CELLS[i], brightness);
  const indexOf = (color) => CELLS.findIndex((_, i) => colorAt(i) === color);

  let active = picked.length && indexOf(picked[0]) >= 0 ? indexOf(picked[0]) : CENTER;
  let columnX = CELLS[active].x;

  const cellEls = CELLS.map((c, i) => svg('polygon', {
    points: hexPoints(c.x * SIZE, c.y * SIZE, SIZE - 0.9),
    class: 'hex-cell',
    role: 'button',
    tabindex: i === active ? 0 : -1,
    'data-index': i,
  }, svg('title')));
  const marks = svg('g', { class: 'hex-marks', 'aria-hidden': 'true' });
  const focusRing = svg('polygon', { class: 'hex-focus', points: '' });
  const wheel = svg('svg', {
    class: 'hex-wheel', viewBox, role: 'group',
    'aria-label': 'Color wheel. Arrow keys move, Enter picks or removes a color.',
  }, svg('g', {}, ...cellEls), marks, focusRing);

  wheel.addEventListener('click', (e) => {
    const i = e.target.closest?.('.hex-cell')?.dataset.index;
    if (i == null) return;
    setActive(Number(i), { focus: false });
    toggle(colorAt(Number(i)));
  });
  wheel.addEventListener('keydown', (e) => {
    if (KEYS[e.key]) {
      e.preventDefault();
      const [dx, dy] = KEYS[e.key];
      const next = cellInDirection(CELLS, active, dx, dy, columnX);
      setActive(next);
      if (dx) columnX = CELLS[next].x;
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(CENTER);
      columnX = CELLS[CENTER].x;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle(colorAt(active));
    }
  });
  wheel.addEventListener('focusin', () => drawFocus());
  wheel.addEventListener('focusout', () => focusRing.setAttribute('points', ''));

  function setActive(i, { focus = true } = {}) {
    cellEls[active].setAttribute('tabindex', '-1');
    active = i;
    cellEls[active].setAttribute('tabindex', '0');
    if (focus) cellEls[active].focus();
    drawFocus();
  }

  function drawFocus() {
    // Keyboard focus only; a mouse click already shows where it landed.
    if (!wheel.contains(document.activeElement) || !document.activeElement.matches(':focus-visible')) {
      focusRing.setAttribute('points', '');
      return;
    }
    const c = CELLS[active];
    focusRing.setAttribute('points', hexPoints(c.x * SIZE, c.y * SIZE, SIZE + 1.2));
  }

  // ---------- Brightness ----------
  const slider = h('input', {
    type: 'range', min: '35', max: '100', step: '5', value: '100', 'aria-label': 'Brightness',
  });
  slider.addEventListener('input', () => {
    brightness = Number(slider.value) / 100;
    render();
  });

  // ---------- Picked colours ----------
  const list = h('ol', { class: 'picked-list', 'aria-label': 'Picked colors, west to east' });
  const preview = h('div', { class: 'picked-preview' });
  const status = h('p', { class: 'picked-status', role: 'status', 'aria-live': 'polite' });
  const reverseBtn = h('button', { type: 'button', class: 'btn small', title: 'Swap west and east', onclick: () => change(picked.slice().reverse()) }, '⇄ Reverse');
  const clearBtn = h('button', { type: 'button', class: 'btn small ghost', onclick: () => change([]) }, 'Clear');
  const doneBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => { result = picked.slice(); dialog.close(); } }, 'Use these colors');

  function toggle(color) {
    if (picked.includes(color)) {
      change(picked.filter((c) => c !== color));
    } else if (picked.length >= MAX_GRADIENT_COLORS) {
      status.textContent = `You can pick up to ${MAX_GRADIENT_COLORS} colors. Remove one to add another.`;
      status.classList.add('warn');
    } else {
      change([...picked, color]);
    }
  }

  function change(next) {
    picked = next;
    render();
    if (picked.length) onChange?.(picked.slice());
  }

  function render() {
    cellEls.forEach((el, i) => {
      const color = colorAt(i);
      const n = picked.indexOf(color);
      const label = `${colorName(color)} ${color}${n >= 0 ? `, picked ${ORDINALS[n]}` : ''}`;
      el.setAttribute('fill', color);
      el.setAttribute('aria-label', label);
      el.setAttribute('aria-pressed', String(n >= 0));
      el.firstChild.textContent = label;
    });

    marks.replaceChildren(...picked.flatMap((color, n) => {
      const i = indexOf(color);
      if (i < 0) return []; // picked at another brightness
      const { x, y } = CELLS[i];
      const pts = hexPoints(x * SIZE, y * SIZE, SIZE - 1.6);
      return [
        svg('polygon', { class: 'hex-mark-outer', points: pts }),
        svg('polygon', { class: 'hex-mark-inner', points: pts }),
        svg('text', { class: 'hex-mark-num', x: x * SIZE, y: y * SIZE + 0.5, fill: textColorFor(color) }, document.createTextNode(String(n + 1))),
      ];
    }));

    setChildren(list, Array.from({ length: MAX_GRADIENT_COLORS }, (_, n) => {
      const color = picked[n];
      if (!color) return h('li', { class: 'picked-slot', 'aria-hidden': 'true' });
      return h('li', {},
        h('button', {
          type: 'button', class: 'picked-chip', style: `--c:${color};--on:${textColorFor(color)}`,
          title: `Remove ${colorName(color)}`, 'aria-label': `Remove ${colorName(color)}, ${ORDINALS[n]} color`,
          onclick: () => change(picked.filter((c) => c !== color)),
        }, String(n + 1), h('span', { class: 'chip-x', 'aria-hidden': 'true' }, '✕')));
    }));

    preview.style.background = picked.length ? gradientCss(theme, { palette: 'custom', colors: picked }) : '';
    preview.classList.toggle('empty', !picked.length);
    status.classList.remove('warn');
    status.textContent = picked.length
      ? `${picked.length} of ${MAX_GRADIENT_COLORS} picked. ${picked.length === 1 ? 'One color fades from light to deep.' : 'The map blends them from west to east.'}`
      : `Pick 1 to ${MAX_GRADIENT_COLORS} colors.`;
    doneBtn.disabled = !picked.length;
    reverseBtn.disabled = picked.length < 2;
    clearBtn.disabled = !picked.length;
  }

  render();
  setChildren(dialog,
    h('header', { class: 'dialog-header' },
      h('h2', { id: 'color-dialog-title' }, 'Gradient colors'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕')),
    h('div', { class: 'dialog-body color-body' },
      h('p', { class: 'muted small' }, 'Pick colors in the order you want them, from west to east. Pick a color again to remove it.'),
      wheel,
      h('label', { class: 'brightness' }, h('span', {}, 'Brightness'), slider),
      h('div', { class: 'picked-row' }, list, h('div', { class: 'picked-tools' }, reverseBtn, clearBtn)),
      h('div', {}, preview, h('div', { class: 'preview-ends', 'aria-hidden': 'true' }, h('span', {}, 'West'), h('span', {}, 'East'))),
      status),
    h('footer', { class: 'dialog-footer' },
      h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancel'),
      doneBtn));

  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.replaceChildren();
      resolve(result);
    }, { once: true });
    dialog.showModal();
    cellEls[active].focus();
  });
}
