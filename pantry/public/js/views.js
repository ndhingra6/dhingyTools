// The three pages: everything on hand, what to use soon, and what's running low.
import { store, today, rerender } from './ctx.js';
import { PLACES, placeOf } from './store.js';
import { useByLevel, whenText, useSoon, runningLow, isOut, qtyText, stepOf, emojiFor, sortItems, parseQuick, guessPlace, guessEmoji, asText, formatQty, unitWord } from './stock.js';
import { addDays } from './dates.js';
import { h, icon, button, linkButton, plural, toast, segmented, downloadFile } from './ui.js';
import { itemDialog } from './forms.js';

const S = () => store.state.settings;
const SHOPPING_URL = '../../hub/shopping.html';

// What the On hand page shows, kept while the tab is open.
let query = '';
let placeFilter = '';
let sortBy = 'date';
let quickPlace = 'auto';

// ---------- One item ----------

function useTag(it) {
  const lvl = useByLevel(it, today(), S().soonDays);
  if (lvl === 'none') return null;
  const cls = { expired: 'bad', today: 'warn', soon: 'warn', later: '' }[lvl];
  return h('span', { class: `tag use ${cls}`.trim(), title: `Use by ${it.useBy}` }, icon(lvl === 'expired' ? 'alert' : 'clock'), whenText(it, today(), S().soonDays));
}

/** − 1 and + 1 (or ¼ lb, 100 g …) beside the amount. */
function counter(it) {
  if (it.qty == null) return h('span', { class: 'qty-some muted small' }, 'Some');
  const step = stepOf(it);
  const stepText = step === 1 ? 'one' : `${formatQty(step)} ${unitWord(it.unit, step)}`.trim();
  return h('div', { class: 'qty', role: 'group', 'aria-label': `How many ${it.name}` },
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Use ${stepText} ${it.name}`, title: `Used ${stepText}`, disabled: it.qty === 0, onclick: () => useSome(it, step) }, icon('minus')),
    h('output', { class: `num${it.qty === 0 ? ' out' : ''}` }, qtyText(it)),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Add ${stepText} ${it.name}`, title: `Add ${stepText}`, onclick: () => store.use(it.id, -step) }, icon('plus')));
}

function useSome(it, step) {
  const { out } = store.use(it.id, step);
  if (!out) return;
  toast(`Out of ${it.name}. It’s on your Shopping List.`, { action: 'Remove it', onAction: () => remove(it, 'Removed') });
}

export function remove(it, verb = 'Removed') {
  const undo = store.remove(it.id);
  toast(`${verb} ${it.name}`, { action: 'Undo', onAction: () => store.undoRemove(undo) });
}

/** One row. extra: buttons for this page (Used it, Freeze it, Restocked). */
function itemRow(it, { extra = null, showPlace = false } = {}) {
  const lvl = useByLevel(it, today(), S().soonDays);
  const p = placeOf(it.place);
  return h('li', { class: `inv ${lvl}${isOut(it) ? ' is-out' : ''}` },
    h('button', { type: 'button', class: 'inv-open', 'aria-label': `Edit ${it.name}`, onclick: () => itemDialog(it) },
      h('span', { class: 'inv-emoji', 'aria-hidden': 'true' }, emojiFor(it)),
      h('span', { class: 'inv-main' },
        h('span', { class: 'inv-name' }, it.name),
        h('span', { class: 'inv-meta' },
          showPlace ? h('span', { class: 'tag' }, `${p.emoji} ${p.name}`) : null,
          useTag(it),
          isOut(it) ? h('span', { class: 'tag bad' }, 'Out') : it.lowAt != null && it.qty != null && it.qty <= it.lowAt ? h('span', { class: 'tag warn' }, 'Running low') : null,
          it.notes ? h('span', { class: 'inv-notes muted small' }, it.notes) : null))),
    h('div', { class: 'inv-side' }, counter(it), extra));
}

