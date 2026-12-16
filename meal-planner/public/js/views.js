// The pages: the week plan, the shopping list, the recipe book and what to cook from the pantry.
import { store, today, thisWeek, shownWeek, showWeek, go, money } from './ctx.js';
import { mealsCost, recipeCost, itemCost } from './cost.js';
import { h, icon, button, linkButton, plural, toast, downloadFile } from './ui.js';
import { SLOTS } from './store.js';
import { addDays, weekDays, weekLabel, dayName, dayShort, dayNum, shortDate } from './dates.js';
import { buildList, groupByAisle, listAsText } from './grocery.js';
import { DEFAULT_AISLES } from './ingredients.js';
import { cookFromPantry, unusedSoon } from './cook.js';
import { pickMealDialog, mealDialog, recipeDialog, recipeView, itemDialog, fillDialog, importDialog, pricesDialog } from './forms.js';

const S = () => store.state.settings;
export const aisles = () => S().aisleOrder.map(id => DEFAULT_AISLES.find(a => a.id === id)).filter(Boolean);

// What's in Pantry & Freezer, once app.js has loaded pantry.js (null until then, or if it can't load).
let pantryMod = null;
export const setPantry = m => { pantryMod = m; };

/** The shopping list for the week starting `start`. */
export function weekList(start) {
  const marks = store.marks(start);
  const onHand = pantryMod ? pantryMod.onHandFor(S()) : null;
  const items = buildList({ recipes: store.state.recipes, meals: store.mealsInWeek(start), extras: marks.extras, settings: S(), marks, onHand });
  return { items, ...groupByAisle(items, aisles()) };
}

