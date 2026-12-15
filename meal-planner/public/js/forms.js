// Dialogs: picking a meal, changing a planned meal, recipes, a shopping-list
// item and settings.
import { store, today, shownWeek, rerender } from './ctx.js';
import { h, icon, button, linkButton, plural, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { SLOTS, EMOJIS } from './store.js';
import { weekDays, weekStartOf, dayName, shortDate, addDays } from './dates.js';
import { parseLines, formatAmount, guessAisle, DEFAULT_AISLES } from './ingredients.js';
import { scaleOf } from './grocery.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { money } from './ctx.js';
import { currencySymbol, CURRENCIES } from './money.js';
import { recipeCost, costOf, PRICE_UNITS, priceUnitLabel } from './cost.js';
import { suggestFill, fillOrder, nextChoice } from './fill.js';
import { readRecipe, bookmarklet } from './importer.js';
import { parseLine, capitalize } from './ingredients.js';

const S = () => store.state.settings;
const slotName = id => SLOTS.find(s => s.id === id)?.name || 'Meal';
const aisleName = id => DEFAULT_AISLES.find(a => a.id === id)?.name || 'Other';

/** A − 4 + box for servings. */
function stepper(value, onChange, { label = 'Servings', min = 1, max = 100 } = {}) {
  let v = value;
  const out = h('output', { class: 'num', 'aria-live': 'polite' }, String(v));
  const set = n => { v = Math.max(min, Math.min(max, n)); out.textContent = String(v); onChange(v); };
  return h('div', { class: 'stepper', role: 'group', 'aria-label': label },
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Fewer ${label.toLowerCase()}`, onclick: () => set(v - 1) }, icon('minus')),
    out,
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `More ${label.toLowerCase()}`, onclick: () => set(v + 1) }, icon('plus')));
}

// ---------- Picking a meal for a day ----------

const NOTES = ['Leftovers', 'Eat out', 'Takeaway', 'Free night'];

/** Recipes used most recently first, then favourites, then A to Z. */
function recipesByUse() {
  const last = new Map();
  for (const [date, meals] of Object.entries(store.state.plan)) for (const m of meals) if (m.recipeId && !(last.get(m.recipeId) > date)) last.set(m.recipeId, date);
  return [...store.state.recipes].sort((a, b) => (b.favorite - a.favorite) || ((last.get(b.id) || '') > (last.get(a.id) || '') ? 1 : (last.get(b.id) || '') < (last.get(a.id) || '') ? -1 : 0) || a.name.localeCompare(b.name));
}

export function pickMealDialog(date, slot) {
  return openDialog(close => {
    let q = '';
    let servings = S().people;
    let chosenSlot = slot;
    const listEl = h('ul', { class: 'pick-list' });
    const drawList = () => {
      const s = q.trim().toLowerCase();
      const found = recipesByUse().filter(r => !s || r.name.toLowerCase().includes(s) || r.tags.some(t => t.toLowerCase().includes(s)) || r.ingredients.toLowerCase().includes(s));
      listEl.replaceChildren(...found.map(r => h('li', null, h('button', { type: 'button', class: 'pick', onclick: () => {
        store.addMeal(date, { slot: chosenSlot, recipeId: r.id, servings });
        toast(`${r.name} added to ${dayName(date)}`);
        close(true);
      } },
      h('span', { class: 'pick-emoji', 'aria-hidden': 'true' }, r.emoji),
      h('span', { class: 'pick-main' }, h('span', { class: 'strong' }, r.name, r.favorite ? h('span', { class: 'fav-dot', title: 'Favourite' }, ' ★') : null),
        h('span', { class: 'muted small' }, [r.minutes ? `${r.minutes} min` : null, `makes ${r.servings}`, ...r.tags.slice(0, 2)].filter(Boolean).join(' · '))),
      icon('plus', 'pick-plus')))));
      if (!found.length) listEl.append(h('li', { class: 'muted small pad' }, store.state.recipes.length ? 'No recipes match. Type a note below instead, or add a new recipe.' : 'No recipes yet.'));
    };
    drawList();
    const noteBox = h('input', { type: 'text', placeholder: 'Or write a note, e.g. Pizza night', maxlength: 80, autocomplete: 'off', 'aria-label': 'A note instead of a recipe' });
    const addNote = text => {
      const t = (text ?? noteBox.value).trim();
      if (!t) { noteBox.focus(); return; }
      store.addMeal(date, { slot: chosenSlot, note: t });
      close(true);
    };
    return h('div', { class: 'dlg-body' },
      dialogHead(`${dayName(date)}, ${shortDate(date)}`, close, h('span', { class: 'dlg-ico' }, icon('pot'))),
      h('div', { class: 'pick-opts' },
        segmented(SLOTS.map(s => [s.id, s.name]), chosenSlot, v => { chosenSlot = v; }, { label: 'Meal', small: true }),
        h('span', { class: 'spacer' }),
        h('span', { class: 'muted small' }, 'Servings'), stepper(servings, v => { servings = v; })),
      h('label', { class: 'search wide' }, icon('search'),
        h('input', { type: 'search', placeholder: 'Find a recipe', autofocus: true, 'aria-label': 'Find a recipe', oninput: e => { q = e.target.value; drawList(); },
          onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); listEl.querySelector('.pick')?.click(); } } })),
      listEl,
      h('form', { class: 'note-row', onsubmit: e => { e.preventDefault(); addNote(); } },
        h('div', { class: 'chips' }, NOTES.map(n => h('button', { type: 'button', class: 'chip', onclick: () => addNote(n) }, n))),
        h('div', { class: 'add-item' }, noteBox, button('Add note', { kind: 'soft', type: 'submit' }))),
      h('div', { class: 'dlg-actions' },
        button('New recipe', { kind: 'ghost', ico: 'plus', onclick: async () => {
          close();
          const r = await recipeDialog();
          if (r) { store.addMeal(date, { slot: chosenSlot, recipeId: r.id, servings }); toast(`${r.name} added to ${dayName(date)}`); }
        } }),
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() })));
  }, { label: 'Add a meal', wide: false });
}

// ---------- A planned meal (or adding a recipe to a chosen day) ----------

/**
 * Edits `meal` on `date`, or with meal = null adds `opts.recipeId` to a day
 * you choose (from the recipe book).
 */
export function mealDialog(meal, date, { recipeId } = {}) {
  const adding = !meal;
  const r = store.recipe(adding ? recipeId : meal.recipeId);
  return openDialog(close => {
    let servings = meal?.servings || (adding ? S().people : r?.servings) || S().people;
    // Days to choose from: the week on screen and the next one
    const base = adding ? weekStartOf(today() > shownWeek() ? today() : shownWeek(), S().weekStart) : weekStartOf(date, S().weekStart);
    const days = [...weekDays(base), ...weekDays(addDays(base, 7))].filter(d => adding ? d >= today() : true);
    if (!adding && !days.includes(date)) days.unshift(date);
    const dayPick = h('select', { name: 'date' }, days.map(d => h('option', { value: d, selected: d === (date || today()) }, `${dayName(d)}, ${shortDate(d)}`)));
    const slotPick = h('select', { name: 'slot' }, SLOTS.map(s => h('option', { value: s.id, selected: s.id === (meal?.slot || 'dinner') }, s.name)));
    const noteBox = !r ? h('input', { type: 'text', name: 'note', value: meal?.note || '', maxlength: 80, required: true }) : null;
    const scaleHint = h('span', { class: 'field-hint' });
    const drawHint = () => {
      if (!r) return;
      const c = recipeCost(r, store.state.prices, servings);
      scaleHint.textContent = (servings === r.servings ? `The recipe makes ${r.servings}.` : `The recipe makes ${r.servings}, so the shopping list uses ×${+(scaleOf({ servings }, r)).toFixed(2)} of each ingredient.`)
        + (c.priced ? ` About ${money(c.total)}${c.missing.length ? ' (some ingredients have no price)' : ''}.` : '');
    };
    drawHint();

    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const patch = { date: dayPick.value, slot: slotPick.value, ...(r ? { servings } : { note: noteBox.value }) };
      if (adding) {
        store.addMeal(patch.date, { ...patch, recipeId: r.id });
        toast(`${r.name} added to ${dayName(patch.date)} ${slotName(patch.slot).toLowerCase()}`);
      } else store.updateMeal(meal.id, patch);
      close(true);
    } },
    dialogHead(adding ? `Add ${r?.name || 'meal'} to the plan` : (r ? r.name : 'Meal'), close, h('span', { class: 'dlg-ico emoji', 'aria-hidden': 'true' }, r ? r.emoji : '📝')),
    noteBox ? field('Note', noteBox) : null,
    h('div', { class: 'grid2' }, field('Day', dayPick), field('Meal', slotPick)),
    r ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Servings'), stepper(servings, v => { servings = v; drawHint(); }), scaleHint) : null,
    h('div', { class: 'dlg-actions' },
      !adding ? button('Remove', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
        const undo = store.removeMeal(meal.id);
        close(true);
        toast(`${r ? r.name : meal.note} removed`, { action: 'Undo', onAction: () => store.undoRemoveMeal(undo) });
      } }) : null,
      !adding && r ? button('Recipe', { kind: 'ghost', ico: 'book', onclick: () => { close(); recipeView(r.id, { servings }); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(adding ? 'Add to plan' : 'Save', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: adding ? 'Add to the plan' : 'Meal' });
}

// ---------- Recipes ----------

/** How the ingredient lines will be read, shown while typing. */
function readPreview(text) {
  const lines = parseLines(text);
  if (!lines.length) return h('p', { class: 'muted small' }, 'Type or paste ingredients, one per line, like “2 cups rice” or “1 onion, chopped”.');
  return h('table', { class: 'read' },
    h('thead', null, h('tr', null, h('th', null, 'Amount'), h('th', null, 'Item'), h('th', null, 'Aisle'))),
    h('tbody', null, lines.map(p => h('tr', null,
      h('td', { class: 'num' }, formatAmount(p.qty, p.unit) || h('span', { class: 'muted' }, '–')),
      h('td', null, p.name, p.note ? h('span', { class: 'muted' }, ` (${p.note})`) : null),
      h('td', { class: 'muted' }, aisleName(S().aisleFor[p.key] || guessAisle(p.name, p.unit)))))));
}

/** Adds a recipe, or edits `existing` (one with an id). A draft without an id (from a link) starts filled in. */
export function recipeDialog(existing) {
  const editing = !!existing?.id;
  return openDialog(close => {
    const r = { emoji: '🍲', tags: [], ...(existing || {}) };
    r.servings ||= S().people;
    r.tags ||= [];
    let emoji = r.emoji;
    const emojiRow = h('div', { class: 'emojis', role: 'radiogroup', 'aria-label': 'Picture' });
    const drawEmoji = () => emojiRow.replaceChildren(...[...new Set([emoji, ...EMOJIS])].map(e => h('button', {
      type: 'button', role: 'radio', class: 'emoji-btn', 'aria-checked': String(e === emoji), 'aria-label': e, onclick: () => { emoji = e; drawEmoji(); },
    }, e)));
    drawEmoji();
    let servings = r.servings;
    const ing = h('textarea', { name: 'ingredients', rows: 9, placeholder: '2 cups rice\n1 onion, chopped\n3 cloves garlic\n1 can coconut milk\nSalt to taste', spellcheck: 'false' }, );
    ing.value = r.ingredients || '';
    const preview = h('div', { class: 'read-wrap' });
    const drawPreview = () => preview.replaceChildren(readPreview(ing.value));
    ing.addEventListener('input', drawPreview);
    drawPreview();
    const steps = h('textarea', { name: 'steps', rows: 5, placeholder: 'Optional. One step per line.' });
    steps.value = r.steps || '';

    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const fd = new FormData(form);
      const saved = store.saveRecipe({ id: editing ? existing.id : undefined, name: fd.get('name'), emoji, servings, minutes: fd.get('minutes'), tags: fd.get('tags'), url: fd.get('url'), ingredients: ing.value, steps: steps.value });
      toast(editing ? 'Recipe saved' : `${saved.name} added`);
      close(saved);
    } },
    dialogHead(editing ? 'Edit recipe' : existing ? 'Check the recipe' : 'Add a recipe', close, h('span', { class: 'dlg-ico' }, icon('book'))),
    !existing ? h('p', { class: 'preview' }, 'Found it online? ', h('button', { type: 'button', class: 'linkish', onclick: () => { close(); importDialog(); } }, 'Get it from a link'), ' and the ingredients fill in.') : null,
    existing && !editing ? h('p', { class: 'preview' }, 'Read from ', existing.url ? h('strong', null, hostOf(existing.url)) : 'the page', '. Check the ingredients, then add it.') : null,
    field('Name', h('input', { type: 'text', name: 'name', required: true, maxlength: 80, value: r.name || '', placeholder: 'e.g. Lemon chicken', autocomplete: 'off', autofocus: true })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Picture'), emojiRow),
    h('div', { class: 'grid3' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Makes'), stepper(servings, v => { servings = v; }), h('span', { class: 'field-hint' }, 'servings')),
      field('Time', h('span', { class: 'unit-in' }, h('input', { type: 'number', name: 'minutes', min: 1, max: 2000, inputmode: 'numeric', value: r.minutes || '' }), h('span', { class: 'unit' }, 'min'))),
      field('Tags', h('input', { type: 'text', name: 'tags', value: r.tags.join(', '), placeholder: 'Quick, Vegetarian', maxlength: 200 }), 'Comma between tags.')),
    field('Ingredients', ing, 'One per line. Lines ending in “:” (like “For the sauce:”) are headings and are skipped.'),
    h('details', { class: 'more read-details', open: !!(r.ingredients) }, h('summary', null, 'How the shopping list reads these'), preview),
    field('Steps', steps),
    field('Link to the original', h('input', { type: 'url', name: 'url', value: r.url || '', placeholder: 'https://', maxlength: 500 })),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(editing ? 'Save' : 'Add recipe', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: editing ? 'Edit recipe' : 'Add a recipe', wide: true });
}

/** "About $8.40 for 4 ($2.10 a serving)" plus what isn't counted, for a recipe at `servings`. */
export function costLine(r, servings, beforePrices) {
  const c = recipeCost(r, store.state.prices, servings);
  const out = [];
  if (c.priced) out.push(h('p', { class: 'cost-main' }, icon('tag'), h('span', null, 'About ', h('strong', null, money(c.total)), ` for ${servings}`,
    h('span', { class: 'muted' }, ` (${money(c.perServing)} a serving)`))));
  if (c.missing.length) {
    out.push(h('p', { class: 'muted small' }, c.priced ? 'Not counted: ' : 'No prices yet for: ', [...new Set(c.missing.map(m => m.name))].join(', '), '. ',
      h('button', { type: 'button', class: 'linkish', onclick: () => { beforePrices?.(); pricesDialog({ only: c.missing.map(m => m.key), title: `Prices for ${r.name}` }); } }, 'Add prices')));
  }
  return out;
}

/** A recipe to read, with its ingredients scaled to `servings`. */
export function recipeView(id, { servings } = {}) {
  const r = store.recipe(id);
  if (!r) return null;
  return openDialog(close => {
    let want = servings || r.servings;
    const ingList = h('ul', { class: 'ing-list' });
    const costBox = h('div', { class: 'cost-box' });
    const draw = () => {
      const k = want / r.servings;
      costBox.replaceChildren(...costLine(r, want, () => { close(); }));
      ingList.replaceChildren(...parseLines(r.ingredients).map(p => h('li', null,
        p.qty != null ? h('strong', { class: 'num' }, formatAmount(p.qty * k, p.unit), ' ') : null, p.name, p.note ? h('span', { class: 'muted' }, `, ${p.note}`) : null)));
      if (!ingList.children.length) ingList.append(h('li', { class: 'muted' }, 'No ingredients yet.'));
    };
    draw();
    return h('div', { class: 'dlg-body' },
      dialogHead(r.name, close, h('span', { class: 'dlg-ico emoji', 'aria-hidden': 'true' }, r.emoji)),
      h('p', { class: 'muted' }, [r.minutes ? `${r.minutes} minutes` : null, `makes ${r.servings}`, ...r.tags].filter(Boolean).join(' · ')),
      h('div', { class: 'view-cols' },
        h('section', null,
          h('div', { class: 'sub-head' }, h('h3', null, 'Ingredients'), stepper(want, v => { want = v; draw(); })),
          ingList, costBox),
        r.steps ? h('section', null, h('h3', null, 'Steps'), h('ol', { class: 'steps' }, r.steps.split('\n').filter(s => s.trim()).map(s => h('li', null, s)))) : null),
      r.url ? h('p', null, linkButton('Original recipe', r.url, { kind: 'small ghost', ico: 'link', external: true })) : null,
      h('div', { class: 'dlg-actions' },
        button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          const used = Object.values(store.state.plan).flat().filter(m => m.recipeId === r.id).length;
          if (used && !(await confirmDialog(`${r.name} is on your plan ${plural(used, 'time')}. Deleting it takes it off the plan too.`, { title: 'Delete this recipe?' }))) return;
          const undo = store.removeRecipe(r.id);
          close();
          toast(`${r.name} deleted`, { action: 'Undo', onAction: () => store.undoRemoveRecipe(undo) });
        } }),
        button('Copy', { kind: 'ghost', ico: 'copy', title: 'Make a copy to change', onclick: () => {
          const c = store.saveRecipe({ ...r, id: undefined, name: `${r.name} (copy)`, favorite: false, createdAt: undefined });
          close(); recipeDialog(c);
        } }),
        h('span', { class: 'spacer' }),
        button('Edit', { ico: 'edit', onclick: () => { close(); recipeDialog(r); } }),
        button('Add to plan', { kind: 'primary', ico: 'calendarPlus', onclick: () => { close(); mealDialog(null, null, { recipeId: r.id }); } })));
  }, { label: r.name, wide: true });
}

// ---------- A shopping-list item ----------

export function itemDialog(it, week) {
  return openDialog(close => {
    const aisle = h('select', { onchange: e => { store.setAisle(it.key, e.target.value); toast(`${it.name} moved to ${aisleName(e.target.value)}`); } },
      DEFAULT_AISLES.map(a => h('option', { value: a.id, selected: a.id === it.aisle }, `${a.emoji} ${a.name}`)));
    const uses = it.uses.filter(u => u.recipeId);
    return h('div', { class: 'dlg-body' },
      dialogHead(it.name, close),
      it.amount ? h('p', { class: 'strong num' }, it.amount, it.needed ? h('span', { class: 'muted' }, ` (the recipes use ${it.needed})`) : null) : null,
      uses.length ? h('p', { class: 'muted small' }, 'For ', uses.map(u => `${u.label} (${dayName(u.date)})`).join(', '), '.') : null,
      it.notes.length ? h('p', { class: 'muted small' }, 'Notes: ', it.notes.join('; ')) : null,
      it.inPantry ? h('p', { class: 'muted small' }, `In Pantry & Freezer: ${it.inPantry}.`,
        it.need ? [' ', h('button', { type: 'button', class: 'linkish', onclick: () => { store.setNeed(week, it.key, false); close(); toast(`${it.name} is off the list: you have it`); } }, 'Use what I have')] : null) : null,
      field('Aisle', aisle, 'Remembered for this ingredient from now on.'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Price at your store'), priceEditor(it.key, { unit: it.amounts[0]?.unit || '' }),
        h('span', { class: 'field-hint' }, 'Used to estimate what meals and this list cost.')),
      h('div', { class: 'stack-sm' },
        button('I already have this', { ico: 'pantry', onclick: () => { store.setHave(week, it.key, true); close(); toast(`${it.name} moved to your cupboard`, { action: 'Undo', onAction: () => store.setHave(week, it.key, false) }); } }),
        button('I always have this (a staple)', { kind: 'ghost', ico: 'star', onclick: () => { store.toggleStaple(it.key, true); close(); toast(`${it.name} won’t be on future lists`, { action: 'Undo', onAction: () => store.toggleStaple(it.key, false) }); } }),
        it.extraIds.length ? button('Remove what I added', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { store.removeExtras(week, it.extraIds); close(); } }) : null),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: it.name });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = S();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!(await confirmDialog('Restoring replaces the recipes, meal plan and lists in this browser with the ones in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${plural(n, 'recipe')}`);
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file isn’t a backup (it isn’t valid JSON).' : err.message);
      }
    } });

    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour scheme' });
    const drawPalettes = () => swatches.replaceChildren(...Object.entries(PALETTES).map(([k, p]) => h('button', {
      type: 'button', class: 'swatch', role: 'radio', title: p.label, 'aria-label': p.label, 'aria-checked': String(getPref('palette') === k),
      style: { background: `linear-gradient(135deg, ${p.swatch[0]} 50%, ${p.swatch[1]} 50%)` },
      onclick: () => { setPref('palette', k); drawPalettes(); },
    })));
    drawPalettes();

    const aisleList = h('ol', { class: 'aisle-order' });
    const drawAisles = () => {
      const order = S().aisleOrder;
      aisleList.replaceChildren(...order.map((id, i) => {
        const a = DEFAULT_AISLES.find(x => x.id === id);
        return h('li', null, h('span', { 'aria-hidden': 'true' }, a.emoji), h('span', { class: 'grow' }, a.name),
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${a.name} up`, disabled: i === 0, onclick: () => { store.moveAisle(id, -1); drawAisles(); aisleList.querySelectorAll('li')[i - 1]?.querySelectorAll('button')[0]?.focus(); } }, icon('up2')),
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${a.name} down`, disabled: i === order.length - 1, onclick: () => { store.moveAisle(id, 1); drawAisles(); aisleList.querySelectorAll('li')[i + 1]?.querySelectorAll('button')[1]?.focus(); } }, icon('down2')));
      }));
    };
    drawAisles();

    const slotChecks = h('div', { class: 'checks' }, SLOTS.map(s => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: st.slots.includes(s.id), onchange: e => {
        const now = new Set(S().slots);
        if (e.target.checked) now.add(s.id); else now.delete(s.id);
        if (!now.size) { e.target.checked = true; toast('Keep at least one meal'); return; }
        store.setSettings({ slots: [...now] });
      } }), h('span', null, s.name))));

    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close),
      h('section', { class: 'set' },
        h('h3', null, icon('calendar'), 'Planning'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Week starts on'),
            segmented([[1, 'Monday'], [0, 'Sunday'], [6, 'Saturday']], st.weekStart, v => store.setSettings({ weekStart: v }), { label: 'Week starts on', small: true })),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Usual servings'),
            stepper(st.people, v => store.setSettings({ people: v }), { label: 'Servings', max: 30 }), h('span', { class: 'field-hint' }, 'New meals start with this many.'))),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Meals to plan'), slotChecks),
          field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
            Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`))))),
        h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: st.showOccasions, onchange: e => store.setSettings({ showOccasions: e.target.checked }) }),
          h('span', null, 'Show birthdays and occasions from Gift Planner on the week')),
        h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: st.usePantry, onchange: e => store.setSettings({ usePantry: e.target.checked }) }),
          h('span', null, 'Leave what’s in Pantry & Freezer off the shopping list')),
        h('div', { class: 'row-actions' }, button('Ingredient prices', { kind: 'small', ico: 'tag', onclick: () => { close(); pricesDialog(); } }))),
      h('section', { class: 'set' },
        h('h3', null, icon('cart'), 'Your store'),
        h('p', { class: 'muted small' }, 'Put the aisles in the order you walk through your store. The shopping list follows it.'),
        aisleList,
        field('Staples you always have', h('input', { type: 'text', value: st.staples.join(', '), placeholder: 'salt, black pepper, olive oil', onchange: e => store.setSettings({ staples: e.target.value.split(',') }) }),
          'Comma between items. They go under “Probably in your cupboard” instead of on the list.'),
        Object.keys(st.aisleFor).length ? h('div', { class: 'row-actions' }, button(`Forget ${plural(Object.keys(st.aisleFor).length, 'aisle change')}`, { kind: 'small ghost', ico: 'undo', onclick: e => { store.setSettings({ aisleFor: {} }); e.currentTarget.remove(); toast('Aisles are back to the automatic guesses'); } })) : null),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only. Download a backup now and then, and use it to move to another device.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`meal-planner-${today()}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions danger-zone' },
          button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('This removes every recipe, planned meal and list from this browser and puts back the sample recipes. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
              store.clear(); close(); toast('Everything deleted');
            }
          } }))));
  }, { label: 'Settings' }).then(() => rerender());
}

