// Dialogs: picking a meal, changing a planned meal, recipes, a shopping-list
// item and settings.
import { store, today, shownWeek, rerender } from './ctx.js';
import { h, icon, button, linkButton, plural, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { SLOTS, EMOJIS } from './store.js';
import { weekDays, weekStartOf, dayName, shortDate, addDays } from './dates.js';
import { parseLines, formatAmount, guessAisle, DEFAULT_AISLES } from './ingredients.js';
import { scaleOf } from './grocery.js';
import { PALETTES, getPref, setPref } from './theme.js';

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
    const drawHint = () => { if (r) scaleHint.textContent = servings === r.servings ? `The recipe makes ${r.servings}.` : `The recipe makes ${r.servings}, so the shopping list uses ×${+(scaleOf({ servings }, r)).toFixed(2)} of each ingredient.`; };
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

export function recipeDialog(existing) {
  return openDialog(close => {
    const r = existing || { emoji: '🍲', servings: S().people, tags: [] };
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
      const saved = store.saveRecipe({ id: existing?.id, name: fd.get('name'), emoji, servings, minutes: fd.get('minutes'), tags: fd.get('tags'), url: fd.get('url'), ingredients: ing.value, steps: steps.value });
      toast(existing ? 'Recipe saved' : `${saved.name} added`);
      close(saved);
    } },
    dialogHead(existing ? 'Edit recipe' : 'Add a recipe', close, h('span', { class: 'dlg-ico' }, icon('book'))),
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
      button(existing ? 'Save' : 'Add recipe', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: existing ? 'Edit recipe' : 'Add a recipe', wide: true });
}

/** A recipe to read, with its ingredients scaled to `servings`. */
export function recipeView(id, { servings } = {}) {
  const r = store.recipe(id);
  if (!r) return null;
  return openDialog(close => {
    let want = servings || r.servings;
    const ingList = h('ul', { class: 'ing-list' });
    const draw = () => {
      const k = want / r.servings;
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
          ingList),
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
      field('Aisle', aisle, 'Remembered for this ingredient from now on.'),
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
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Meals to plan'), slotChecks)),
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
