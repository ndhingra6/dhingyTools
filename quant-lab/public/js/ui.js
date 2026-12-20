// Small DOM and formatting helpers shared by the views.

/**
 * Builds an element. attrs: class, text, on: { event: fn }, dataset, style,
 * and any other attribute. Children may be nodes, text, arrays or null.
 * Text always goes in as text, never as HTML.
 */
export function h(tag, attrs = {}, ...children) {
  const isSvg = tag.startsWith('svg:');
  const el = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val);
        else el.style[prop] = val;
      }
    }
    else if (!isSvg && k in el && typeof v !== 'string' && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const svg = (tag, attrs, ...children) => h(`svg:${tag}`, attrs, ...children);

/** Appends children like h() does: arrays flattened, null and false skipped. */
export function put(el, ...children) {
  append(el, children);
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

const MINUS = '\u2212';

/** 1,234.57 with a real minus sign; '—' when there's no number. */
export function num(x, dp = 2) {
  if (x === Infinity) return 'Unlimited';
  if (x === -Infinity) return `${MINUS}Unlimited`;
  if (x == null || !isFinite(x)) return '—';
  const s = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return (x < 0 && Number(s.replace(/,/g, '')) !== 0 ? MINUS : '') + s;
}

/** n significant figures: 0.0000123 stays readable where fixed decimals show 0.0000. */
export function sig(x, n = 3) {
  if (x == null || !isFinite(x)) return '—';
  if (x === 0) return '0';
  const dp = Math.max(0, Math.min(10, n - 1 - Math.floor(Math.log10(Math.abs(x)))));
  return num(x, dp);
}

export function money(x, dp = 2) {
  if (x === Infinity) return 'Unlimited';
  if (x === -Infinity) return 'Unlimited';
  if (x == null || !isFinite(x)) return '—';
  const s = num(Math.abs(x), dp);
  return (x < 0 && s !== num(0, dp) ? MINUS : '') + '$' + s;
}

/** Signed money: +$12.00 / −$3.50. */
export function moneySigned(x, dp = 2) {
  if (x == null || !isFinite(x)) return money(x, dp);
  return (x > 0 && money(x, dp) !== money(0, dp) ? '+' : '') + money(x, dp);
}

/** A decimal as a percentage: 0.123 → 12.3%. */
export function pct(x, dp = 1) {
  if (x == null || !isFinite(x)) return '—';
  return `${num(x * 100, dp)}%`;
}

export function pctSigned(x, dp = 1) {
  if (x == null || !isFinite(x)) return '—';
  return (x > 0 && num(x * 100, dp) !== num(0, dp) ? '+' : '') + pct(x, dp);
}

/** Compact for chart axes: 1,200 → 1.2K, 3,400,000 → 3.4M. */
export function compact(x) {
  if (!isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a >= 1e9) return num(x / 1e9, a >= 1e10 ? 0 : 1) + 'B';
  if (a >= 1e6) return num(x / 1e6, a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e4) return num(x / 1e3, 0) + 'K';
  return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = i => MONTHS[i];

/** 'YYYY-MM-DD' → 'Mar 5, 2024'. */
export function longDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function plural(n, one, many = `${one}s`) {
  return `${num(n, 0)} ${n === 1 ? one : many}`;
}

export function debounce(fn, ms = 200) {
  let t;
  const run = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  run.now = (...a) => { clearTimeout(t); fn(...a); };
  return run;
}

/* ---------------- Form pieces ---------------- */

let uid = 0;
export const nextId = p => `${p}-${++uid}`;

/**
 * A labelled number field. get() reads the current value from state and
 * set(v) is called with each valid number typed. Out-of-range input is
 * shown as invalid and not passed on.
 */
export function numberField({ label, hint, unit, prefix, get, set, min, max, step = 'any', wide }) {
  const id = nextId('f');
  const input = h('input', {
    id, type: 'number', inputmode: 'decimal', step: String(step), value: String(get()),
    min: min != null ? String(min) : null, max: max != null ? String(max) : null,
  });
  const note = h('span', { class: 'field-hint' }, hint || '');
  if (!hint) note.hidden = true;
  input.addEventListener('input', () => {
    const v = input.value === '' ? NaN : Number(input.value);
    const ok = isFinite(v) && (min == null || v >= min) && (max == null || v <= max);
    input.setAttribute('aria-invalid', ok ? 'false' : 'true');
    if (ok) set(v);
  });
  input.addEventListener('blur', () => {
    if (input.getAttribute('aria-invalid') === 'true') { input.value = String(get()); input.setAttribute('aria-invalid', 'false'); }
  });
  const box = h('span', { class: `unit-in${prefix ? ' has-prefix' : ''}${unit ? ' has-unit' : ''}` },
    prefix ? h('span', { class: 'pre', 'aria-hidden': 'true' }, prefix) : null,
    input,
    unit ? h('span', { class: 'unit', 'aria-hidden': 'true' }, unit) : null);
  const field = h('div', { class: `field${wide ? ' wide' : ''}` }, h('label', { class: 'field-label', for: id }, label), box, note);
  field.input = input;
  field.refresh = () => { if (document.activeElement !== input) input.value = String(get()); };
  return field;
}

/** A segmented control (radio group). options: [[value, label], …]. */
export function seg({ label, options, get, set, small }) {
  const group = h('div', { class: `seg${small ? ' small' : ''}`, role: 'radiogroup', 'aria-label': label });
  const buttons = options.map(([value, text]) => h('button', {
    type: 'button', role: 'radio', text,
    on: { click: () => { set(value); paint(); } },
  }));
  function paint() {
    buttons.forEach((b, i) => {
      const on = options[i][0] === get();
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
  }
  group.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const i = options.findIndex(o => o[0] === get());
    const n = (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
    set(options[n][0]); paint(); buttons[n].focus();
  });
  group.append(...buttons);
  paint();
  group.refresh = paint;
  return group;
}

export function selectField({ label, options, get, set, hint }) {
  const id = nextId('s');
  const sel = h('select', { id, on: { change: () => set(sel.value) } },
    options.map(([v, t]) => h('option', { value: v, text: t })));
  sel.value = get();
  return h('div', { class: 'field' }, h('label', { class: 'field-label', for: id }, label), sel, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

export function check({ label, get, set, hint }) {
  const input = h('input', { type: 'checkbox', checked: !!get(), on: { change: () => set(input.checked) } });
  return h('label', { class: 'check' }, input, h('span', {}, label, hint ? h('small', { class: 'muted block' }, hint) : null));
}

/** A stat tile: label, value and an optional line under it. */
export function tile(label, value, sub, tone) {
  return h('div', { class: `stat${tone ? ` ${tone}` : ''}` },
    h('span', { class: 'stat-label' }, label),
    h('span', { class: 'stat-val' }, value),
    sub ? h('span', { class: 'stat-sub' }, sub) : null);
}

export function card(title, ...children) {
  return h('section', { class: 'card' }, title ? h('div', { class: 'card-head' }, typeof title === 'string' ? h('h2', { text: title }) : title) : null, ...children);
}

/* ---------------- Toast ---------------- */

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
