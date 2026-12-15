// Dialogs: a trip's details (with the destination search), plans, expenses,
// travellers, packing templates, sharing and settings.
import { store, today, money, go } from './ctx.js';
import { KINDS, PLAN_KINDS, COST_CATS, amount } from './store.js';
import { TEMPLATES, CATEGORIES, itemsFromTemplates, templatesForKind, templateFromList, packingText } from './packing.js';
import { readFriends, searchCities, placeSearchUrl, parsePlaces, friendPlace, CITIES_URL } from './nearby.js';
import { nightsOf, eachDay, dayLabel } from './dates.js';
import { encodeTrip } from './sharecode.js';
import { settleText } from './split.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { h, button, openDialog, dialogHead, field, segmented, toast, downloadFile, plural, icon } from './ui.js';

const KIND_ICONS = { beach: 'sun', ski: 'snow', work: 'briefcase', city: 'city', other: 'pin' };
export const kindIcon = k => KIND_ICONS[k] || 'pin';

const input = (name, value, attrs = {}) => h('input', { type: 'text', name, value: value ?? '', ...attrs });
const select = (name, options, value) => h('select', { name }, Object.entries(options).map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
const moneyInput = (name, value) => h('div', { class: 'money-in' },
  h('span', { class: 'cur' }, currencySymbol(store.state.settings.currency)),
  h('input', { type: 'text', name, value: value ?? '', inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off', required: true }));

export async function copyText(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); } catch { toast('Couldn’t copy. Select the text and copy it yourself.'); }
}

// ---------- The destination search ----------
let citiesPromise = null;
function loadCities() {
  citiesPromise ||= fetch(CITIES_URL).then(r => (r.ok ? r.json() : [])).catch(() => []);
  return citiesPromise;
}

/** A search box for the destination. getValue() returns { label, lat, lng } or null. */
function destinationPicker(initial) {
  let chosen = initial || null;
  const box = input('destination', chosen?.label || '', { placeholder: 'A city, like Denver or Lisbon', autocomplete: 'off', 'aria-autocomplete': 'list' });
  const list = h('div', { class: 'picks', role: 'listbox' });
  const status = h('span', { class: 'field-hint' });
  const pick = place => {
    chosen = place;
    box.value = place.label;
    list.replaceChildren();
    status.replaceChildren(icon('pin'), ' Located on the map. Friends nearby will show on the trip.');
  };
  const showStatus = () => {
    if (chosen && chosen.label === box.value.trim() && Number.isFinite(chosen.lat)) status.replaceChildren(icon('pin'), ' Located on the map.');
    else if (box.value.trim()) status.textContent = 'Pick a match below so the trip knows where it is on the map (for friends nearby).';
    else status.textContent = '';
  };
  const lookUp = async () => {
    const q = box.value.trim();
    if (!q) return;
    list.replaceChildren(h('span', { class: 'muted small' }, 'Searching OpenStreetMap…'));
    try {
      const res = await fetch(placeSearchUrl(q), { headers: { Accept: 'application/json' } });
      const places = res.ok ? parsePlaces(await res.json()) : [];
      list.replaceChildren(...(places.length ? places.map(p => pickButton(p)) : [h('span', { class: 'muted small' }, 'No places found. Try another spelling.')]));
    } catch {
      list.replaceChildren(h('span', { class: 'muted small' }, 'The place search isn’t reachable right now. You can still save the name.'));
    }
  };
  const pickButton = p => h('button', { type: 'button', class: 'pick', role: 'option', onclick: () => pick(p) }, icon('pin'), p.label);
  const worldButton = () => h('button', { type: 'button', class: 'pick muted', onclick: lookUp }, icon('search'), `Search everywhere for “${box.value.trim()}”`);
  let timer = 0;
  box.addEventListener('input', () => {
    clearTimeout(timer);
    showStatus();
    timer = setTimeout(async () => {
      const q = box.value.trim();
      if (q.length < 2) { list.replaceChildren(); return; }
      const hits = searchCities(await loadCities(), q, 6);
      list.replaceChildren(...hits.map(pickButton), worldButton());
    }, 150);
  });
  box.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); list.querySelector('.pick')?.click(); }
  });
  showStatus();
  return {
    el: h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Where to'), box, list, status),
    getValue() {
      const label = box.value.trim();
      if (!label) return null;
      return chosen && chosen.label === label ? chosen : { label, lat: null, lng: null };
    },
  };
}