// ---------- On hand ----------

function quickAdd() {
  const box = h('input', { type: 'text', name: 'quick', placeholder: 'Add: 2 lb chicken thighs, milk, 3 cans black beans…', autocomplete: 'off', maxlength: 120, 'aria-label': 'Add food', 'data-key': 'quick' });
  const submit = e => {
    e.preventDefault();
    const lines = box.value.split(/[;\n]|,(?!\d)/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) { box.focus(); return; }
    const added = [];
    for (const line of lines.slice(0, 30)) {
      const q = parseQuick(line);
      if (!q.name) continue;
      const place = quickPlace === 'auto' ? guessPlace(q.name, placeFilter || 'pantry') : quickPlace;
      const it = store.saveItem({ name: q.name, qty: q.qty, unit: q.unit, place, emoji: guessEmoji(q.name), addedOn: today() });
      if (it) added.push(it);
    }
    box.value = '';
    if (added.length === 1) {
      const it = added[0];
      toast(`Added ${it.name} to the ${placeOf(it.place).name.toLowerCase()}`, { action: 'Add a use-by date', onAction: () => itemDialog(store.item(it.id), { focus: 'useBy' }) });
    } else if (added.length) toast(`Added ${plural(added.length, 'thing')}`);
  };
  return h('form', { class: 'add-item quick card', onsubmit: submit },
    h('div', { class: 'quick-row' }, box, button('Add', { kind: 'primary', ico: 'plus', type: 'submit' })),
    h('div', { class: 'quick-row small' },
      h('span', { class: 'muted' }, 'Goes in'),
      segmented([['auto', 'Best guess'], ...PLACES.map(p => [p.id, `${p.emoji} ${p.name}`])], quickPlace, v => { quickPlace = v; }, { label: 'Where it goes', small: true }),
      h('span', { class: 'muted hint' }, 'Commas add several. Tap a row to set its use-by date.')));
}

function nudges(items) {
  const soon = useSoon(items, today(), S().soonDays);
  const low = runningLow(items);
  if (!soon.length && !low.length) return null;
  const expired = soon.filter(x => x.useBy < today()).length;
  return h('div', { class: 'nudges' },
    soon.length ? h('a', { class: 'nudge card warn', href: '#/soon' },
      h('span', { class: 'nudge-ico', 'aria-hidden': 'true' }, icon('clock')),
      h('span', null, h('strong', null, `${plural(soon.length, 'thing')} to use soon`),
        h('span', { class: 'muted small' }, expired ? `${expired} past the use-by date` : soon.slice(0, 3).map(x => x.name).join(', '))),
      icon('right')) : null,
    low.length ? h('a', { class: 'nudge card', href: '#/low' },
      h('span', { class: 'nudge-ico', 'aria-hidden': 'true' }, icon('cart')),
      h('span', null, h('strong', null, `${plural(low.length, 'thing')} running low`),
        h('span', { class: 'muted small' }, low.slice(0, 3).map(x => x.name).join(', '))),
      icon('right')) : null);
}

function welcome() {
  return h('div', { class: 'welcome card' },
    h('span', { class: 'welcome-art', 'aria-hidden': 'true' }, icon('fridge')),
    h('h1', null, 'What’s in your kitchen?'),
    h('p', { class: 'lead' }, 'Add what you have in the pantry, fridge and freezer, with use-by dates for the things that go off.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('clock'), 'See what to use first, before it goes to waste.'),
      h('li', null, icon('pot'), 'Meal Planner leaves out what you already have when it makes your shopping list.'),
      h('li', null, icon('cart'), 'Things that run low go on the Shopping List.'),
      h('li', null, icon('bell'), 'Food near its date shows in Coming up on the home page.')));
}

