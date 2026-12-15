// Subscription Tracker: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import { readPrefill } from './prefill.js';
import { subDialog } from './forms.js';
import { wallet } from './wallet.js';
import { importDialog } from './import.js';
import { settingsDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { trialAlerts, endedTrials, cardAlerts } from './billing.js';

const view = document.getElementById('view');
const TITLES = { overview: 'Overview', subscriptions: 'Subscriptions', calendar: 'Calendar', wallet: 'Wallet' };

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const name = path.split('/').filter(Boolean)[0] || 'overview';
  return { name: TITLES[name] ? name : 'overview', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function build(r) {
  switch (r.name) {
    case 'subscriptions': return V.subscriptions();
    case 'calendar': return V.calendar(r.params);
    case 'wallet': return wallet();
    default: return V.overview();
  }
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
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your list is safe; try the overview.'),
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
  // Trials that need a decision and cards about to run out show as a count in the tab title.
  const t = today();
  const { subs, methods, settings } = store.state;
  const pending = trialAlerts(subs, t, settings.alertDays).length + endedTrials(subs, t).length + cardAlerts(methods, subs, t, settings.cardAlertDays).length;
  document.title = `${pending ? `(${pending}) ` : ''}${TITLES[r.name]} · Subscription Tracker`;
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
document.addEventListener('st-render', render);
store.subscribe(() => render());

// A new day changes every countdown: redraw when the date rolls over.
const checkDay = () => { if (today() !== renderedDay && !document.querySelector('dialog[open]')) render(); };
setInterval(checkDay, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });

// ---------- Shell ----------
document.getElementById('add-btn').addEventListener('click', () => V.addSub());
document.getElementById('settings-btn').addEventListener('click', () => settingsDialog({ openImport: importDialog }));
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`subscriptions-${today()}.json`, store.exportJSON());
  try { localStorage.setItem('subscription-tracker:last-backup', today()); } catch { /* ignore */ }
  toast('Backup downloaded');
});

// Keyboard: N adds a subscription, / jumps to the search box.
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); V.addSub(); }
  else if (e.key === '/') {
    const box = view.querySelector('input[type="search"]');
    if (box) { e.preventDefault(); box.focus(); }
  }
});

// Opened from another tool ("Track in Subscription Tracker"): start a new subscription with its details.
function openPrefill() {
  const start = readPrefill(location.hash);
  if (!start) return;
  history.replaceState(null, '', `${location.pathname}${location.search}#/`);
  render();
  subDialog(null, start);
}
addEventListener('hashchange', openPrefill);

render();
openPrefill();
document.documentElement.classList.add('ready');
