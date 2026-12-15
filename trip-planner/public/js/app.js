// Trip Planner: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import { settingsDialog, tripDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';

const view = document.getElementById('view');

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  if (parts[0] === 'trip' && parts[1]) return { name: 'trip', id: decodeURIComponent(parts[1]), section: parts[2] || 'itinerary' };
  if (parts[0] === 'import' && parts[1]) return { name: 'import', code: parts.slice(1).join('/') };
  return { name: 'trips' };
}

function build(r) {
  if (r.name === 'trip') return V.trip(r.id, r.section);
  if (r.name === 'import') return V.importView(r.code);
  return V.overview();
}

function titleOf(r) {
  if (r.name === 'trip') return store.trip(r.id)?.name || 'Trip';
  if (r.name === 'import') return 'Shared trip';
  return 'Trips';
}

let lastHash = null;
function render() {
  const r = route();
  // A shared link is read once; redraws from saving elsewhere shouldn't reopen it.
  if (r.name === 'import' && location.hash === lastHash && view.firstChild) return;
  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your trips are safe; try the list of trips.'),
      h('a', { class: 'btn', href: '#/' }, 'All trips'));
  }
  // Keep the scroll position when the same page redraws (ticking items off a long list).
  const y = scrollY;
  view.replaceChildren(node);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === 'trips') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${titleOf(r)} · Trip Planner`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    const samePage = lastHash && r.name === 'trip' && lastHash.split('/').slice(0, 3).join('/') === location.hash.split('/').slice(0, 3).join('/');
    lastHash = location.hash;
    if (!first && !samePage) { scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
    else if (samePage) scrollTo({ top: y });
  } else {
    scrollTo({ top: y });
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('tp-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => tripDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`trip-planner-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

render();
document.documentElement.classList.add('ready');
