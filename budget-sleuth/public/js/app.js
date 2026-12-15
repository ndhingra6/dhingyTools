// Budget Sleuth: routing, the page shell and redraws.
import { store, today, summary, syncSubscriptions, syncLinks } from './ctx.js';
import { SOURCES } from './links.js';
import * as V from './views.js';
import { importDialog } from './import.js';
import { settingsDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { monthKey } from './dates.js';

const view = document.getElementById('view');
const TITLES = { overview: 'Overview', transactions: 'Transactions', budgets: 'Budgets', goals: 'Goals', year: 'Year' };

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const name = path.split('/').filter(Boolean)[0] || 'overview';
  return { name: TITLES[name] ? name : 'overview', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function build(r) {
  switch (r.name) {
    case 'transactions': return V.transactions(r.params);
    case 'budgets': return V.budgets();
    case 'goals': return V.goals();
    case 'year': return V.year(r.params);
    default: return V.overview(r.params);
  }
}

// Recurring items add themselves when their day comes; check on each redraw.
function postDue() {
  const added = store.postRecurring(today());
  const subs = syncSubscriptions(today());
  const linked = syncLinks(today());
  const n = added.length + subs;
  if (n) toast(n === 1 ? `${added[0]?.note || 'A subscription charge'} was added` : `${n} recurring items and subscription charges were added`);
  else if (linked) toast(linked === 1 ? 'A cost from your other tools was added' : `${linked} costs and sales from your other tools were added`);
}

let lastHash = null;
let renderedDay = today();
function render() {
  const r = route();
  renderedDay = today();
  // Keep the caret where it was if a text box caused this redraw.
  const active = document.activeElement;
  const key = view.contains(active) ? active?.dataset?.key : null;
  let caret = null;
  try { caret = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null; } catch { /* not a text box */ }

  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your budget is safe; try the overview.'),
      h('a', { class: 'btn', href: '#/' }, 'Overview'));
  }
  view.replaceChildren(node);

  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === r.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (key) {
    const el = view.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret) try { el.setSelectionRange(...caret); } catch { /* not a text box */ }
    }
  }
  // Categories over budget show as a count in the tab title.
  const over = store.isEmpty() ? 0 : summary(monthKey(today())).rows.filter(x => x.level === 'over').length;
  document.title = `${over ? `(${over} over) ` : ''}${TITLES[r.name]} · Budget Sleuth`;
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
// Subscription Tracker open in another tab: pick up its changes.
const LINKED_KEYS = new Set(['subscription-tracker:v1', ...SOURCES.map(src => src.key)]);
addEventListener('storage', e => { if (LINKED_KEYS.has(e.key)) { postDue(); render(); } else if (e.key === 'meal-planner:v1') render(); });
document.addEventListener('bs-render', render);
store.subscribe(() => render());

// A new day can bring recurring items and changes the daily amount: redraw when the date rolls over.
const checkDay = () => { if (today() !== renderedDay && !document.querySelector('dialog[open]')) { postDue(); render(); } };
setInterval(checkDay, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });

// ---------- Shell ----------
document.getElementById('add-btn').addEventListener('click', () => V.addTxn());
document.getElementById('settings-btn').addEventListener('click', () => settingsDialog({ openImport: importDialog }));
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`budget-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

// Keyboard: N adds a transaction, I adds income, / jumps to the search box.
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); V.addTxn(); }
  else if (e.key === 'i' || e.key === 'I') { e.preventDefault(); V.addTxn({ kind: 'income' }); }
  else if (e.key === '/') {
    const box = view.querySelector('input[type="search"]');
    if (box) { e.preventDefault(); box.focus(); }
  }
});

postDue();
render();
document.documentElement.classList.add('ready');