// ---------- Getting a recipe from a link ----------

export const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'the page'; } };

/** The address of this app, for the bookmark to send recipes back to. */
const appUrl = () => location.href.split('#')[0];

export function importDialog() {
  return openDialog(close => {
    const status = h('p', { class: 'muted small', 'aria-live': 'polite' });
    const urlBox = h('input', { type: 'url', name: 'url', placeholder: 'https://… a recipe page', autofocus: true, autocomplete: 'off' });
    const paste = h('textarea', { rows: 6, placeholder: 'Paste the recipe page here: open it, select all (Ctrl+A, or ⌘A on a Mac; on a phone, long-press and Select all), copy, and paste.' });
    const pasteBox = h('div', { class: 'import-paste', hidden: true },
      h('p', { class: 'small' }, 'That site doesn’t let other websites read its pages, so copy the recipe in instead:'),
      paste,
      h('div', { class: 'row-actions' }, button('Read what I pasted', { kind: 'primary', ico: 'check', onclick: () => finish(readRecipe(paste.value, { url: urlBox.value.trim() }), 'paste') })));

    const finish = (draft, how) => {
      if (!draft) {
        status.textContent = how === 'paste'
          ? 'No ingredients found in that. Make sure the copy includes the “Ingredients” heading and the list under it.'
          : 'No recipe found on that page.';
        if (how !== 'paste') pasteBox.hidden = false;
        return;
      }
      close();
      recipeDialog({ ...draft, emoji: guessEmoji(draft.name), url: draft.url || urlBox.value.trim() });
    };

    const fetchIt = async e => {
      e.preventDefault();
      let url = urlBox.value.trim();
      if (!url) { urlBox.focus(); return; }
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      status.textContent = 'Opening the page…';
      try {
        const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(String(res.status));
        finish(readRecipe(await res.text(), { url }), 'fetch');
      } catch {
        status.textContent = '';
        pasteBox.hidden = false;
        paste.focus();
      }
    };

    const mark = h('a', { class: 'btn small soft bookmarklet', href: bookmarklet(appUrl()), title: 'Drag me to your bookmarks bar', onclick: e => { e.preventDefault(); toast('Drag this button to your bookmarks bar, then click it on a recipe page.'); } }, icon('book'), h('span', null, '+ Meal Planner'));

    return h('div', { class: 'dlg-body' },
      dialogHead('Get a recipe from a link', close, h('span', { class: 'dlg-ico' }, icon('link'))),
      h('form', { class: 'add-item', onsubmit: fetchIt }, urlBox, button('Get recipe', { kind: 'primary', type: 'submit' })),
      status,
      pasteBox,
      h('details', { class: 'more' },
        h('summary', null, 'On a computer? Add a one-click bookmark'),
        h('p', { class: 'small' }, 'Drag this to your bookmarks bar. On any recipe page, click it and the recipe opens here, ready to add.'),
        h('p', null, mark),
        h('p', { class: 'muted small' }, 'It reads the recipe from the page you’re on and sends it to this tab only. Nothing goes anywhere else.')),
      h('p', { class: 'muted small' }, 'Most recipe sites include the recipe’s details in the page, so the name, servings, time, ingredients and steps usually all come across. Always give the ingredients a quick check.'),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() })));
  }, { label: 'Get a recipe from a link' });
}

