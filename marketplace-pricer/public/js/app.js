// Marketplace Pricer: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import { garage } from './garage-view.js';
import { writer } from './writer-view.js';
import { settingsDialog, itemDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { readPrefill } from './prefill.js';

const view = document.getElementById('view');
const TITLES = { items: 'Items', sold: 'Sold & earnings', page: 'Sale page', garage: 'Garage sale', writer: 'Listing writer' };

function route() {
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'items';
  return TITLES[name] ? name : 'items';
}

function build(name) {
  switch (name) {
    case 'sold': return V.sold();
    case 'page': return V.salePage();
    case 'garage': return garage();
    case 'writer': return writer();
    default: return V.items();
  }
}

let lastHash = null;
function render() {
  const name = route();
  // Keep focus (and the caret) in a text box that caused this redraw.
  const active = document.activeElement;
  const key = view.contains(active) ? active?.dataset?.key : null;
  let caret = null;
  try { caret = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null; } catch { /* not a text box */ }

  let node;
  try {
    node = build(name);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your items are safe; try the list.'),
      h('a', { class: 'btn', href: '#/' }, 'Items'));
  }
  view.replaceChildren(node);

  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (key) {
    const el = view.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret) try { el.setSelectionRange(...caret); } catch { /* not a text box */ }
    }
  }
  document.title = `${TITLES[name]} · Marketplace Pricer`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) {
      scrollTo({ top: 0 });
      if (!key) view.focus({ preventScroll: true });
    }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Remove some photos, or download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('mp-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => itemDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`marketplace-pricer-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

// Opened from another tool's "Sell this": start a new item with its details.
function openPrefill() {
  const start = readPrefill(location.hash);
  if (!start) return;
  history.replaceState(null, '', `${location.pathname}${location.search}#/`);
  render();
  itemDialog(null, start);
}
addEventListener('hashchange', openPrefill);

render();
openPrefill();
document.documentElement.classList.add('ready');