function weekNav(start, label) {
  const now = thisWeek();
  return h('div', { class: 'week-nav' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous week', title: 'Previous week', onclick: () => showWeek(addDays(start, -7)) }, icon('left')),
    h('div', { class: 'week-label' }, h('strong', null, label || weekLabel(start)),
      start === now ? h('span', { class: 'muted small' }, 'This week')
        : h('button', { type: 'button', class: 'linkish small', onclick: () => showWeek(now) }, 'Back to this week')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next week', title: 'Next week', onclick: () => showWeek(addDays(start, 7)) }, icon('right')));
}

// ---------- Week ----------

// Gift Planner's occasions, once app.js has loaded occasions.js (null until then, or if it can't load).
let occasionsMod = null;
export const setOccasions = m => { occasionsMod = m; };
function weekOccasions(start) {
  if (!occasionsMod || !S().showOccasions) return {};
  return occasionsMod.occasionsByDate(occasionsMod.readGifts(), start);
}

function occasionTags(list) {
  if (!list?.length) return null;
  return h('div', { class: 'day-occ' }, list.map(o => h('a', { class: `occ ${o.kind}`, href: o.href, title: o.title },
    h('span', { 'aria-hidden': 'true' }, o.emoji), h('span', { class: 'occ-name' }, o.label))));
}

/** Ingredients of these meals that have no usable price. */
function missingKeys(meals) {
  const keys = new Set();
  for (const m of meals) {
    const r = m.recipeId && store.recipe(m.recipeId);
    if (r) for (const x of recipeCost(r, store.state.prices, m.servings).missing) keys.add(x.key);
  }
  return [...keys];
}

function mealChip(meal, date) {
  const r = meal.recipeId ? store.recipe(meal.recipeId) : null;
  const scaled = r && meal.servings && meal.servings !== r.servings;
  return h('button', {
    type: 'button', class: `meal${r ? '' : ' note'}`, title: r ? `${r.name}: change, move or remove` : 'Change, move or remove',
    onclick: () => mealDialog(meal, date),
  },
  h('span', { class: 'meal-emoji', 'aria-hidden': 'true' }, r ? r.emoji : '📝'),
  h('span', { class: 'meal-name' }, r ? r.name : meal.note),
  scaled ? h('span', { class: 'meal-serv', title: `Planned for ${meal.servings} (the recipe makes ${r.servings})` }, `for ${meal.servings}`) : null);
}

function dayCard(date, slots, cost, occasions) {
  const meals = store.mealsOn(date);
  const isToday = date === today();
  return h('section', { class: `day card${isToday ? ' today' : ''}`, 'aria-label': `${dayName(date)} ${shortDate(date)}` },
    h('header', { class: 'day-head' },
      h('span', { class: 'day-name' }, h('span', { class: 'long' }, dayName(date)), h('span', { class: 'short' }, dayShort(date))),
      h('span', { class: 'day-num' }, dayNum(date)),
      isToday ? h('span', { class: 'today-tag' }, 'Today') : null,
      cost ? h('span', { class: 'day-cost num', title: 'Estimated cost of this day’s meals' }, money(cost, { round: cost >= 10 })) : null),
    occasionTags(occasions),
    slots.map(slot => {
      const list = meals.filter(m => m.slot === slot.id);
      return h('div', { class: 'slot' },
        h('span', { class: 'slot-name' }, slot.name),
        list.map(m => mealChip(m, date)),
        h('button', { type: 'button', class: 'add-meal', 'aria-label': `Add ${slot.name.toLowerCase()} on ${dayName(date)}`, onclick: () => pickMealDialog(date, slot.id) },
          icon('plus'), h('span', null, list.length ? 'Add' : `Add ${slot.name.toLowerCase()}`)));
    }),
    // Meals in a slot you've hidden still show, so nothing disappears
    meals.filter(m => !slots.some(s => s.id === m.slot)).map(m => h('div', { class: 'slot' }, h('span', { class: 'slot-name' }, SLOTS.find(s => s.id === m.slot)?.name), mealChip(m, date))));
}

export function week() {
  const start = shownWeek();
  const slots = SLOTS.filter(s => S().slots.includes(s.id));
  const meals = store.mealsInWeek(start);
  const list = weekList(start);
  const toBuy = list.groups.reduce((n, g) => n + g.items.filter(i => !i.checked).length, 0);
  const recipesUsed = new Set(meals.filter(m => m.recipeId).map(m => m.recipeId)).size;
  const lastWeekCount = store.mealsInWeek(addDays(start, -7)).length;
  const cost = mealsCost(meals, store.state.recipes, store.state.prices);
  const costText = cost.total > 0
    ? h('span', null, ' About ', h('strong', null, money(cost.total)), ` for the week, ${money(cost.total / cost.meals)} a meal`,
      cost.costed < cost.meals ? h('span', null, ' (', h('button', { type: 'button', class: 'linkish', onclick: () => pricesDialog({ only: missingKeys(meals), title: 'Prices this week needs' }) }, 'some ingredients have no price'), ')') : null, '.')
    : null;
  const occ = weekOccasions(start);
  const canFill = weekDays(start).some(d => d >= today() && slots.some(sl => sl.id === 'dinner') && !store.mealsOn(d).some(m => m.slot === 'dinner'));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Meal plan'), h('p', { class: 'muted' }, meals.length
        ? [`${plural(meals.length, 'meal')} planned from ${plural(recipesUsed, 'recipe')}.`, costText]
        : 'Tap + on any day to add a recipe or a note like “Leftovers”.')),
      weekNav(start)),
    h('div', { class: 'week-bar' },
      h('a', { class: 'btn primary', href: '#/list' }, icon('cart'), h('span', null, toBuy ? `Shopping list · ${plural(toBuy, 'item')}` : 'Shopping list')),
      button(canFill ? 'Fill empty dinners' : 'Fill empty meals', { kind: 'small soft', ico: 'sparkle', title: 'Pick recipes for days with nothing planned', onclick: () => fillDialog(start) }),
      h('span', { class: 'spacer' }),
      lastWeekCount ? button('Copy last week', { kind: 'small ghost', ico: 'copy', title: 'Add last week’s meals to this week', onclick: () => {
        const n = store.copyWeek(addDays(start, -7), start);
        toast(`Copied ${plural(n, 'meal')} from last week`);
      } }) : null,
      meals.length ? button('Clear week', { kind: 'small ghost', ico: 'trash', onclick: () => {
        const undo = store.clearWeek(start);
        toast('Week cleared', { action: 'Undo', onAction: () => store.undoClearWeek(undo) });
      } }) : null),
    h('div', { class: `days slots-${slots.length}` }, weekDays(start).map(d => dayCard(d, slots, cost.byDate[d], occ[d]))));
}

