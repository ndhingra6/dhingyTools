// Small DOM helpers shared by the views and dialogs. User text only ever
// goes in through textContent or attributes, never as HTML.
import { icon } from './icons.js';
import { money as fmtMoney } from './shop.js';
import { STATUS_LABEL } from './store.js';
import { store } from './ctx.js';
import { formatDate, relativeDays } from './dates.js';

/** h('div', { class: 'x', onclick: fn }, child, [more], 'text') */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'vars') for (const [n, val] of Object.entries(v)) el.style.setProperty(n, val);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden') el[k] = !!v;
    else if (k === 'ref') v(el);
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

export { icon };
export const money = (n, opts) => fmtMoney(n, store.state.settings.region, opts);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase();
}

export function avatar(person, size = 'md') {
  return h('span', { class: `avatar ${size}`, vars: { '--c': person?.color || '#888' }, title: person?.name, 'aria-hidden': 'true' }, initials(person?.name));
}

export function statusPill(status) {
  return h('span', { class: `pill st-${status}` }, status === 'wrapped' ? icon('bow') : status === 'ordered' ? icon('truck') : null, STATUS_LABEL[status]);
}

/**
 * Words for deliveryInfo() from store.js. Short for chips on gift rows,
 * long for hints and the reminders panel.
 */
export function deliveryText(info, { long = false } = {}) {
  if (!info) return '';
  const day = formatDate(info.date, { weekday: false });
  const when = relativeDays(info.days).toLowerCase();
  const occ = info.occasion?.name;
  switch (info.kind) {
    case 'late': return long ? `Arrives ${day}, ${plural(info.daysLate, 'day')} after ${occ}. Try faster shipping or a backup gift.` : `Arrives ${plural(info.daysLate, 'day')} late`;
    case 'tight': return long ? `Arrives ${day}, the day of ${occ}. Cutting it close.` : 'Arrives on the day';
    case 'overdue': return long ? `Was due ${day}. Check the tracking.` : `Was due ${day}`;
    case 'on-way': return info.days === 0 ? 'Arrives today' : `Arrives ${day}${long ? ` (${when})` : ''}`;
    case 'order-late': return long ? `The order-by date was ${day}. Order now and pick fast shipping, or buy it in a shop.` : 'Order now';
    case 'order-soon': return info.days === 0 ? (long ? `Order today so it arrives before ${occ}.` : 'Order today') : `Order by ${day}${long ? ` (${when}) so it arrives before ${occ}` : ''}`;
    case 'order-by': return `Order by ${day}${long ? ` (${when}) so it arrives before ${occ}` : ''}`;
    default: return '';
  }
}

/** A small coloured note on a gift row or card, or null when there's nothing to say. */
export function deliveryChip(info) {
  if (!info) return null;
  const ico = info.kind.startsWith('order') ? 'calendar' : 'truck';
  return h('span', { class: `due due-${info.level}`, title: deliveryText(info, { long: true }) }, icon(ico), deliveryText(info));
}

/** A thin progress bar. tone: 'ok' | 'over' | 'muted'. */
export function bar(value, max, { tone, label } = {}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const t = tone || (max > 0 && value > max ? 'over' : 'ok');
  return h('div', { class: `bar ${t}`, role: 'img', 'aria-label': label || `${pct}%` }, h('span', { style: { width: `${pct}%` } }));
}

export function button(label, { kind = '', ico, onclick, title, type = 'button', ...rest } = {}) {
  return h('button', { type, class: `btn ${kind}`.trim(), onclick, title, ...rest }, ico ? icon(ico) : null, label ? h('span', null, label) : null);
}
export function linkButton(label, href, { kind = '', ico, external, ...rest } = {}) {
  return h('a', { class: `btn ${kind}`.trim(), href, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...rest },
    ico ? icon(ico) : null, label ? h('span', null, label) : null, external ? icon('external', 'ext') : null);
}

export function empty(ico, title, text, ...actions) {
  return h('div', { class: 'empty tile' },
    h('div', { class: 'empty-ico' }, icon(ico)),
    h('h2', null, title), text ? h('p', null, text) : null,
    actions.length ? h('div', { class: 'row-actions center' }, actions) : null);
}

