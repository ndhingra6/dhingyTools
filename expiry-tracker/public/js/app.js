// Document & ID Expiry Tracker: routing, the page shell and redraws.
import { store } from './ctx.js';
import * as V from './views.js';
import { settingsDialog, itemDialog, exportDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { todayISO } from './dates.js';

const view = document.getElementById('view');
const TITLES = { overview: 'Renewals', timeline: 'Timeline', archived: 'Archived' };

function route() {
  const [name] = location.hash.replace(/^#\/?/, '').split(/[/?]/);
  return { name: TITLES[name] ? name : 'overview' };
}

function build({ name }) {
  switch (name) {
    case 'timeline': return V.timeline();
    case 'archived': return V.archivedView();
    default: return V.overview();
  }
}

let lastHash = null;
function render() {
  const r = route();
  const scrollY = window.scrollY;
  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your dates are safe; try the overview.'),
      h('a', { class: 'btn', href: '#/' }, 'Overview'));
  }
  view.replaceChildren(node);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === (r.name === 'archived' ? 'overview' : r.name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${TITLES[r.name]} · Document & ID Expiry Tracker`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) { scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
  } else {
    scrollTo({ top: scrollY });
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('et-render', render);
store.subscribe(() => render());
// Another tab (or the home page's Quick add) changed the list: show it, so a save here doesn't undo it.
addEventListener('storage', e => { if (e.key === 'expiry-tracker:v1' || e.key === null) store.reload(); });

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => itemDialog(null));
document.getElementById('ics-btn').addEventListener('click', () => exportDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`expiry-tracker-${todayISO()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

render();
document.documentElement.classList.add('ready');