// ---------- Shopping list ----------

function itemRow(it, start) {
  const uses = it.uses.filter(u => u.recipeId).map(u => u.label);
  const usesText = [...new Set(uses)].join(', ') || (it.extraIds.length ? 'Added by you' : '');
  const id = `it-${it.key.replace(/[^a-z0-9]+/gi, '-')}`;
  return h('li', { class: `item${it.checked ? ' done' : ''}` },
    h('input', { type: 'checkbox', id, checked: it.checked, onchange: () => store.toggleChecked(start, it.key) }),
    h('label', { for: id, class: 'item-main' },
      h('span', { class: 'item-name' }, it.name, it.amount ? h('span', { class: 'item-amt' }, it.amount) : null,
        it.needed ? h('span', { class: 'item-need', title: 'What the recipes use, rounded up to what you can buy' }, `uses ${it.needed}`) : null),
      usesText ? h('span', { class: 'item-uses' }, usesText) : null,
      it.inPantry && (it.pantryShort || it.pantryCheck || it.need) ? h('span', { class: 'item-uses' }, it.pantryShort ? `Plus what you have: ${it.inPantry}` : it.pantryCheck ? `You have ${it.inPantry}: check it’s enough` : `You have ${it.inPantry}, but it’s on the list`) : null),
    it.cost != null ? h('span', { class: 'item-cost num muted' }, money(it.cost)) : null,
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `More for ${it.name}`, title: 'Change aisle, already have it, remove', onclick: () => itemDialog(it, start) }, icon('more')));
}