// ---------- Toasts ----------
let toastTimer = 0;
export function toast(message, { action, onAction } = {}) {
  const host = document.getElementById('toast');
  clearTimeout(toastTimer);
  host.replaceChildren(h('span', null, message),
    ...(action ? [h('button', { type: 'button', class: 'toast-action', onclick: () => { host.classList.remove('show'); onAction?.(); } }, action)] : []));
  host.classList.add('show');
  toastTimer = setTimeout(() => host.classList.remove('show'), action ? 6000 : 3200);
}

// ---------- Dialogs ----------
/**
 * Opens a modal. build(close) returns the dialog's content.
 * Resolves with whatever close() is called with (undefined on Esc).
 */
export function openDialog(build, { wide = false, label = 'Dialog' } = {}) {
  return new Promise(resolve => {
    const dlg = h('dialog', { class: `dlg${wide ? ' wide' : ''}`, 'aria-label': label });
    let result;
    const close = value => { result = value; dlg.close(); };
    dlg.append(build(close));
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.addEventListener('mousedown', e => { if (e.target === dlg) close(); }); // backdrop click
    document.body.append(dlg);
    dlg.showModal();
    dlg.querySelector('[autofocus]')?.focus();
  });
}

export function dialogHead(title, close, ico) {
  return h('div', { class: 'dlg-head' },
    ico ? h('span', { class: 'dlg-ico' }, icon(ico)) : null,
    h('h2', null, title),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, icon('x')));
}

export function confirmDialog(message, { title = 'Are you sure?', ok = 'Delete', danger = true } = {}) {
  return openDialog(close => h('form', { class: 'dlg-body', onsubmit: e => { e.preventDefault(); close(true); } },
    dialogHead(title, close),
    h('p', { class: 'dlg-text' }, message),
    h('div', { class: 'dlg-actions' },
      button('Cancel', { onclick: () => close(false) }),
      button(ok, { kind: danger ? 'danger' : 'primary', type: 'submit', autofocus: true }))), { label: title });
}

/** A labelled form field. */
export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

/**
 * Chip editor for interests. Enter or comma adds, Backspace on an empty box
 * removes the last chip. onChange(list) runs after every change.
 */
export function chipInput(values, { placeholder = 'Add an interest…', onChange, key } = {}) {
  let list = [...values];
  const input = h('input', { type: 'text', placeholder, 'aria-label': placeholder, 'data-key': key, enterkeyhint: 'done', maxlength: 60 });
  const wrap = h('div', { class: 'chips-input', onclick: e => { if (e.target === wrap) input.focus(); } });
  const draw = () => {
    wrap.replaceChildren(...list.map((v, i) => h('span', { class: 'chip' }, v,
      h('button', { type: 'button', class: 'chip-x', 'aria-label': `Remove ${v}`, onclick: () => { list.splice(i, 1); draw(); onChange?.(list); } }, icon('x')))), input);
  };
  const add = () => {
    const parts = input.value.split(',').map(s => s.trim()).filter(Boolean);
    input.value = '';
    let changed = false;
    for (const p of parts) if (!list.some(x => x.toLowerCase() === p.toLowerCase())) { list.push(p.slice(0, 60)); changed = true; }
    if (changed) { draw(); onChange?.(list); input.focus(); }
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Backspace' && !input.value && list.length) { list.pop(); draw(); onChange?.(list); input.focus(); }
  });
  input.addEventListener('blur', () => { if (input.value.trim()) add(); });
  draw();
  return { el: wrap, get values() { if (input.value.trim()) add(); return list; } };
}

/** Segmented control. options: [[value, label]]. */
export function segmented(options, value, onChange, { label, small } = {}) {
  const el = h('div', { class: `seg${small ? ' small' : ''}`, role: 'radiogroup', 'aria-label': label });
  const draw = v => {
    el.replaceChildren(...options.map(([val, text]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(val === v), class: val === v ? 'on' : '',
      onclick: () => { draw(val); onChange(val); },
    }, text)));
  };
  draw(value);
  return el;
}

export function downloadFile(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