// ---------- Trip ----------
export function tripDialog(trip = null) {
  const isNew = !trip;
  const t = trip || { name: '', kind: 'beach', start: '', end: '', destination: null, notes: '' };
  const dest = destinationPicker(t.destination);
  let kind = t.kind;
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const f = new FormData(form);
      const start = f.get('start') || '';
      let end = f.get('end') || '';
      if (start && end && end < start) end = start;
      const destination = dest.getValue();
      const saved = store.saveTrip({
        ...(trip ? { id: trip.id } : {}),
        name: f.get('name') || destination?.label?.split(',')[0] || 'My trip',
        kind, start, end, destination, notes: f.get('notes'),
      });
      if (isNew && form.querySelector('[name="addPacking"]')?.checked) {
        const tpl = templatesForKind(kind).map(k => TEMPLATES[k]);
        store.addPacking(saved.id, itemsFromTemplates(tpl, nightsOf(saved), []));
      }
      close(saved);
      if (isNew) go(`/trip/${saved.id}`);
      else toast('Trip saved');
    } },
    dialogHead(isNew ? 'Plan a trip' : 'Edit trip', close, h('span', { class: 'dlg-ico' }, icon('bag'))),
    dest.el,
    field('Trip name', input('name', t.name, { placeholder: 'Leave blank to use the place', maxlength: 80 })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Kind of trip'),
      segmented(Object.entries(KINDS), kind, v => { kind = v; }, { label: 'Kind of trip' })),
    h('div', { class: 'grid2' },
      field('Leaving', h('input', { type: 'date', name: 'start', value: t.start })),
      field('Coming back', h('input', { type: 'date', name: 'end', value: t.end }))),
    isNew ? h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'addPacking', checked: true }),
      h('span', null, 'Start a packing list from the templates for this kind of trip', h('small', { class: 'block muted' }, 'Quantities follow the number of nights. You can change everything after.'))) : null,
    field('Notes', h('textarea', { name: 'notes', rows: 2, maxlength: 1000 }, t.notes)),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(isNew ? 'Create trip' : 'Save', { kind: 'primary', type: 'submit' })));
    setTimeout(() => form.querySelector('[name="destination"]').focus(), 0);
    return form;
  }, { label: isNew ? 'Plan a trip' : 'Edit trip' });
}

// ---------- Itinerary ----------
export function planDialog(trip, plan = null, defaultDate = '') {
  const p = plan || { date: defaultDate || trip.start || '', time: '', title: '', kind: 'activity', place: '', ref: '', note: '' };
  const days = eachDay(trip.start, trip.end);
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      store.saveItem(trip.id, 'itinerary', { ...(plan ? { id: plan.id } : {}), ...f });
      close(true);
      toast(plan ? 'Plan saved' : 'Added to the itinerary');
    } },
    dialogHead(plan ? 'Edit plan' : 'Add to the itinerary', close, h('span', { class: 'dlg-ico' }, icon('calendar'))),
    field('What', input('title', p.title, { required: true, autofocus: true, maxlength: 100, placeholder: 'Flight to Denver, dinner at…, hike' })),
    h('div', { class: 'grid2' },
      field('Kind', select('kind', PLAN_KINDS, p.kind)),
      field('Day', days.length
        ? h('select', { name: 'date' }, h('option', { value: '' }, 'Any day'), days.map(d => h('option', { value: d, selected: d === p.date }, dayLabel(d))),
          p.date && !days.includes(p.date) ? h('option', { value: p.date, selected: true }, dayLabel(p.date)) : null)
        : h('input', { type: 'date', name: 'date', value: p.date }))),
    h('div', { class: 'grid2' },
      field('Time', h('input', { type: 'time', name: 'time', value: p.time })),
      field('Booking reference', input('ref', p.ref, { maxlength: 60, placeholder: 'Optional' }))),
    field('Where', input('place', p.place, { maxlength: 160, placeholder: 'An address or a place name (opens in Maps)' })),
    field('Notes', h('textarea', { name: 'note', rows: 2, maxlength: 600 }, p.note)),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(plan ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Itinerary plan' });
}

