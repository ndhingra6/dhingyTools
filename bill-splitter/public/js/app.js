// Bill Splitter: routing, the page shell and redraws.
import { store, today } from './ctx.js';
import * as V from './views.js';
import { settingsDialog, addMenu } from './forms.js';
import { h, toast, downloadFile } from './ui.js';

const view = document.getElementById('view');

function route() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  if (name === 'person' && id) return { name: 'person', id: decodeURIComponent(id), tab: 'balances' };
  if (name === 'activity') return { name: 'activity', tab: 'activity' };
  if (name === 'people') return { name: 'people', tab: 'people' };
  return { name: 'balances', tab: 'balances' };
}

function build(r) {
  switch (r.name) {
    case 'person': return V.person(r.id);
    case 'activity': return V.activity();
    case 'people': return V.people();
    default: return V.balances();
  }
}

function titleOf(r) {
  if (r.name === 'person') return store.person(r.id)?.name || 'Person';
  return { activity: 'Activity', people: 'People' }[r.name] || 'Balances';
}

let lastHash = null;
function render() {
  const r = route();
  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your ledger is safe; try Balances.'),
      h('a', { class: 'btn', href: '#/' }, 'Balances'));
  }
  view.replaceChildren(node);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === r.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = `${titleOf(r)} · Bill Splitter`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) { scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('bs-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => addMenu());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`bill-splitter-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

render();
document.documentElement.classList.add('ready');