export function shoppingList() {
  const start = shownWeek();
  const meals = store.mealsInWeek(start);
  const { items, groups, pantry } = weekList(start);
  const listed = groups.flatMap(g => g.items);
  for (const it of listed) it.cost = itemCost(it, store.state.prices);
  const priced = listed.filter(i => i.cost != null);
  const listTotal = priced.reduce((t, i) => t + i.cost, 0);
  const leftTotal = priced.filter(i => !i.checked).reduce((t, i) => t + i.cost, 0);
  const done = listed.filter(i => i.checked).length;
  const title = `Shopping list · ${weekLabel(start)}`;

  const addBox = h('input', { type: 'text', name: 'extra', placeholder: 'Add something else: paper towels, 2 lb apples…', autocomplete: 'off', maxlength: 120, 'aria-label': 'Add an item', 'data-key': 'extra' });
  const addForm = h('form', { class: 'add-item', onsubmit: e => {
    e.preventDefault();
    const v = addBox.value.trim();
    if (!v) return;
    store.addExtra(start, v);
    addBox.value = '';
  } }, addBox, button('Add', { kind: 'soft', ico: 'plus', type: 'submit' }));

  const copy = async () => {
    const t = listAsText({ groups }, title);
    try { await navigator.clipboard.writeText(t); toast('List copied. Paste it into a message or notes.'); }
    catch { downloadFile('shopping-list.txt', t, 'text/plain'); toast('Saved the list as a text file'); }
  };
  const share = navigator.share ? async () => {
    try { await navigator.share({ title, text: listAsText({ groups }, title) }); } catch { /* cancelled */ }
  } : null;

  const head = h('div', { class: 'page-head' },
    h('div', null, h('h1', null, 'Shopping list'), h('p', { class: 'muted' }, meals.length
      ? `For ${plural(meals.length, 'meal')}, with the same ingredients added together and sorted by aisle.`
      : 'Plan some meals and their ingredients show up here, added together and sorted by aisle.')),
    weekNav(start));

  if (!items.length) {
    return h('div', { class: 'stack' }, head, addForm,
      h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '🛒'),
        h('h2', null, meals.length ? 'These meals have no ingredients yet' : 'Nothing to buy yet'),
        h('p', null, meals.length ? 'Open a recipe and add its ingredients, one per line.' : 'Add recipes to your week and the list builds itself.'),
        linkButton(meals.length ? 'Recipes' : 'Plan the week', meals.length ? '#/recipes' : '#/', { kind: 'primary', ico: meals.length ? 'book' : 'calendar' })));
  }

  return h('div', { class: 'stack' }, head,
    h('div', { class: 'list-bar card' },
      h('div', { class: 'progress-wrap' },
        h('div', { class: 'progress-text' }, h('strong', { class: 'num' }, `${done} of ${listed.length}`), h('span', { class: 'muted' }, ' in the basket'),
          listTotal > 0 ? h('span', { class: 'list-total' }, ' · about ', h('strong', { class: 'num' }, money(listTotal)),
            done && leftTotal < listTotal ? h('span', { class: 'muted' }, ` (${money(leftTotal)} left)`) : null,
            priced.length < listed.length ? h('span', { class: 'muted small' }, `, ${listed.length - priced.length} without a price`) : null) : null),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': listed.length, 'aria-valuenow': done, 'aria-label': 'Items in the basket' },
          h('span', { style: { width: `${listed.length ? (done / listed.length) * 100 : 0}%` } }))),
      h('div', { class: 'row-actions' },
        button('Copy', { kind: 'small', ico: 'copy', onclick: copy, title: 'Copy the list as text' }),
        share ? button('Share', { kind: 'small', ico: 'share', onclick: share }) : null,
        button('Print', { kind: 'small', ico: 'print', onclick: () => print() }),
        button('Prices', { kind: 'small', ico: 'tag', onclick: () => pricesDialog({ only: listed.map(i => i.key), title: 'Prices for this list' }) }),
        done ? button('Untick all', { kind: 'small ghost', ico: 'undo', onclick: () => {
          const old = store.clearChecked(start);
          toast('Unticked everything', { action: 'Undo', onAction: () => store.restoreChecked(start, old) });
        } }) : null)),
    addForm,
    h('h2', { class: 'print-only' }, title),
    h('div', { class: 'aisles' }, groups.map(g => h('section', { class: 'aisle card' },
      h('h2', { class: 'aisle-head' }, h('span', { class: 'aisle-emoji', 'aria-hidden': 'true' }, g.aisle.emoji), g.aisle.name,
        h('span', { class: 'count num' }, `${g.items.filter(i => !i.checked).length || '✓'}`)),
      h('ul', { class: 'items' }, g.items.map(it => itemRow(it, start)))))),
    pantry.length ? h('details', { class: 'pantry card no-print' },
      h('summary', null, icon('pantry'), `Probably in your cupboard (${pantry.length})`),
      h('p', { class: 'muted small' }, pantry.some(it => it.fromPantry)
        ? ['Staples, things you said you have, and what ', h('a', { href: pantryMod?.PANTRY_URL || '../../pantry/public/' }, 'Pantry & Freezer'), ' says is on hand. Tap one to put it back on the list.']
        : 'Staples and things you said you have. Tap one to put it back on the list.'),
      h('ul', { class: 'pantry-list' }, pantry.map(it => h('li', null,
        h('button', { type: 'button', class: 'pantry-item', title: it.fromPantry && !store.marks(start).have[it.key] ? `You have ${it.inPantry}` : null, onclick: () => {
          if (store.marks(start).have[it.key]) store.setHave(start, it.key, false);
          else if (it.fromPantry) store.setNeed(start, it.key, true);
          else store.toggleStaple(it.key, false);
          toast(`${it.name} is back on the list`);
        } }, icon('plus'), h('span', null, it.name),
        it.fromPantry && !store.marks(start).have[it.key] ? h('span', { class: 'muted' }, `have ${it.inPantry}`) : it.amount ? h('span', { class: 'muted' }, it.amount) : null))))) : null);
}

// ---------- Recipes ----------

let query = '';
let tagFilter = '';