const EMOJI_WORDS = [[/taco|burrito|quesadilla|enchilada/i, '🌮'], [/pasta|spaghetti|linguine|penne|lasagn|noodle/i, '🍝'], [/pizza/i, '🍕'], [/burger/i, '🍔'],
  [/salad/i, '🥗'], [/curry|dal|masala/i, '🍛'], [/soup|stew|chili|chowder/i, '🍲'], [/ramen|pho|udon/i, '🍜'], [/sushi|poke/i, '🍣'], [/chicken|wings/i, '🍗'],
  [/steak|beef|pork|lamb/i, '🥩'], [/salmon|fish|cod|tuna/i, '🐟'], [/shrimp|prawn/i, '🍤'], [/pancake|waffle/i, '🥞'], [/oat|porridge|granola/i, '🥣'],
  [/egg|omelet|frittata/i, '🍳'], [/sandwich|toast/i, '🥪'], [/wrap|pita|falafel/i, '🥙'], [/rice|risotto|paella/i, '🍚'], [/pie|tart/i, '🥧'], [/cake|brownie/i, '🍰'], [/cookie/i, '🍪']];
export const guessEmoji = name => EMOJI_WORDS.find(([re]) => re.test(name || ''))?.[1] || '🍲';

// ---------- Fill empty meals ----------

