// Vehicle Log: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import * as X from './extras.js';
import { settingsDialog, vehicleDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { readModPrefill } from './mods.js';
import { modDialog } from './modsview.js';

const view = document.getElementById('view');

function route() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split(/[/?]/);
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'car' && id && parts[2] === 'glovebox') return { name: 'glovebox', id: decodeURIComponent(id), tab: 'overview' };
  if (name === 'car' && id) return { name: 'car', id: decodeURIComponent(id), tab: 'overview' };
  if (name === 'glovebox') return { name: 'glovebox', id: '', tab: 'overview' };
  if (name === 'share' && id) return { name: 'share', id, tab: 'overview' };
  if (name === 'history') return { name: 'history', tab: 'history' };
  if (name === 'report') return { name: 'report', tab: 'report' };
  return { name: 'overview', tab: 'overview' };
}

function build(r) {
  switch (r.name) {
    case 'car': return V.car(r.id);
    case 'history': return V.history();
    case 'report': return X.report();
    case 'glovebox': return X.glovebox(r.id);
    case 'share': return X.shareImport(r.id);
    default: return V.overview();
  }
}

function titleOf(r) {
  if (r.name === 'car') return store.vehicle(r.id)?.name || 'Vehicle';
  return { history: 'History', report: 'Yearly cost report', glovebox: 'Glovebox page', share: 'Shared vehicles' }[r.name] || 'Overview';
}

let lastHash = null;
function render() {
  const r = route();
  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your log is safe; try the overview.'),
      h('a', { class: 'btn', href: '#/' }, 'Overview'));
  }
  view.replaceChildren(node);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === r.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${titleOf(r)} · Vehicle Log`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) { scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

// A part sent from another tool before any vehicle exists waits here (this
// tab only, so it never goes into backups or sync) until one is added.
const PENDING = 'vehicle-log:pending-mod';
const hasCar = () => store.state.vehicles.some(v => !v.archived);
function pendingMod() {
  try { return JSON.parse(sessionStorage.getItem(PENDING) || 'null'); } catch { return null; }
}

/** A link from another tool (#/add-mod?...) opens the Add a mod dialog over the overview. */
function openPrefill() {
  const prefill = readModPrefill(location.hash);
  if (!prefill) return false;
  history.replaceState(null, '', '#/');
  render();
  if (hasCar()) modDialog(null, null, prefill);
  else {
    try { sessionStorage.setItem(PENDING, JSON.stringify(prefill)); } catch { /* storage blocked: the toast still explains */ }
    toast(`Add a vehicle first. “${prefill.name}” will be ready to add to it.`);
  }
  return true;
}

/** Once a vehicle exists, offers the part that was waiting for one. */
function offerPending() {
  const prefill = pendingMod();
  if (!prefill || !hasCar()) return;
  sessionStorage.removeItem(PENDING);
  setTimeout(() => modDialog(null, null, prefill)); // after the vehicle dialog closes
}

addEventListener('hashchange', () => { if (!openPrefill()) render(); });
document.addEventListener('vl-render', render);
store.subscribe(() => { render(); offerPending(); });

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => vehicleDialog());
document.getElementById('share-btn').addEventListener('click', () => X.shareDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`vehicle-log-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

if (!openPrefill()) render();
offerPending();
document.documentElement.classList.add('ready');