function recipeCard(r) {
  const n = r.ingredients ? r.ingredients.split('\n').filter(l => l.trim() && !/:$/.test(l.trim())).length : 0;
  return h('li', { class: 'recipe card' },
    h('button', { type: 'button', class: 'recipe-open', onclick: () => recipeView(r.id), 'aria-label': `Open ${r.name}` }),
    h('div', { class: 'recipe-top' },
      h('span', { class: 'recipe-emoji', 'aria-hidden': 'true' }, r.emoji),
      h('button', { type: 'button', class: `fav${r.favorite ? ' on' : ''}`, 'aria-pressed': String(r.favorite), 'aria-label': r.favorite ? 'Remove from favourites' : 'Add to favourites', title: 'Favourite', onclick: () => store.toggleFavorite(r.id) }, icon('star'))),
    h('h3', { class: 'recipe-name' }, r.name),
    h('p', { class: 'recipe-meta muted small' }, [r.minutes ? `${r.minutes} min` : null, `serves ${r.servings}`, plural(n, 'ingredient')].filter(Boolean).join(' · ')),
    (c => (c.priced ? h('p', { class: 'recipe-cost small', title: c.missing.length ? `Not counted: ${c.missing.map(m => m.name).join(', ')}` : 'Estimated from your prices' },
      icon('tag'), `${money(c.perServing)} a serving${c.missing.length ? '+' : ''}`) : null))(recipeCost(r, store.state.prices)),
    r.tags.length ? h('div', { class: 'tags' }, r.tags.map(t => h('span', { class: 'tag' }, t))) : null,
    h('div', { class: 'recipe-acts' },
      button('Add to plan', { kind: 'small soft', ico: 'calendarPlus', onclick: () => mealDialog(null, null, { recipeId: r.id }) })));
}

export function recipes() {
  const all = store.state.recipes;
  const tags = [...new Set(all.flatMap(r => r.tags))].sort((a, b) => a.localeCompare(b));
  if (tagFilter && tagFilter !== '★' && !tags.includes(tagFilter)) tagFilter = '';
  const q = query.trim().toLowerCase();
  const shown = all.filter(r => (!tagFilter || (tagFilter === '★' ? r.favorite : r.tags.includes(tagFilter)))
    && (!q || r.name.toLowerCase().includes(q) || r.ingredients.toLowerCase().includes(q) || r.tags.some(t => t.toLowerCase().includes(q))))
    .sort((a, b) => (b.favorite - a.favorite) || a.name.localeCompare(b.name));

  const search = h('label', { class: 'search' }, icon('search'),
    h('input', { type: 'search', placeholder: 'Search recipes or ingredients', value: query, 'aria-label': 'Search recipes', 'data-key': 'q', oninput: e => { query = e.target.value; document.dispatchEvent(new Event('mp-render')); } }));
  const chip = (val, label) => h('button', { type: 'button', class: `chip${tagFilter === val ? ' on' : ''}`, 'aria-pressed': String(tagFilter === val), onclick: () => { tagFilter = tagFilter === val ? '' : val; document.dispatchEvent(new Event('mp-render')); } }, label);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Recipes'), h('p', { class: 'muted' }, `${plural(all.length, 'recipe')}. Ingredients go in one per line, and the shopping list reads the amounts.`)),
      h('div', { class: 'row-actions' }, search,
        button('From a link', { ico: 'link', onclick: () => importDialog() }),
        button('Add recipe', { kind: 'primary', ico: 'plus', onclick: () => recipeDialog() }))),
    tags.length || all.some(r => r.favorite) ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by tag' },
      all.some(r => r.favorite) ? chip('★', '★ Favourites') : null, tags.map(t => chip(t, t))) : null,
    shown.length ? h('ul', { class: 'recipes' }, shown.map(recipeCard))
      : h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '📖'),
        h('h2', null, all.length ? 'No recipes match' : 'No recipes yet'),
        all.length ? button('Show all recipes', { onclick: () => { query = ''; tagFilter = ''; document.dispatchEvent(new Event('mp-render')); } })
          : button('Add your first recipe', { kind: 'primary', ico: 'plus', onclick: () => recipeDialog() })));
}

// ---------- Cook from what I have ----------

let readyOnly = false;