export function fillDialog(start) {
  const slots = SLOTS.filter(s => S().slots.includes(s.id));
  let slot = slots.some(s => s.id === 'dinner') ? 'dinner' : slots[0].id;
  const favs = store.state.recipes.filter(r => r.favorite);
  let from = favs.length ? '★' : '';
  const tags = [...new Set(store.state.recipes.flatMap(r => r.tags))].sort((a, b) => a.localeCompare(b));
  // Recipes planned in the two weeks before this one, or already this week
  const recent = new Map();
  for (const [date, meals] of Object.entries(store.state.plan)) {
    if (date < addDays(start, -14) || date > addDays(start, 6)) continue;
    for (const m of meals) if (m.recipeId && !(recent.get(m.recipeId) > date)) recent.set(m.recipeId, date);
  }
  return openDialog(close => {
    let order = [], picks = [];
    const body = h('div');
    // A recipe tagged with a meal ("Breakfast") is only picked for that meal.
    const mealTags = SLOTS.map(x => x.name.toLowerCase().replace(/s$/, ''));
    const fitsSlot = r => {
      const own = r.tags.map(t => t.toLowerCase().replace(/s$/, '')).filter(t => mealTags.includes(t));
      return !own.length || own.includes(slotName(slot).toLowerCase().replace(/s$/, ''));
    };
    const poolOf = () => store.state.recipes.filter(r => fitsSlot(r) && (from === '★' ? r.favorite : from ? r.tags.includes(from) : true));
    const emptyDays = () => weekDays(start).filter(d => d >= today() && !store.mealsOn(d).some(m => m.slot === slot));
    const roll = () => {
      order = fillOrder(poolOf(), recent);
      picks = suggestFill({ days: emptyDays(), pool: order, recent: new Map() });
      draw();
    };
    const addBtn = button('Add', { kind: 'primary', ico: 'calendarPlus', type: 'submit' });
    const draw = () => {
      const pool = poolOf();
      addBtn.querySelector('span:not(.ico)').textContent = picks.length ? `Add ${plural(picks.length, 'meal')}` : 'Add';
      addBtn.disabled = !picks.length;
      if (!emptyDays().length) { body.replaceChildren(h('p', { class: 'muted pad' }, `Every ${slotName(slot).toLowerCase()} from today to the end of this week is already planned.`)); return; }
      if (!pool.length) { body.replaceChildren(h('p', { class: 'muted pad' }, from === '★' ? 'No favourites yet. Star recipes in Recipes, or pick from all recipes.' : 'No recipes here.')); return; }
      const repeats = picks.length > pool.length;
      body.replaceChildren(
        h('ul', { class: 'fill-list' }, picks.map((p, i) => {
          const r = store.recipe(p.recipeId);
          const c = recipeCost(r, store.state.prices, S().people);
          return h('li', null,
            h('span', { class: 'fill-day' }, dayName(p.date)),
            h('span', { class: 'pick-emoji', 'aria-hidden': 'true' }, r.emoji),
            h('span', { class: 'grow' }, h('span', { class: 'strong' }, r.name), recent.has(r.id) ? h('span', { class: 'muted small' }, ' · had recently') : null,
              c.priced ? h('span', { class: 'muted small' }, ` · ${money(c.total)}`) : null),
            h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Pick something else for ${dayName(p.date)}`, title: 'Something else', onclick: () => {
              picks[i] = { ...p, recipeId: nextChoice(order, picks.map(x => x.recipeId), p.recipeId) }; draw();
            } }, icon('repeat')),
            h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Leave ${dayName(p.date)} empty`, title: 'Leave this day empty', onclick: () => { picks.splice(i, 1); draw(); } }, icon('x')));
        })),
        repeats ? h('p', { class: 'muted small' }, `There are only ${plural(pool.length, 'recipe')} to pick from, so some repeat.`) : null);
    };
    roll();
    const chip = (val, label) => h('button', { type: 'button', class: `chip${from === val ? ' on' : ''}`, 'aria-pressed': String(from === val), onclick: e => {
      from = val; e.currentTarget.parentNode.querySelectorAll('.chip').forEach(c => { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); });
      e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-pressed', 'true'); roll();
    } }, label);
    const head = dialogHead(`Fill empty ${slotName(slot).toLowerCase()}s`, close, h('span', { class: 'dlg-ico' }, icon('sparkle')));
    return h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const added = picks.map(p => store.addMeal(p.date, { slot, recipeId: p.recipeId, servings: S().people })).filter(Boolean);
      close(true);
      toast(`Added ${plural(added.length, 'meal')}`, { action: 'Undo', onAction: () => added.forEach(m => store.removeMeal(m.id)) });
    } },
    head,
    slots.length > 1 ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Meal'),
      segmented(slots.map(s => [s.id, s.name]), slot, v => { slot = v; head.querySelector('h2').textContent = `Fill empty ${slotName(v).toLowerCase()}s`; roll(); }, { label: 'Meal', small: true })) : null,
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Pick from'),
      h('div', { class: 'chips' }, chip('★', `★ Favourites (${favs.length})`), chip('', 'All recipes'), tags.map(t => chip(t, t)))),
    h('p', { class: 'muted small' }, `For days from today with nothing planned, ${plural(S().people, 'serving')} each. Recipes you’ve had in the last two weeks come last, and recipes tagged for another meal (like Breakfast) are left out.`),
    body,
    h('div', { class: 'dlg-actions' },
      button('Shuffle', { kind: 'ghost', ico: 'repeat', onclick: roll }),
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      addBtn));
  }, { label: 'Fill empty meals' });
}

