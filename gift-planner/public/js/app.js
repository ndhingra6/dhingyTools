// Gift Planner: routing, the page shell and redraws.
import { store } from './ctx.js';
import * as V from './views.js';
import * as M from './views-more.js';
import { settingsDialog } from './forms.js';
import { drawLights, startSnow } from './decor.js';
import { h, toast, downloadFile } from './ui.js';
import { todayISO } from './dates.js';
import { initInstall } from './connect.js';

const view = document.getElementById('view');
const TAB_OF = { overview: 'overview', people: 'people', person: 'people', occasions: 'occasions', occasion: 'occasions', gifts: 'gifts', find: 'find', spending: 'spending', more: 'more', shopping: 'more', santa: 'more', thanks: 'more' };
const TITLES = { overview: 'Overview', people: 'People', person: 'Person', occasions: 'Occasions', occasion: 'Occasion', gifts: 'Gifts', find: 'Find gifts', spending: 'Spending', more: 'More', shopping: 'Shopping list', santa: 'Secret Santa', thanks: 'Thank-you notes' };

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const [name = 'overview', id = null] = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { name: TAB_OF[name] ? name : 'overview', id, params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

function build(r) {
  switch (r.name) {
    case 'people': return V.people();
    case 'person': return V.personPage(r.id);
    case 'occasions': return V.occasions();
    case 'occasion': return V.occasionPage(r.id);
    case 'gifts': return V.giftsBoard();
    case 'find': return V.findGifts(r.params);
    case 'spending': return M.spending();
    case 'more': return M.more();
    case 'shopping': return M.shopping();
    case 'santa': return r.id ? M.santaPage(r.id) : M.santaList();
    case 'thanks': return M.thanks();
    default: return V.overview();
  }
}

let lastHash = null;
function render() {
  const r = route();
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
    node = h('div', { class: 'empty tile' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your list is safe; try going back to the overview.'),
      h('a', { class: 'btn', href: '#/' }, 'Overview'));
  }
  view.replaceChildren(node);

  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === TAB_OF[r.name]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (key) {
    const el = view.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret) try { el.setSelectionRange(...caret); } catch { /* not a text box */ }
    }
  }
  if (location.hash !== lastHash) {
    const first = lastHash === null;
    lastHash = location.hash;
    document.title = `${TITLES[r.name]} · Gift Planner`;
    if (!first) {
      scrollTo({ top: 0 });
      if (!key) view.focus({ preventScroll: true });
    }
  }
  if (store.saveError) toast('Couldn’t save: this browser’s storage is full or blocked. Download a backup from Settings.');
}

addEventListener('hashchange', render);
document.addEventListener('gp-render', render);
store.subscribe(() => render());

// ---------- Shell ----------
document.getElementById('settings-btn').addEventListener('click', () => settingsDialog().then(render));
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`gift-planner-${todayISO()}.json`, store.exportJSON());
  try { localStorage.setItem('gift-planner:last-backup', todayISO()); } catch { /* ignore */ }
  toast('Backup downloaded');
});

// Keyboard: "/" jumps to Find gifts' search box when nothing is focused.
addEventListener('keydown', e => {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') && !document.querySelector('dialog[open]')) {
    const box = view.querySelector('input[type="search"]');
    if (box) { e.preventDefault(); box.focus(); }
  }
});

// ---------- Decorations ----------
const lightsHost = document.getElementById('lights');
const snowCanvas = document.getElementById('snow');
let snow = null;
let resizeTimer = 0;
function applyDecor() {
  const on = document.documentElement.dataset.decor !== 'off';
  if (on) {
    drawLights(lightsHost);
    if (!snow) snow = startSnow(snowCanvas);
  } else {
    lightsHost.replaceChildren();
    snow?.stop();
    snow = null;
  }
}
document.addEventListener('gp-theme', applyDecor);
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (document.documentElement.dataset.decor !== 'off') drawLights(lightsHost); }, 150);
});

initInstall();
applyDecor();
render();
document.documentElement.classList.add('ready');
