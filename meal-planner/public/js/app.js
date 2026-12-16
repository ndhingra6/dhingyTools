// Meal Planner: routing, the page shell and redraws.
import { store, today, go } from './ctx.js';
import * as V from './views.js';
import { settingsDialog, recipeDialog, importDialog, guessEmoji } from './forms.js';
import { fromBookmark } from './importer.js';
import { h, toast, downloadFile } from './ui.js';

const view = document.getElementById('view');
const TITLES = { week: 'Meal plan', list: 'Shopping list', recipes: 'Recipes', cook: 'Cook from what I have' };

function route() {
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'week';
  return TITLES[name] ? name : 'week';
}

function build(name) {
  switch (name) {
    case 'list': return V.shoppingList();
    case 'recipes': return V.recipes();
    case 'cook': return V.cook();
    default: return V.week();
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
    node = h('div', { class: 'card empty' }, h('h2', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Your recipes are safe; try the meal plan.'),
      h('a', { class: 'btn', href: '#/' }, 'Meal plan'));
  }
  view.replaceChildren(node);
  document.body.dataset.page = name;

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
  document.title = `${TITLES[name]} · Meal Planner`;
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

// Birthdays and occasions from Gift Planner (same browser) on the week plan.
import('./occasions.js').then(m => {
  V.setOccasions(m);
  render();
  addEventListener('storage', e => { if (e.key === m.GIFT_KEY || e.key === null) render(); });
}).catch(err => console.warn('Gift Planner occasions are not available here.', err));
// What's on hand in Pantry & Freezer (same browser), left off the shopping list.
import('./pantry.js').then(m => {
  V.setPantry(m);
  render();
  addEventListener('storage', e => { if (e.key === m.PANTRY_KEY || e.key === null) render(); });
}).catch(err => console.warn('Pantry & Freezer is not available here.', err));
document.addEventListener('mp-render', render);
store.subscribe(() => render());

document.getElementById('settings-btn').addEventListener('click', () => settingsDialog());
document.getElementById('new-btn').addEventListener('click', async () => {
  const r = await recipeDialog();
  if (r && route() !== 'recipes') go('/recipes');
});
document.getElementById('backup-btn').addEventListener('click', () => {
  downloadFile(`meal-planner-${today()}.json`, store.exportJSON());
  toast('Backup downloaded');
});

// A recipe sent by the "+ Meal Planner" bookmark arrives as #/import?d=…
function takeImport() {
  const m = location.hash.match(/^#\/import\?d=(.*)$/s);
  if (!m) return;
  history.replaceState(null, '', '#/recipes');
  render();
  const draft = fromBookmark(m[1]);
  if (draft) recipeDialog({ ...draft, emoji: guessEmoji(draft.name) });
  else { toast('Couldn’t find a recipe on that page. Try copying the page and pasting it.'); importDialog(); }
}
addEventListener('hashchange', takeImport);

render();
takeImport();
document.documentElement.classList.add('ready');