export function onHand() {
  const all = store.state.items;
  const q = query.trim().toLowerCase();
  const shown = sortItems(all.filter(x => (!placeFilter || x.place === placeFilter)
    && (!q || x.name.toLowerCase().includes(q) || x.notes.toLowerCase().includes(q))), sortBy);
  const counts = Object.fromEntries(PLACES.map(p => [p.id, all.filter(x => x.place === p.id).length]));

  if (!all.length) {
    return h('div', { class: 'stack' }, welcome(), quickAdd(),
      h('div', { class: 'row-actions center' }, button('Add with a use-by date', { kind: 'soft', ico: 'calendar', onclick: () => itemDialog() })));
  }

  const search = h('label', { class: 'search' }, icon('search'),
    h('input', { type: 'search', placeholder: 'Find something', value: query, 'aria-label': 'Find food', 'data-key': 'q', oninput: e => { query = e.target.value; rerender(); } }));
  const chip = (val, label) => h('button', { type: 'button', class: `chip${placeFilter === val ? ' on' : ''}`, 'aria-pressed': String(placeFilter === val), onclick: () => { placeFilter = placeFilter === val ? '' : val; rerender(); } }, label);
  const sortPick = h('select', { 'aria-label': 'Sort by', class: 'sort', onchange: e => { sortBy = e.target.value; rerender(); } },
    [['date', 'Use-by date first'], ['name', 'A to Z'], ['new', 'Newest first']].map(([v, t]) => h('option', { value: v, selected: v === sortBy }, t)));

  const copy = async () => {
    const t = asText(all, PLACES);
    try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into a message or notes.'); }
    catch { downloadFile('on-hand.txt', t, 'text/plain'); toast('Saved the list as a text file'); }
  };

  const places = placeFilter ? [placeOf(placeFilter)] : PLACES;
  const sections = places.map(p => {
    const list = shown.filter(x => x.place === p.id);
    if (!list.length) return null;
    return h('section', { class: 'place card' },
      h('h2', { class: 'place-head' }, h('span', { 'aria-hidden': 'true' }, p.emoji), p.name, h('span', { class: 'count num' }, String(list.length))),
      h('ul', { class: 'invs' }, list.map(it => itemRow(it))));
  }).filter(Boolean);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'On hand'),
        h('p', { class: 'muted' }, `${plural(all.length, 'thing')}: ${PLACES.map(p => `${counts[p.id]} in the ${p.name.toLowerCase()}`).join(', ')}.`)),
      h('div', { class: 'row-actions' }, button('Copy list', { kind: 'small ghost', ico: 'copy', onclick: copy }))),
    nudges(all),
    quickAdd(),
    h('div', { class: 'filters' },
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, chip('', 'Everything'), PLACES.map(p => chip(p.id, `${p.emoji} ${p.name} · ${counts[p.id]}`))),
      h('span', { class: 'spacer' }), search, sortPick),
    sections.length ? h('div', { class: 'places' }, sections)
      : h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '🔍'),
        h('h2', null, 'Nothing matches'),
        button('Show everything', { onclick: () => { query = ''; placeFilter = ''; rerender(); } })));
}

// ---------- Use soon ----------

function soonActions(it) {
  return h('div', { class: 'row-acts' },
    button('Used it', { kind: 'small soft', ico: 'check', title: 'Used it all up: take it off the list', onclick: () => remove(it, 'Used up') }),
    it.place !== 'freezer' ? button('Freeze', { kind: 'small ghost', ico: 'snow', title: 'Move it to the freezer and pick a new date', onclick: () => itemDialog({ ...it, place: 'freezer', useBy: '' }, { title: `Freeze ${it.name}`, focus: 'useBy' }) }) : null,
    button('', { kind: 'small ghost', ico: 'trash', title: 'Threw it out', 'aria-label': `Threw out ${it.name}`, onclick: () => remove(it, 'Threw out') }));
}