function cookCard(s) {
  const r = s.recipe;
  const total = s.have.length + s.need.length;
  return h('li', { class: 'recipe card cook' },
    h('button', { type: 'button', class: 'recipe-open', onclick: () => recipeView(r.id), 'aria-label': `Open ${r.name}` }),
    h('div', { class: 'recipe-top' },
      h('span', { class: 'recipe-emoji', 'aria-hidden': 'true' }, r.emoji),
      r.favorite ? h('span', { class: 'fav on', title: 'Favourite', 'aria-label': 'Favourite' }, icon('star')) : null),
    h('h3', { class: 'recipe-name' }, r.name),
    h('p', { class: 'recipe-meta muted small' }, [r.minutes ? `${r.minutes} min` : null,
      s.need.length ? `you have ${s.have.length} of ${total}` : 'you have everything'].filter(Boolean).join(' · ')),
    h('div', { class: 'tags' }, s.have.map(x => h('span', {
      class: `tag${x.stock.soon ? ' soon' : ''}`,
      title: x.stock.soon ? `${x.stock.when}: ${x.stock.text}` : `You have ${x.stock.text}`,
    }, x.stock.soon ? '⏰ ' : '', x.name))),
    s.need.length ? h('p', { class: 'cook-need small muted' }, `To buy: ${s.need.map(x => x.name).join(', ')}`) : null,
    h('div', { class: 'recipe-acts' },
      button('Add to plan', { kind: 'small soft', ico: 'calendarPlus', onclick: () => mealDialog(null, null, { recipeId: r.id }) })));
}

export function cook() {
  const pantryLink = pantryMod?.PANTRY_URL || '../../pantry/public/';
  const head = sub => h('div', { class: 'page-head' },
    h('div', null, h('h1', null, 'Cook from what I have'), h('p', { class: 'muted' }, sub)));
  const stock = pantryMod ? pantryMod.stockFrom(pantryMod.readPantry()) : new Map();
  if (!stock.size) {
    return h('div', { class: 'stack' }, head('Recipes that use the food you already have, with what needs eating soon first.'),
      h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '🥫'),
        h('h2', null, 'Nothing in Pantry & Freezer yet'),
        h('p', null, 'Add what’s in your cupboards, fridge and freezer in Pantry & Freezer (in this same browser), and recipes that use it show up here.'),
        h('a', { class: 'btn primary', href: pantryLink }, 'Open Pantry & Freezer')));
  }
  const all = cookFromPantry(store.state.recipes, stock, { staples: S().staples });
  const ready = all.filter(s => !s.need.length).length;
  if (readyOnly && !ready) readyOnly = false;
  const shown = readyOnly ? all.filter(s => !s.need.length) : all;
  const left = unusedSoon(stock, all);
  const soonCount = [...stock.values()].filter(x => x.soon).length;
  const rerender = () => document.dispatchEvent(new Event('mp-render'));

  return h('div', { class: 'stack' },
    head(all.length
      ? [`${plural(all.length, 'recipe')} use${all.length === 1 ? 's' : ''} food you have`, ready ? `, and you can make ${ready} without shopping` : '', '. ',
        soonCount ? 'Food to use soon is marked ⏰ and comes first.' : 'Nothing needs using up soon.']
      : 'None of your recipes use what’s in Pantry & Freezer yet.'),
    ready && ready < all.length ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter' },
      h('button', { type: 'button', class: `chip${readyOnly ? ' on' : ''}`, 'aria-pressed': String(readyOnly), onclick: () => { readyOnly = !readyOnly; rerender(); } }, `Nothing to buy (${ready})`)) : null,
    shown.length ? h('ul', { class: 'recipes' }, shown.map(cookCard))
      : h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '📖'),
        h('h2', null, 'No matches yet'),
        h('p', null, 'Add recipes whose ingredients use what you have, one per line, and they show up here.'),
        button('Add recipe', { kind: 'primary', ico: 'plus', onclick: () => recipeDialog() })),
    left.length ? h('div', { class: 'card cook-left' },
      h('h2', null, 'To use soon, with no recipe yet'),
      h('div', { class: 'tags' }, left.map(x => h('span', { class: 'tag soon', title: x.text }, `${x.name} · ${x.when}`))),
      h('p', { class: 'muted small' }, ['From ', h('a', { href: pantryLink }, 'Pantry & Freezer'), '.'])) : null);
}

export { go };