// ---------- Prices ----------

/** A price box: "$3.49 for 1 lb". Saves as you type. */
export function priceEditor(key, { unit = '', compact = false, onChange } = {}) {
  const p = store.state.prices[key];
  const cur = currencySymbol(S().currency);
  const priceIn = h('input', { type: 'text', inputmode: 'decimal', value: p ? p.price.toFixed(2) : '', placeholder: '0.00', 'aria-label': 'Price', autocomplete: 'off' });
  const qtyIn = h('input', { type: 'text', inputmode: 'decimal', value: p ? String(+p.qty.toFixed(3)) : '1', 'aria-label': 'Amount', autocomplete: 'off' });
  const def = p ? p.unit : (PRICE_UNITS.includes(unit) ? unit : '');
  const unitIn = h('select', { 'aria-label': 'Unit' }, PRICE_UNITS.map(u => h('option', { value: u, selected: u === def }, priceUnitLabel(u))));
  const save = () => {
    const price = Number(priceIn.value.replace(/[^\d.,]/g, '').replace(',', '.'));
    const qty = Number(qtyIn.value.replace(',', '.'));
    if (priceIn.value.trim() === '') store.setPrice(key, null);
    else if (Number.isFinite(price)) store.setPrice(key, { price, qty: qty > 0 ? qty : 1, unit: unitIn.value });
    onChange?.();
  };
  for (const el of [priceIn, qtyIn, unitIn]) el.addEventListener('change', save);
  return h('div', { class: `price-ed${compact ? ' compact' : ''}` },
    h('span', { class: 'money-in' }, h('span', { class: 'cur' }, cur), priceIn),
    h('span', { class: 'muted' }, 'for'), qtyIn, unitIn);
}

