// Pantry & Freezer: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import { itemDialog, settingsDialog } from './forms.js';
import { useSoon, runningLow } from './stock.js';
import { h, toast, downloadFile } from './ui.js';

const view = document.getElementById('view');
const TITLES = { all: 'On hand', soon: 'Use soon', low: 'Running low' };

function route() {
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'all';
  return TITLES[name] ? name : 'all';
}

function build(name) {
  switch (name) {
    case 'soon': return V.soon();
    case 'low': return V.low();
    default: return V.onHand();
  }
}

/** Counts on the tabs, so what needs you shows from any page. */
function tabCounts() {
  const items = store.state.items;
  const counts = { soon: useSoon(items, today(), store.state.settings.soonDays).length, low: runningLow(items).length };
  for (const a of document.querySelectorAll('.tabs a')) {
    a.querySelector('.tab-count')?.remove();
    const n = counts[a.dataset.tab];
    if (n) a.append(h('span', { class: `tab-count${a.dataset.tab === 'soon' ? ' warn' : ''}`, 'aria-label': `(${n})` }, String(n)));
  }
}

let lastHash = null;
function render() {
  const name = route();
  // Keep the caret where it was if a text box caused this redraw.
  const active = document.activeElement;
  const key = view.contains(active) ? active?.dataset?.key : null;
  let caret = null;
  try { caret = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null; } catch { /* not a text box */ }
  const scroll = scrollY;

  let node;
  try {
    node = build(name);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. What you saved is safe; try the main list.'),
      h('a', { class: 'btn', href: '#/' }, 'On hand'));
  }
  view.replaceChildren(node);
  document.body.dataset.page = name;
  tabCounts();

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
  document.title = `${TITLES[name]} · Pantry & Freezer`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) {
      scrollTo({ top: 0 });
      if (!key) view.focus({ preventScroll: true });
    }
  } else if (scrollY !== scroll) scrollTo({ top: scroll });
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('pt-render', render);
store.subscribe(() => render());
// Another tab (or the home page's Quick add) changed the list: show it, so a save here doesn't undo it.
addEventListener('storage', e => { if (e.key === 'pantry:v1' || e.key === null) store.reload(); });

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('new-btn').addEventListener('click', () => itemDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`pantry-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

// The date changes at midnight; redraw when the tab comes back so "use soon" is right.
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== shownDay) { shownDay = today(); render(); }
});

render();
document.documentElement.classList.add('ready');
