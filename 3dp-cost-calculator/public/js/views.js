// Pages: the calculator, saved prints, and printers & filaments.
import { store, today, money, go, rerender } from './ctx.js';
import { h, icon, button, linkButton, toast, plural, confirmDialog } from './ui.js';
import { PARTS, costOf, biggestPart, parseDuration, fmtDuration, fmtGrams, pricePerGram, wearPerHour } from './cost.js';
import { printCost } from './store.js';
import { currencySymbol } from './money.js';
import { printerDialog, filamentDialog } from './forms.js';
import { slicerStrip } from './import.js';
import { makeQuote } from './quoteview.js';
import { lineFromJob } from './quote.js';
import { jobOfPrint } from './store.js';
import { sellLink } from '../../../marketplace-pricer/public/js/prefill.js';
import { modLink } from '../../../vehicle-log/public/js/mods.js';

/** Where Marketplace Pricer is, from this page (3dp-cost-calculator/public/). */
const MARKET_URL = '../../marketplace-pricer/public/';
/** Where Vehicle Log is, from this page. */
const VEHICLE_URL = '../../vehicle-log/public/';

/** A print as a car part in Vehicle Log's mods list: one piece, at what it cost to print. */
export function carPartDetails(p, k, currency = '') {
  const mats = [...new Set(p.snapshot.filaments.map(f => f.material))].join(' and ');
  return { name: p.name, kind: 'printed', cost: k.perPiece > 0 ? k.perPiece : null, currency, note: `3D printed${mats ? ` in ${mats}` : ''}.` };
}

/** The details a print starts with in Marketplace Pricer: one piece, never below its cost. */
export function sellDetails(p, k) {
  const each = k.pieces > 1 ? k.pricePerPiece : k.price;
  const cost = k.perPiece;
  const mats = [...new Set(p.snapshot.filaments.map(f => f.material))].join(' and ');
  return {
    name: p.name, category: 'other', condition: 'new',
    price: Math.max(each, cost) > 0 ? Math.ceil(Math.max(each, cost * 1.2)) : null,
    floor: cost > 0 ? Math.ceil(cost) : null,
    description: `3D printed${mats ? ` in ${mats}` : ''}.`,
    from: '3DP Cost Calculator',
  };
}

const S = () => store.state.settings;
const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);
const fmtNum = (n, d = 2) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d });
const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: iso.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
/** Small money amounts (a gram, a kWh) need more than 2 decimals to mean anything. */
const rate = n => (n > 0 && n < 0.1
  ? new Intl.NumberFormat(undefined, { style: 'currency', currency: S().currency, maximumFractionDigits: 3, minimumFractionDigits: 3 }).format(n)
  : money(n));

const dot = colour => h('span', { class: 'fil-dot', vars: { '--c': colour }, 'aria-hidden': 'true' });

// ---------- Calculator ----------

