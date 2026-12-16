// Home Maintenance Calendar: routing, the page shell and redraws.
import { store } from './ctx.js';
import * as V from './views.js';
import * as M from './views-more.js';
import * as P from './views-projects.js';
import * as R from './views-pros.js';
import { startAutoSync } from './autosync.js';
import { settingsDialog, taskDialog, exportDialog } from './forms.js';
import { h, toast, downloadFile } from './ui.js';
import { todayISO } from './schedule.js';

const view = document.getElementById('view');
const TITLES = { upcoming: 'Up next', calendar: 'Calendar', tasks: 'All tasks', appliances: 'Appliances', projects: 'Projects', project: 'Project', pros: 'Pros', home: 'My home', print: 'Printable checklist' };

function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split(/[/?]/);
  return { name: TITLES[name] ? name : 'upcoming', arg };
}

function build({ name, arg }) {
  switch (name) {
    case 'calendar': return V.calendar(arg);
    case 'tasks': return V.tasks();
    case 'home': return V.home();
    case 'appliances': return M.appliances();
    case 'projects': return P.projects();
    case 'project': return P.project(arg);
    case 'pros': return R.pros();
    case 'print': return M.printView(arg);
    default: return V.upcoming();
  }
}

let lastHash = null;
let lastName = null;
function render() {
  const r = route();
  if (lastName === 'home' && r.name !== 'home') V.resetHomeDraft();
  lastName = r.name;
  // Keep the caret where it was if a text box caused this redraw.
  const active = document.activeElement;
  const key = view.contains(active) ? active?.dataset?.key : null;
  let caret = null;
  try { caret = key && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null; } catch { /* not a text box */ }
  const scrollY = window.scrollY;

  let node;
  try {
    node = build(r);
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your tasks are safe; try Up next.'),
      h('a', { class: 'btn', href: '#/' }, 'Up next'));
  }
  view.replaceChildren(node);

  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === (r.name === 'print' ? 'upcoming' : r.name === 'project' ? 'projects' : r.name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (key) {
    const el = view.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret) try { el.setSelectionRange(...caret); } catch { /* not a text box */ }
    }
  }
  document.title = `${TITLES[r.name]} · Home Maintenance Calendar`;
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    if (!first) {
      scrollTo({ top: 0 });
      if (!key) view.focus({ preventScroll: true });
    }
  } else {
    scrollTo({ top: scrollY });
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('hm-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('add-btn').addEventListener('click', () => taskDialog(null));
document.getElementById('ics-btn').addEventListener('click', () => exportDialog());
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`home-maintenance-${todayISO()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

render();
startAutoSync();
document.documentElement.classList.add('ready');