// ---------- Costs ----------
export function expenseDialog(trip, exp = null) {
  const people = trip.travellers;
  const e = exp || { title: '', amount: '', paidBy: people[0].id, among: [], cat: 'Food', date: today() >= trip.start && (!trip.end || today() <= trip.end) ? today() : (trip.start || today()) };
  const everyone = !e.among.length;
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: ev => {
      ev.preventDefault();
      const f = new FormData(form);
      const value = amount(f.get('amount'));
      if (value == null || value === 0) { toast('Enter how much it cost'); return; }
      const among = f.getAll('among');
      if (!among.length) { toast('Tick at least one person to split it with'); return; }
      store.saveItem(trip.id, 'expenses', {
        ...(exp ? { id: exp.id } : {}), kind: 'expense',
        title: f.get('title'), amount: value, paidBy: f.get('paidBy'), cat: f.get('cat'), date: f.get('date'),
        among: among.length === people.length ? [] : among,
      });
      close(true);
      toast(exp ? 'Expense saved' : 'Expense added');
    } },
    dialogHead(exp ? 'Edit expense' : 'Add an expense', close, h('span', { class: 'dlg-ico' }, icon('wallet'))),
    field('What for', input('title', e.title, { required: true, autofocus: true, maxlength: 80, placeholder: 'Cabin, gas, groceries…' })),
    h('div', { class: 'grid2' },
      field('Amount', moneyInput('amount', exp ? String(e.amount) : '')),
      field('Paid by', h('select', { name: 'paidBy' }, people.map(p => h('option', { value: p.id, selected: p.id === e.paidBy }, p.name))))),
    h('div', { class: 'grid2' },
      field('Category', h('select', { name: 'cat' }, COST_CATS.map(c => h('option', { value: c, selected: c === e.cat }, c)))),
      field('Date', h('input', { type: 'date', name: 'date', value: e.date }))),
    h('fieldset', { class: 'checks' }, h('legend', { class: 'field-label' }, 'Split equally between'),
      h('div', { class: 'check-grid' }, people.map(p => h('label', { class: 'check' },
        h('input', { type: 'checkbox', name: 'among', value: p.id, checked: everyone || e.among.includes(p.id) }), h('span', null, p.name))))),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(exp ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Expense' });
}

/** Adds travellers: by name, or from Friend Atlas (only the name and a link to the friend are kept). */
export function travellerDialog(trip) {
  const taken = new Set(trip.travellers.map(t => t.friendId).filter(Boolean));
  const friends = readFriends().filter(f => !taken.has(f.id)).sort((a, b) => a.name.localeCompare(b.name));
  return openDialog(close => {
    const add = (name, friendId = '') => {
      store.saveItem(trip.id, 'travellers', { name, friendId });
      toast(`${name} added to the trip`);
      close(true);
    };
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const name = new FormData(form).get('name').trim();
      if (name) add(name);
    } },
    dialogHead('Who’s going', close, h('span', { class: 'dlg-ico' }, icon('users'))),
    h('div', { class: 'row-actions add-row' }, input('name', '', { placeholder: 'A name', autofocus: true, maxlength: 60, 'aria-label': 'Name' }), button('Add', { kind: 'primary', type: 'submit' })),
    friends.length ? h('div', { class: 'set' },
      h('h3', null, icon('map'), 'From Friend Atlas'),
      h('div', { class: 'chips' }, friends.slice(0, 60).map(f => h('button', { type: 'button', class: 'chip', onclick: () => add(f.name, f.id) },
        icon('plus'), f.name, friendPlace(f) ? h('small', null, friendPlace(f)) : null))))
      : h('p', { class: 'muted small top-gap' }, 'Friends you add in Friend Atlas on this browser show up here to pick from.'));
    return form;
  }, { label: 'Who’s going' });
}