export function calculator() {
  const st = store.state;
  const d = st.draft;
  const editing = d.editingId ? store.print(d.editingId) : null;
  const result = h('div', { class: 'result-host', id: 'result' });
  // On phones the result sits below the form, so a bar at the bottom keeps the total in view.
  const mini = h('a', { class: 'mini-total', href: '#result', onclick: e => { e.preventDefault(); result.scrollIntoView({ behavior: 'smooth' }); } });
  const drawResult = () => {
    result.replaceChildren(resultCard());
    const k = costOf(store.draftJob());
    mini.replaceChildren(...[h('span', { class: 'label' }, 'Cost'), h('strong', { class: 'num' }, money(k.total)),
      k.pieces > 1 ? h('span', { class: 'muted small num' }, `${money(k.perPiece)} each`) : null,
      h('span', { class: 'spacer' }),
      store.state.draft.markup > 0 ? h('span', { class: 'small' }, 'Charge ', h('strong', { class: 'num' }, money(k.price))) : null,
      icon('down2')].filter(Boolean));
  };
  // Typing updates the numbers without redrawing the form (so the caret stays put).
  // Handlers read the latest inputs: typing replaces the draft without redrawing this form.
  const cur = () => store.state.draft;
  const set = (patch, quiet = true) => { store.setDraft(patch, { quiet }); if (quiet) drawResult(); };

  // Printer
  const printerSel = h('select', { 'data-key': 'printer', id: 'printer', onchange: async e => {
    if (e.target.value === '__new') {
      e.target.value = cur().printerId;
      const p = await printerDialog();
      if (p) set({ printerId: p.id }, false);
      return;
    }
    set({ printerId: e.target.value }, false);
  } },
  !st.printers.length ? h('option', { value: '' }, 'No printer yet') : null,
  st.printers.map(p => h('option', { value: p.id, selected: p.id === d.printerId }, p.name)),
  h('option', { value: '__new' }, 'New printer…'));
  const printer = store.printer(d.printerId);
  const printerHint = printer
    ? h('span', { class: 'field-hint' }, `${fmtNum(printer.watts, 1)} W · wear ${rate(wearPerHour(printer))} an hour · `,
      h('button', { type: 'button', class: 'linkish', onclick: () => printerDialog(printer) }, 'Edit'))
    : h('span', { class: 'field-hint' }, 'Pick a printer to count electricity and machine wear.');

  // Filaments
  const filRows = d.items.map((item, i) => {
    const f = store.filament(item.filamentId);
    const sel = h('select', { 'aria-label': `Filament ${i + 1}`, 'data-key': `fil-${i}`, onchange: async e => {
      let id = e.target.value;
      if (id === '__new') {
        e.target.value = item.filamentId;
        const nf = await filamentDialog();
        if (!nf) return;
        id = nf.id;
      }
      set({ items: cur().items.map((x, j) => (j === i ? { ...x, filamentId: id } : x)) }, false);
    } },
    h('option', { value: '' }, 'Pick a filament'),
    st.filaments.map(x => h('option', { value: x.id, selected: x.id === item.filamentId }, `${x.material} · ${x.name}`)),
    h('option', { value: '__new' }, 'New filament…'));
    sel.value = item.filamentId;
    return h('li', { class: 'fil-row' },
      dot(f?.colour || 'transparent'),
      sel,
      h('span', { class: 'unit-in' },
        h('input', { type: 'text', inputmode: 'decimal', 'aria-label': `Grams of filament ${i + 1}`, 'data-key': `grams-${i}`, placeholder: '0', autocomplete: 'off',
          value: item.grams ?? '', oninput: e => set({ items: cur().items.map((x, j) => (j === i ? { ...x, grams: e.target.value } : x)) }) }),
        h('span', { class: 'unit' }, 'g')),
      d.items.length > 1
        ? h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove filament ${i + 1}`, title: 'Remove', onclick: () => set({ items: cur().items.filter((_, j) => j !== i) }, false) }, icon('x'))
        : h('span', { class: 'icon-btn sm', 'aria-hidden': 'true' }));
  });

  // Print time: typed freely, read when it makes sense.
  const timeHint = h('span', { class: 'field-hint' });
  const showTime = text => {
    const m = parseDuration(text);
    timeHint.classList.toggle('warn', !!text && m == null);
    timeHint.textContent = !text ? 'As your slicer shows it: 3h 25m, 3:25 or 205m' : m == null ? 'Try 3h 25m, 3:25 or 205m' : `Reads as ${fmtDuration(m)}`;
  };
  const timeText = d.minutes ? fmtDuration(d.minutes) : '';
  showTime(timeText);
  const labourHint = h('span', { class: 'field-hint' });
  const showLabour = text => {
    const m = parseDuration(text);
    labourHint.classList.toggle('warn', !!text && m == null);
    labourHint.textContent = text && m == null ? 'Try 20m or 1h 15m' : `Removing supports, sanding, packing at ${money(S().labourRate)} an hour`;
  };
  showLabour('');

  const numIn = (key, value, { label, unit, money: isMoney } = {}) => h('span', { class: isMoney ? 'money-in' : 'unit-in' },
    isMoney ? h('span', { class: 'cur' }, currencySymbol(S().currency)) : null,
    h('input', { type: 'text', inputmode: 'decimal', id: key, 'data-key': key, autocomplete: 'off', 'aria-label': label, value: value ?? '', placeholder: '0',
      oninput: e => set({ [key]: e.target.value === '' && (key === 'failRate' || key === 'markup') ? 0 : e.target.value }) }),
    unit ? h('span', { class: 'unit' }, unit) : null);

  const form = h('form', { class: 'card calc-form', onsubmit: e => e.preventDefault(), 'aria-label': 'Your print' },
    slicerStrip(),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'What are you printing?'),
      h('input', { type: 'text', 'data-key': 'name', placeholder: 'e.g. Planter, phone stand', maxlength: 80, value: d.name, autocomplete: 'off', oninput: e => set({ name: e.target.value }) })),
    h('label', { class: 'field', for: 'printer' }, h('span', { class: 'field-label' }, 'Printer'), printerSel, printerHint),
    h('div', { class: 'field' },
      h('span', { class: 'field-label' }, 'Filament used'),
      h('ul', { class: 'fil-rows' }, filRows),
      h('div', { class: 'row-actions' },
        d.items.length < 16 ? button('Add another filament', { kind: 'small ghost', ico: 'plus', onclick: () => set({ items: [...cur().items, { filamentId: st.filaments[0]?.id || '', grams: null }] }, false) }) : null),
      h('span', { class: 'field-hint' }, 'The grams your slicer shows for the whole plate, supports and purge included.')),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Print time'),
        h('input', { type: 'text', 'data-key': 'time', placeholder: 'e.g. 3h 25m', autocomplete: 'off', value: timeText, oninput: e => {
          showTime(e.target.value.trim());
          const m = parseDuration(e.target.value);
          if (m != null || !e.target.value.trim()) set({ minutes: m ?? null });
        } }), timeHint),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Pieces on the plate'),
        h('input', { type: 'number', min: 1, max: 10000, step: 1, 'data-key': 'pieces', value: d.pieces, oninput: e => set({ pieces: e.target.value }) }),
        h('span', { class: 'field-hint' }, 'To get the cost of each one'))),
    h('details', { class: 'more', open: !!(d.labourMinutes || d.extras) || undefined },
      h('summary', null, 'Your time and extra parts'),
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Your time'),
          h('input', { type: 'text', 'data-key': 'labour', placeholder: 'e.g. 20m', autocomplete: 'off', value: d.labourMinutes ? fmtDuration(d.labourMinutes) : '', oninput: e => {
            showLabour(e.target.value.trim());
            const m = parseDuration(e.target.value);
            if (m != null || !e.target.value.trim()) set({ labourMinutes: m ?? 0 });
          } }), labourHint),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Extra parts'), numIn('extras', d.extras || '', { label: 'Extra parts', money: true }),
          h('span', { class: 'field-hint' }, 'Magnets, screws, inserts, packaging')))),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Failed-print buffer'), numIn('failRate', d.failRate, { label: 'Failed-print buffer', unit: '%' }),
        h('span', { class: 'field-hint' }, 'Adds this share of filament, power and wear to cover prints that fail')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Markup'), numIn('markup', d.markup, { label: 'Markup', unit: '%' }),
        h('span', { class: 'field-hint' }, 'For a selling price. 0% if it’s just for you'))));

  drawResult();
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null,
        h('h1', null, editing ? editing.name : 'Cost of a print'),
        h('p', { class: 'muted' }, editing ? `Saved print from ${fmtDate(editing.date)}. Changes here aren’t saved until you press Save changes.` : 'Filament, electricity and machine wear, added up from your slicer’s numbers.'))),
    h('div', { class: 'cols calc' }, form, result),
    mini);
}

/** The right-hand card: the total, what it's made of, and the selling price. */
function resultCard() {
  const st = store.state;
  const d = st.draft;
  const job = store.draftJob();
  const k = costOf(job);
  const editing = d.editingId ? store.print(d.editingId) : null;
  const blank = !k.grams && !k.hours;
  const big = biggestPart(k);
  const ppg = f => rate(pricePerGram(f));

  const details = {
    filament: job.filaments.length === 1 ? `${fmtGrams(k.grams)} × ${ppg(job.filaments[0])}/g` : `${fmtGrams(k.grams)} of ${job.filaments.length} filaments`,
    electricity: job.printer ? `${fmtNum(k.kwh, 2)} kWh × ${rate(job.kwhPrice)}` : 'No printer picked',
    wear: job.printer ? `${fmtNum(k.hours, 2)} h × ${rate(wearPerHour(job.printer))}/h` : 'No printer picked',
    failure: `${fmtNum(d.failRate, 1)}% of the three above`,
    labour: `${fmtDuration(d.labourMinutes)} × ${money(job.labourRate)}/h`,
    extras: 'Parts added after printing',
  };
  const shown = PARTS.filter(p => k.parts[p.key] > 0 || ['filament', 'electricity', 'wear'].includes(p.key));

  const save = async (asNew = false) => {
    if (!d.name.trim()) {
      const box = document.querySelector('[data-key="name"]');
      toast('Give the print a name first');
      box?.focus();
      return;
    }
    const p = store.saveDraftAsPrint({ asNew, date: today() });
    toast(editing && !asNew ? 'Changes saved' : `Saved “${p.name}”`, { action: 'See saved prints', onAction: () => go('/prints') });
  };

  return h('section', { class: 'card result', 'aria-label': 'Cost', 'aria-live': 'polite' },
    h('div', { class: 'result-top' },
      h('span', { class: 'label' }, k.pieces > 1 ? `Cost of the plate (${k.pieces} pieces)` : 'Cost of this print'),
      h('div', { class: 'hero-num num' }, money(k.total)),
      k.pieces > 1 ? h('p', { class: 'per-piece' }, h('strong', { class: 'num' }, money(k.perPiece)), ' a piece') : null,
      blank
        ? h('p', { class: 'muted' }, 'Enter the grams and print time from your slicer to see the cost.')
        : big ? h('p', { class: 'muted small' }, `${big.label} is ${pct(big.value, k.total)}% of the cost.`) : null),
    k.total > 0 ? h('div', { class: 'stackbar', role: 'img', 'aria-label': shown.filter(p => k.parts[p.key] > 0).map(p => `${p.label} ${pct(k.parts[p.key], k.total)}%`).join(', ') },
      PARTS.filter(p => k.parts[p.key] > 0).map(p => h('span', {
        class: `seg-${p.key}`, style: { flexGrow: String(k.parts[p.key]) }, title: `${p.label}: ${money(k.parts[p.key])} (${pct(k.parts[p.key], k.total)}%)`,
      }))) : null,
    h('table', { class: 'parts' },
      h('caption', { class: 'sr' }, 'What the cost is made of'),
      h('tbody', null, shown.map(p => h('tr', null,
        h('th', { scope: 'row' }, h('span', { class: 'part' }, h('span', { class: `key seg-${p.key}`, 'aria-hidden': 'true' }),
          h('span', { class: 'part-name' }, p.label, h('small', { class: 'muted' }, details[p.key])))),
        h('td', { class: 'num muted small' }, k.total > 0 ? `${pct(k.parts[p.key], k.total)}%` : ''),
        h('td', { class: 'num strong' }, money(k.parts[p.key]))))),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), h('td'), h('td', { class: 'num strong' }, money(k.total))))),
    d.markup > 0 ? h('div', { class: 'sell' },
      h('div', null, h('span', { class: 'label' }, `Price to charge (+${fmtNum(d.markup, 1)}%)`),
        h('div', { class: 'sell-num num' }, money(k.price)),
        k.pieces > 1 ? h('span', { class: 'muted small num' }, `${money(k.pricePerPiece)} a piece`) : null),
      h('div', { class: 'profit' }, h('span', { class: 'label' }, 'Profit'), h('div', { class: 'num strong' }, money(k.profit)))) : null,
    h('div', { class: 'row-actions result-actions' },
      button(editing ? 'Save changes' : 'Save print', { kind: 'primary', ico: 'save', onclick: () => save(false), disabled: blank }),
      editing ? button('Save as a new print', { kind: 'small ghost', ico: 'copy', onclick: () => save(true), disabled: blank }) : null,
      button('Customer quote', { kind: 'small ghost', ico: 'file', disabled: blank, title: 'A page with your price for a customer, to print or send', onclick: () => makeQuote([lineFromJob(job)]) })));
}

// ---------- Saved prints ----------

let query = '';
export function prints() {
  const st = store.state;
  const all = [...st.prints].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  if (!all.length) {
    return h('div', { class: 'card welcome' },
      h('span', { class: 'welcome-art' }, icon('spool')),
      h('h1', null, 'No saved prints yet'),
      h('p', { class: 'lead' }, 'Work out a print’s cost in the calculator and press Save print. It’s kept here with its cost as it was that day, so later price changes don’t rewrite your history.'),
      linkButton('Open the calculator', '#/', { kind: 'primary', ico: 'calc' }));
  }
  const q = query.trim().toLowerCase();
  const list = q ? all.filter(p => `${p.name} ${p.note} ${p.snapshot.printer?.name || ''} ${p.snapshot.filaments.map(f => `${f.material} ${f.name}`).join(' ')}`.toLowerCase().includes(q)) : all;
  const costs = new Map(all.map(p => [p.id, printCost(p)]));
  const sum = fn => list.reduce((s, p) => s + fn(costs.get(p.id), p), 0);

  const search = h('label', { class: 'search' }, icon('search'),
    h('span', { class: 'sr' }, 'Search saved prints'),
    h('input', { type: 'search', placeholder: 'Search prints', 'data-key': 'search', value: query, oninput: e => { query = e.target.value; rerender(); } }));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Saved prints'), h('p', { class: 'muted' }, `${plural(all.length, 'print')} saved. Open one to change it or work out a copy.`)),
      h('div', { class: 'row-actions' }, search)),
    h('div', { class: 'card totals' },
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('span', { class: 'label' }, q ? 'Matching prints' : 'Prints'), h('span', { class: 'stat-val num' }, list.length)),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Total cost'), h('span', { class: 'stat-val num' }, money(sum(k => k.total)))),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Filament'), h('span', { class: 'stat-val num' }, fmtGrams(sum(k => k.grams)))),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Printing'), h('span', { class: 'stat-val num' }, fmtDuration(sum((k, p) => p.minutes || 0)))))),
    h('section', { class: 'card' },
      list.length ? h('ul', { class: 'print-rows' }, list.map(p => printRow(p, costs.get(p.id))))
        : h('p', { class: 'empty' }, `No saved prints match “${query}”.`)));
}

function printRow(p, k) {
  const open = copy => { store.openPrint(p.id, { copy }); go('/'); };
  const meta = [fmtDate(p.date), p.snapshot.printer?.name, fmtGrams(k.grams), p.minutes ? fmtDuration(p.minutes) : null, k.pieces > 1 ? plural(k.pieces, 'piece') : null].filter(Boolean).join(' · ');
  return h('li', { class: 'print-row' },
    h('span', { class: 'dots', 'aria-hidden': 'true' }, p.snapshot.filaments.slice(0, 4).map(f => dot(f.colour))),
    h('div', { class: 'print-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => open(false) }, p.name),
      h('span', { class: 'muted small' }, meta)),
    h('div', { class: 'print-amt' },
      h('span', { class: 'num strong' }, money(k.total)),
      h('span', { class: 'muted small num' }, k.pieces > 1 ? `${money(k.perPiece)} each` : p.markup > 0 ? `sell ${money(k.price)}` : '')),
    h('div', { class: 'print-acts' },
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Open in the calculator', 'aria-label': `Open ${p.name}`, onclick: () => open(false) }, icon('edit')),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Customer quote', 'aria-label': `Quote for ${p.name}`, onclick: () => makeQuote([lineFromJob(jobOfPrint(p))]) }, icon('file')),
      h('a', { class: 'icon-btn sm', href: sellLink(MARKET_URL, sellDetails(p, k)), target: '_blank', rel: 'noopener', title: 'Sell it: add it to Marketplace Pricer', 'aria-label': `Sell ${p.name} in Marketplace Pricer` }, icon('tag')),
      h('a', { class: 'icon-btn sm', href: modLink(VEHICLE_URL, carPartDetails(p, k, S().currency)), target: '_blank', rel: 'noopener', title: 'Car part: add it to a car’s mods in Vehicle Log', 'aria-label': `Add ${p.name} to a car in Vehicle Log` }, icon('car')),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Copy into the calculator as a new print', 'aria-label': `Copy ${p.name}`, onclick: () => open(true) }, icon('copy')),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Delete', 'aria-label': `Delete ${p.name}`, onclick: () => {
        const undo = store.removePrint(p.id);
        if (undo) toast(`Deleted “${p.name}”`, { action: 'Undo', onAction: () => store.restorePrint(undo) });
      } }, icon('trash'))));
}

// ---------- Printers and filaments ----------

export function gear() {
  const st = store.state;
  const moveBtns = (key, list, x, i) => h('span', { class: 'move' },
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${x.name} up`, title: 'Move up', disabled: i === 0, onclick: () => store.move(key, x.id, -1) }, icon('up2')),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${x.name} down`, title: 'Move down', disabled: i === list.length - 1, onclick: () => store.move(key, x.id, 1) }, icon('down2')));
  const del = (label, remove, restore) => h('button', { type: 'button', class: 'icon-btn sm', title: 'Delete', 'aria-label': `Delete ${label}`, onclick: async () => {
    const used = st.prints.length ? ' Saved prints keep the numbers they were saved with.' : '';
    if (!(await confirmDialog(`Delete ${label}?${used}`, { title: 'Delete it?', ok: 'Delete' }))) return;
    const undo = remove();
    if (undo) toast(`Deleted ${label}`, { action: 'Undo', onAction: () => restore(undo) });
  } }, icon('trash'));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Printers & filaments'),
        h('p', { class: 'muted' }, 'Enter them once and pick them in the calculator. Changes apply to new calculations; saved prints keep their numbers.'))),
    h('div', { class: 'cols even' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('printer'), 'Printers'), h('span', { class: 'spacer' }),
          button('Add printer', { kind: 'small', ico: 'plus', onclick: () => printerDialog() })),
        st.printers.length ? h('ul', { class: 'gear-rows' }, st.printers.map((p, i) => h('li', { class: 'gear-row' },
          h('span', { class: 'gear-ico' }, icon('printer')),
          h('div', { class: 'gear-main' },
            h('button', { type: 'button', class: 'name-link', onclick: () => printerDialog(p) }, p.name),
            h('span', { class: 'muted small' }, `${fmtNum(p.watts, 1)} W · ${money(p.price, { round: true })} over ${fmtNum(p.lifeHours, 0)} h`),
            h('span', { class: 'small' }, `Wear ${rate(wearPerHour(p))} an hour · power ${rate((p.watts / 1000) * S().kwhPrice)} an hour`)),
          moveBtns('printers', st.printers, p, i),
          del(p.name, () => store.removePrinter(p.id), u => store.restorePrinter(u)))))
          : h('p', { class: 'empty' }, 'No printers yet. Add one to count electricity and wear.')),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('spool'), 'Filaments'), h('span', { class: 'spacer' }),
          button('Add filament', { kind: 'small', ico: 'plus', onclick: () => filamentDialog() })),
        st.filaments.length ? h('ul', { class: 'gear-rows' }, st.filaments.map((f, i) => h('li', { class: 'gear-row' },
          h('span', { class: 'gear-ico' }, dot(f.colour)),
          h('div', { class: 'gear-main' },
            h('button', { type: 'button', class: 'name-link', onclick: () => filamentDialog(f) }, `${f.material} · ${f.name}`),
            h('span', { class: 'muted small' }, `${money(f.spoolPrice)} for ${fmtGrams(f.spoolGrams)}`),
            h('span', { class: 'small' }, `${rate(pricePerGram(f))} a gram · ${money(pricePerGram(f) * 1000)} a kilo`)),
          moveBtns('filaments', st.filaments, f, i),
          del(`${f.material} ${f.name}`, () => store.removeFilament(f.id), u => store.restoreFilament(u)))))
          : h('p', { class: 'empty' }, 'No filaments yet.'))),
    h('section', { class: 'card tips-card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('sparkle'), 'Getting the numbers right')),
      h('ul', { class: 'tips' },
        h('li', null, icon('bolt'), h('span', null, h('strong', null, 'Power: '), 'use what the printer draws while printing, not the power supply’s rating. A smart plug with energy monitoring shows it. Open printers with a heated bed often average 90–150 W; enclosed ones more.')),
        h('li', null, icon('clock'), h('span', null, h('strong', null, 'Life: '), 'the hours you expect before the printer is worn out or replaced. 3,000–5,000 h is a cautious guess for a hobby printer, more for a well-kept one.')),
        h('li', null, icon('repeat'), h('span', null, h('strong', null, 'Upkeep: '), 'what you spend a year on nozzles, belts, build plates and fans, divided by the hours you print a year. $50 over 1,000 h is $0.05 an hour.')),
        h('li', null, icon('spool'), h('span', null, h('strong', null, 'Spool weight: '), 'the filament alone, without the spool. Most are 1,000 g; some are 750 g, 500 g or 250 g.')))));
}