export function soon() {
  const items = store.state.items;
  const t = today();
  const days = S().soonDays;
  const list = useSoon(items, t, days);
  const expired = list.filter(x => x.useBy < t);
  const first = list.filter(x => x.useBy >= t);
  const later = sortItems(items.filter(x => x.qty !== 0 && useByLevel(x, t, days) === 'later' && x.useBy <= addDays(t, 14)), 'date');
  const noDate = items.filter(x => !x.useBy && x.place === 'fridge' && x.qty !== 0).length;

  const section = (title, sub, rows, opts = {}) => (rows.length ? h('section', { class: `place card ${opts.cls || ''}`.trim() },
    h('div', { class: 'place-head-row' }, h('h2', { class: 'place-head' }, title, h('span', { class: 'count num' }, String(rows.length))), opts.action || null),
    sub ? h('p', { class: 'muted small' }, sub) : null,
    h('ul', { class: 'invs' }, rows.map(it => itemRow(it, { showPlace: true, extra: opts.actions ? soonActions(it) : null })))) : null);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Use soon'),
        h('p', { class: 'muted' }, `Food with a use-by date in the next ${plural(days, 'day')}, and anything past it. Change how far ahead in Settings.`))),
    !list.length ? h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '✅'),
      h('h2', null, 'Nothing needs using up'),
      h('p', null, items.some(x => x.useBy) ? 'Nothing is close to its use-by date.' : 'Give things a use-by date and the ones to use first show up here.')) : null,
    section('Past the use-by date', 'Check these before eating them, or clear them out.', expired, {
      cls: 'bad', actions: true,
      action: expired.length > 1 ? button('Clear these out', { kind: 'small ghost', ico: 'trash', onclick: () => {
        const gone = store.removeMany(expired.map(x => x.id));
        toast(`Cleared out ${plural(gone.length, 'thing')}`, { action: 'Undo', onAction: () => store.undoRemoveMany(gone) });
      } }) : null,
    }),
    section('Use first', 'Plan these into a meal, or freeze what you won’t get to.', first, { cls: 'warn', actions: true }),
    section('Later in the next two weeks', '', later),
    noDate ? h('p', { class: 'muted small center' }, `${plural(noDate, 'thing')} in the fridge ${noDate === 1 ? 'has' : 'have'} no use-by date. `,
      h('button', { type: 'button', class: 'linkish', onclick: () => { placeFilter = 'fridge'; sortBy = 'date'; location.hash = '#/'; } }, 'Add dates')) : null);
}

// ---------- Running low ----------

export function low() {
  const list = runningLow(store.state.items);
  const watched = store.state.items.filter(x => x.lowAt != null).length;
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Running low'),
        h('p', { class: 'muted' }, 'Things you’ve run out of, or that are down to the amount you set. They’re on your Shopping List.')),
      h('div', { class: 'row-actions' }, linkButton('Open the Shopping List', SHOPPING_URL, { kind: 'small', ico: 'cart' }))),
    list.length ? h('section', { class: 'place card' },
      h('ul', { class: 'invs' }, list.map(it => itemRow(it, { showPlace: true, extra: h('div', { class: 'row-acts' },
        button('Restocked', { kind: 'small soft', ico: 'check', onclick: () => itemDialog({ ...it, qty: null }, { title: `Restock ${it.name}`, focus: 'qty', restock: true }) }),
        button('', { kind: 'small ghost', ico: 'trash', title: 'Don’t need it any more', 'aria-label': `Remove ${it.name}`, onclick: () => remove(it) })) }))))
      : h('div', { class: 'card empty' }, h('span', { class: 'big-emoji', 'aria-hidden': 'true' }, '🧺'),
        h('h2', null, 'Nothing running low'),
        h('p', null, 'Use − on a row as you use things up. When one runs out, or gets down to its “running low at” amount, it shows here and on the Shopping List.')),
    h('p', { class: 'muted small center' }, watched
      ? `${plural(watched, 'thing has', 'things have')} a “running low at” amount.`
      : 'Tip: set “running low at” on staples you always keep, like eggs or rice, to know before they run out.'));
}