// ---------- Packing ----------
export function templatesDialog(trip) {
  const mine = store.state.templates;
  const suggested = new Set(templatesForKind(trip.kind));
  const nights = nightsOf(trip);
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const keys = new FormData(form).getAll('tpl');
      const chosen = keys.map(k => TEMPLATES[k] || mine.find(t => t.id === k)).filter(Boolean);
      const items = itemsFromTemplates(chosen, nights, trip.packing);
      if (items.length) store.addPacking(trip.id, items);
      close(true);
      toast(items.length ? `Added ${plural(items.length, 'item')}` : 'Everything in those templates is already on the list');
    } },
    dialogHead('Add from a template', close, h('span', { class: 'dlg-ico' }, icon('list'))),
    h('p', { class: 'muted small pad-x' }, nights == null
      ? 'Set the trip’s dates and clothes are counted for the nights away; without dates they’re counted for 3 nights.'
      : `Clothes are counted for ${plural(nights, 'night')}. Items already on the list aren’t added twice.`),
    Object.entries(TEMPLATES).map(([k, t]) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', name: 'tpl', value: k, checked: suggested.has(k) && !trip.packing.length }),
      h('span', null, h('strong', null, t.label), ` · ${plural(t.items.length, 'item')}`, h('small', { class: 'block muted' }, t.blurb)))),
    mine.length ? h('div', { class: 'set' }, h('h3', null, 'Your templates'),
      mine.map(t => h('div', { class: 'tpl-row' },
        h('label', { class: 'check grow' }, h('input', { type: 'checkbox', name: 'tpl', value: t.id }), h('span', null, h('strong', null, t.name), ` · ${plural(t.items.length, 'item')}`)),
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Delete the ${t.name} template`, title: 'Delete template', onclick: ev => { store.removeTemplate(t.id); ev.currentTarget.closest('.tpl-row').remove(); toast('Template deleted'); } }, icon('trash'))))) : null,
    h('div', { class: 'dlg-actions' },
      trip.packing.length ? button('Save this list as a template', { kind: 'ghost', onclick: () => { close(); saveTemplateDialog(trip); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button('Add items', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Packing templates' });
}

export function saveTemplateDialog(trip) {
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const name = new FormData(form).get('name').trim() || `${KINDS[trip.kind]} list`;
      store.saveTemplate(templateFromList(name, trip.packing));
      close(true);
      toast(`Saved “${name}” as a template`);
    } },
    dialogHead('Save as a template', close),
    h('p', { class: 'muted small pad-x' }, `All ${plural(trip.packing.length, 'item')} on this list, with their quantities, for your next trip.`),
    field('Template name', input('name', `${KINDS[trip.kind]} list`, { autofocus: true, maxlength: 50 })),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }), button('Save template', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Save as a template' });
}

export function packingItemDialog(trip, item) {
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      store.saveItem(trip.id, 'packing', { id: item.id, ...f, qty: Number(f.qty) });
      close(true);
    } },
    dialogHead('Edit item', close),
    field('Item', input('name', item.name, { required: true, autofocus: true, maxlength: 80 })),
    h('div', { class: 'grid2' },
      field('Category', h('select', { name: 'cat' }, CATEGORIES.map(c => h('option', { value: c, selected: c === item.cat }, c)))),
      field('How many', h('input', { type: 'number', name: 'qty', min: 1, max: 99, value: item.qty }))),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }), button('Save', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Edit item' });
}

// ---------- Sharing ----------
export async function shareDialog(trip) {
  let link;
  try {
    const base = location.href.split('#')[0];
    link = `${base}#/import/${await encodeTrip(trip)}`;
  } catch {
    toast('Couldn’t make a link in this browser');
    return;
  }
  return openDialog(close => h('div', { class: 'dlg-body' },
    dialogHead('Share this trip', close, h('span', { class: 'dlg-ico' }, icon('share'))),
    h('p', { class: 'dlg-text' }, 'Send this link to the people going. It holds the whole trip: the itinerary, the packing list, who’s going and the cost split. When they open it they can save it to their own Trip Planner, and send you a new link back after adding their expenses.'),
    h('p', { class: 'muted small' }, 'The trip is packed into the link itself and never sent to a website. Friends’ addresses from Friend Atlas are never included, only travellers’ names.'),
    h('textarea', { class: 'share-link', rows: 3, readonly: true, onfocus: e => e.target.select() }, link),
    link.length > 8000 ? h('p', { class: 'field-hint warn' }, 'This link is very long and some messaging apps may cut it short. Copying the settle-up text is a shorter way to share the costs.') : null,
    h('div', { class: 'dlg-actions' },
      button('Copy settle-up text', { kind: 'ghost', ico: 'copy', onclick: () => copyText(settleText(trip, n => money(n)), 'Settle-up copied') }),
      button('Copy packing list', { kind: 'ghost', ico: 'list', onclick: () => copyText(packingText(trip), 'Packing list copied') }),
      h('span', { class: 'spacer' }),
      navigator.share ? button('Share…', { onclick: () => navigator.share({ title: trip.name, url: link }).catch(() => {}) }) : null,
      button('Copy link', { kind: 'primary', ico: 'copy', onclick: () => copyText(link, 'Link copied') }))),
  { label: 'Share this trip', wide: true });
}

// ---------- Settings ----------
export function settingsDialog() {
  const s = store.state.settings;
  return openDialog(close => {
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
      const file = fileIn.files[0];
      if (!file) return;
      try {
        const n = store.importJSON(await file.text());
        close();
        toast(`Restored ${plural(n, 'trip')}`);
        go('/');
      } catch (err) {
        toast(err.message || 'That file couldn’t be read');
      }
    } });
    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close, h('span', { class: 'dlg-ico' }, icon('gear'))),
      h('div', { class: 'set' },
        h('h3', null, 'Look'),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'),
          h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colours' }, Object.entries(PALETTES).map(([k, p]) => h('button', {
            type: 'button', class: 'swatch', role: 'radio', title: p.label, 'aria-label': p.label, 'aria-checked': String(getPref('palette') === k),
            vars: { '--c': `linear-gradient(135deg, ${p.swatch[0]} 50%, ${p.swatch[1]} 50%)` },
            onclick: e => { setPref('palette', k); for (const b of e.currentTarget.parentElement.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); },
          })))),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
          segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' }))),
      h('div', { class: 'set' },
        h('h3', null, 'Money'),
        field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
          Object.entries(CURRENCIES).map(([code, name]) => h('option', { value: code, selected: code === s.currency }, `${code} · ${name}`))))),
      h('div', { class: 'set' },
        h('h3', null, 'Backup'),
        h('p', { class: 'muted small' }, 'Trips are saved only in this browser. The dhingyTools home page backup includes them too.'),
        h('div', { class: 'row-actions' },
          button('Download a backup', { ico: 'download', onclick: () => { downloadFile(`trip-planner-${today()}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from a file', { ico: 'upload', onclick: () => fileIn.click() }), fileIn),
        h('p', { class: 'field-hint' }, 'Restoring replaces the trips in this browser.')));
  }, { label: 'Settings' });
}
