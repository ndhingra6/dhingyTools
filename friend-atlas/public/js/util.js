// DOM helpers. Text is always set with textContent, never innerHTML, so names
// and notes typed by the user can't inject markup.

/**
 * h('button', { class: 'btn', onclick: fn, dataset: { id: 1 } }, 'Save')
 * Children may be strings, numbers, nodes, arrays, or null/false (skipped).
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

/** Like el.replaceChildren(), but skips null/false and flattens arrays as h() does. */
export function setChildren(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 2);
  return letters.toUpperCase();
}

/** Formats 10-digit US numbers as (555) 123-4567; leaves anything else alone. */
export function formatPhone(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  const d = digits.length === 11 && digits[0] === '1' ? digits.slice(1) : digits;
  if (d.length === 10 && !/[a-z]/i.test(s)) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return s;
}

export function telHref(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

export function pluralize(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function formatMiles(mi) {
  if (mi < 0.1) return 'same spot';
  return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}

// Group colours: CSS classes c0..c8 in app.css, plus "cx" for no location.
export const COLOR_COUNT = 9;
export const NO_COLOR = 'cx';

let toastTimer;
export function toast(message, { type = 'info', timeout = 3500 } = {}) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.dataset.type = type;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (timeout) toastTimer = setTimeout(() => { el.hidden = true; }, timeout);
}

/** Resolves true if the user confirms. Uses the #confirm-dialog element. */
export function confirmDialog(message, { title = 'Are you sure?', confirmText = 'OK', danger = false } = {}) {
  const dialog = document.getElementById('confirm-dialog');
  dialog.querySelector('[data-title]').textContent = title;
  dialog.querySelector('[data-message]').textContent = message;
  const ok = dialog.querySelector('[data-ok]');
  ok.textContent = confirmText;
  ok.classList.toggle('danger', danger);
  ok.classList.toggle('primary', !danger);
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
