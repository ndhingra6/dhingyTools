// 3DP Cost Calculator: routing, the page shell and redraws.
import { store, today, go } from './ctx.js';
import * as V from './views.js';
import { quotePage } from './quoteview.js';
import { settingsDialog } from './forms.js';
import { acceptDrops } from './import.js';
import { h, toast, downloadFile } from './ui.js';

const view = document.getElementById('view');
const TITLES = { calculator: 'Calculator', prints: 'Saved prints', quote: 'Customer quote', gear: 'Printers & filaments' };

function route() {
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'calculator';
  return TITLES[name] ? name : 'calculator';
}

function build(name) {
  switch (name) {
    case 'prints': return V.prints();
    case 'gear': return V.gear();
    case 'quote': return quotePage();
    default: return V.calculator();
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

  let node;
  try {
    node = build(name);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your prints are safe; try the calculator.'),
      h('a', { class: 'btn', href: '#/' }, 'Calculator'));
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
  document.title = `${TITLES[name]} · 3DP Cost Calculator`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) {
      scrollTo({ top: 0 });
      if (!key) view.focus({ preventScroll: true });
    }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('pc-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('new-btn').addEventListener('click', () => { store.resetDraft(); go('/'); setTimeout(() => view.querySelector('[data-key="name"]')?.focus(), 0); });
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`3dp-costs-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

// A slicer file dropped anywhere on the page fills in the calculator.
acceptDrops(document.body);

render();
document.documentElement.classList.add('ready');
