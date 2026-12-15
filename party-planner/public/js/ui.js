// Small DOM helpers shared by the views and dialogs. User text only ever
// goes in through textContent or attributes, never as HTML.
import { icon } from './icons.js';

export { icon };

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

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function button(label, { kind = '', ico, onclick, title, type = 'button', ...rest } = {}) {
  return h('button', { type, class: `btn ${kind}`.trim(), onclick, title, ...rest }, ico ? icon(ico) : null, label ? h('span', null, label) : null);
}
export function linkButton(label, href, { kind = '', ico, external, ...rest } = {}) {
  return h('a', { class: `btn ${kind}`.trim(), href, ...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...rest },
    ico ? icon(ico) : null, label ? h('span', null, label) : null, external ? icon('external', 'ext') : null);
}

// ---------- Toasts ----------
let toastTimer = 0;
export function toast(message, { action, onAction } = {}) {
  const host = document.getElementById('toast');
  clearTimeout(toastTimer);
  host.replaceChildren(h('span', null, message),
    ...(action ? [h('button', { type: 'button', class: 'toast-action', onclick: () => { host.classList.remove('show'); onAction?.(); } }, action)] : []));
  host.classList.add('show');
  toastTimer = setTimeout(() => host.classList.remove('show'), action ? 7000 : 3200);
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

export function dialogHead(title, close, lead) {
  return h('div', { class: 'dlg-head' },
    lead || null,
    h('h2', null, title),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, icon('x')));
}

export function confirmDialog(message, { title = 'Are you sure?', ok = 'Delete', danger = true } = {}) {
  return openDialog(close => h('form', { class: 'dlg-body', onsubmit: e => { e.preventDefault(); close(true); } },
    dialogHead(title, close),
    h('p', { class: 'dlg-text' }, message),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close(false) }),
      button(ok, { kind: danger ? 'danger' : 'primary', type: 'submit', autofocus: true }))), { label: title });
}

/** A labelled form field. */
export function field(label, control, hint, { cls = '' } = {}) {
  return h('label', { class: `field ${cls}`.trim() }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

/** Like field(), for controls made of buttons (stepper, segmented). A <label>
 * around buttons would make a tap on the caption press the first button. */
export function group(label, control, hint) {
  const id = `g-${Math.random().toString(36).slice(2, 9)}`;
  return h('div', { class: 'field', role: 'group', 'aria-labelledby': id }, h('span', { class: 'field-label', id }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

/** Segmented control. options: [[value, label]]. */
export function segmented(options, value, onChange, { label, small } = {}) {
  const el = h('div', { class: `seg${small ? ' small' : ''}`, role: 'radiogroup', 'aria-label': label });
  const draw = v => {
    el.replaceChildren(...options.map(([val, text]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(val === v), class: val === v ? 'on' : '',
      onclick: () => { if (val !== v) { draw(val); onChange(val); } },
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

/** A − n + control. onChange(n) runs on every change. */
export function stepper(value, { min = 0, max = 999, onChange, label = 'How many' } = {}) {
  let n = value;
  const out = h('output', { 'aria-live': 'polite' }, String(n));
  const minus = h('button', { type: 'button', 'aria-label': `${label}: one fewer`, onclick: () => set(n - 1) }, icon('minus'));
  const plus = h('button', { type: 'button', 'aria-label': `${label}: one more`, onclick: () => set(n + 1) }, icon('plus'));
  function set(v) {
    n = Math.max(min, Math.min(max, v));
    out.textContent = String(n);
    minus.disabled = n <= min;
    plus.disabled = n >= max;
    onChange?.(n);
  }
  minus.disabled = n <= min;
  plus.disabled = n >= max;
  return h('span', { class: 'stepper', role: 'group', 'aria-label': label }, minus, out, plus);
}

/** Copies text, with a toast either way. Returns whether it worked. */
export async function copyText(text, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return true;
  } catch {
    toast('Couldn’t copy here. Select the text and copy it yourself.');
    return false;
  }
}