/** Every ingredient in your recipes with its price. `only` limits it to some keys. */
export function pricesDialog({ only, title = 'Prices' } = {}) {
  return openDialog(close => {
    // Ingredient key -> { name, units used, recipes }
    const seen = new Map();
    for (const r of store.state.recipes) {
      for (const p of parseLines(r.ingredients)) {
        if (p.qty == null || (only && !only.includes(p.key))) continue;
        const x = seen.get(p.key) || { key: p.key, name: capitalize(p.name), units: new Map(), recipes: new Set() };
        x.units.set(p.unit, (x.units.get(p.unit) || 0) + 1);
        x.recipes.add(r.name);
        seen.set(p.key, x);
      }
    }
    if (!only) for (const k of Object.keys(store.state.prices)) if (!seen.has(k)) seen.set(k, { key: k, name: capitalize(k), units: new Map(), recipes: new Set() });
    const all = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    let q = '', missingOnly = false;
    const list = h('ul', { class: 'price-list' });
    const status = x => {
      const p = store.state.prices[x.key];
      if (!p) return h('span', { class: 'tag soon' }, 'No price');
      const bad = [...x.units.keys()].filter(u => costOf(1, u, p) == null);
      return bad.length ? h('span', { class: 'tag soon', title: `Recipes measure it in ${bad.map(priceUnitLabel).join(', ')}, which can’t be compared with ${priceUnitLabel(p.unit)}` }, `Can’t compare with ${bad.map(priceUnitLabel).join(', ')}`) : null;
    };
    const draw = () => {
      const s = q.trim().toLowerCase();
      const rows = all.filter(x => (!s || x.name.toLowerCase().includes(s)) && (!missingOnly || !store.state.prices[x.key] || status(x)));
      list.replaceChildren(...rows.map(x => {
        const mostUsed = [...x.units.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
        const st = h('span', { class: 'price-status' }, status(x));
        return h('li', null,
          h('div', { class: 'price-name' }, h('strong', null, x.name), st,
            x.recipes.size ? h('span', { class: 'muted small' }, [...x.recipes].slice(0, 3).join(', ')) : null),
          priceEditor(x.key, { unit: mostUsed, onChange: () => st.replaceChildren(status(x) || '') }));
      }));
      if (!rows.length) list.append(h('li', { class: 'muted small pad' }, all.length ? 'Nothing matches.' : 'Add recipes with measured ingredients first.'));
    };
    draw();
    return h('div', { class: 'dlg-body' },
      dialogHead(title, close, h('span', { class: 'dlg-ico' }, icon('tag'))),
      h('p', { class: 'muted small' }, 'What you pay at your store, and for how much: “3.49 for 1 lb”, “1.09 for 1 can”, “0.99 for 1 each”. Meals cost what they use, so 2 tbsp of a 500 ml bottle of oil counts as 2 tbsp. The starting prices are rough US examples.'),
      only ? null : h('div', { class: 'pick-opts' },
        h('label', { class: 'search' }, icon('search'), h('input', { type: 'search', placeholder: 'Find an ingredient', 'aria-label': 'Find an ingredient', oninput: e => { q = e.target.value; draw(); } })),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: e => { missingOnly = e.target.checked; draw(); } }), h('span', null, 'Only ones that need a price'))),
      list,
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: title, wide: true }).then(() => rerender());
}
