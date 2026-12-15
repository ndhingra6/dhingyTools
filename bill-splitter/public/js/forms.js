// Dialogs: add menu, bills (including split by item), IOUs, payments,
// people, groups, Friend Atlas and settings.
import { store, money, nameOf, today, go, ME } from './ctx.js';
import { h, icon, button, toast, openDialog, dialogHead, confirmDialog, field, segmented, downloadFile } from './ui.js';
import { MODES, toCents, centsToInput, computeShares, parseReceipt } from './split.js';
import { balanceWith } from './ledger.js';
import { METHOD_NAMES } from './text.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { readAtlas } from './atlas.js';

const S = () => store.state.settings;
const first = name => String(name).split(/\s+/)[0];

function moneyBox(value, oninput, { placeholder = '0.00', label, neg = false } = {}) {
  return h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(S().currency)),
    h('input', { type: 'text', inputmode: neg ? 'text' : 'decimal', value, placeholder, 'aria-label': label, autocomplete: 'off', oninput: e => oninput(e.target.value) }));
}

/** Me first, then active people, plus anyone in `keep` (e.g. archived but in this entry). */
function everyone(keep = []) {
  const ids = [ME, ...store.state.people.filter(p => !p.archived).map(p => p.id)];
  for (const k of keep) if (!ids.includes(k) && (k === ME || store.person(k))) ids.push(k);
  return ids;
}
function whoSelect(value, onchange, { label, me = 'You', keep = [] } = {}) {
  return h('select', { 'aria-label': label, onchange: e => onchange(e.target.value) },
    everyone([value, ...keep]).map(id => h('option', { value: id, selected: id === value }, id === ME ? me : nameOf(id))));
}
const errorLine = () => h('p', { class: 'field-hint warn', role: 'alert' });

/** Ask for a first friend when there is no one to pick yet. */
async function needPeople() {
  if (store.state.people.some(p => !p.archived)) return true;
  toast('Add a friend first');
  const p = await personDialog();
  return !!p;
}

// ---------- Add ----------
export function addMenu() {
  return openDialog(close => {
    const opt = (ico, title, sub, fn) => h('button', { type: 'button', class: 'add-opt', onclick: () => { close(); fn(); } },
      h('span', { class: 'dlg-ico' }, icon(ico)), h('span', { class: 'grow' }, h('span', { class: 'strong' }, title), h('span', { class: 'muted small' }, sub)));
    return h('div', { class: 'dlg-body' },
      dialogHead('Add', close),
      h('div', { class: 'stack-sm' },
        opt('receipt', 'Split a bill', 'Dinner, rent, a trip: equally, by exact amounts or by shares', () => expenseDialog()),
        opt('cart', 'Costco run', 'Item by item, each person ticks what they share; tax split to match', () => expenseDialog(null, { mode: 'items', title: 'Costco run' })),
        opt('hand', 'IOU', 'Someone owes you, or you owe them, a set amount', () => iouDialog()),
        opt('swap', 'Record a payment', 'Someone paid someone back (Venmo, cash ...)', () => paymentDialog()),
        opt('user', 'Person', 'Add a friend to share bills with', () => personDialog())));
  }, { label: 'Add' });
}

export function editEntry(e) {
  if (e.type === 'payment') return paymentDialog(e);
  if (e.type === 'iou') return iouDialog(e);
  return expenseDialog(e);
}

// ---------- Bill ----------
export async function expenseDialog(entry, preset = {}) {
  if (!entry && !(await needPeople())) return;
  const e = entry || {};
  const inEntry = entry ? e.participants.map(p => p.who) : [];
  const st = {
    title: e.title ?? preset.title ?? '',
    date: e.date || today(),
    payer: e.payer || ME,
    mode: e.mode || preset.mode || 'equal',
    total: e.totalCents ? centsToInput(e.totalCents) : '',
    tax: e.taxCents ? centsToInput(e.taxCents) : '',
    tip: e.tipCents ? centsToInput(e.tipCents) : '',
    note: e.note || '',
    sel: new Set(entry ? inEntry : [ME, ...(preset.with || [])]),
    exact: new Map(e.mode === 'exact' ? e.participants.map(p => [p.who, centsToInput(p.cents)]) : []),
    weight: new Map(e.mode === 'shares' ? e.participants.map(p => [p.who, String(p.weight)]) : []),
    items: (e.items || []).map(it => ({ id: it.id, name: it.name, price: centsToInput(it.cents), who: new Set(it.who) })),
  };
  const all = () => everyone([...inEntry, e.payer].filter(Boolean));
  const chosen = () => all().filter(w => st.sel.has(w));
  const newItem = () => ({ id: '', name: '', price: '', who: new Set(chosen()) });
  if (st.mode === 'items' && !st.items.length) st.items.push(newItem());

  const draft = () => {
    const order = chosen();
    const weight = w => {
      const raw = (st.weight.get(w) ?? '').trim();
      if (raw === '') return 1;
      const n = Number(raw.replace(',', '.'));
      return Number.isFinite(n) && n >= 0 ? n : 1;
    };
    return {
      ...(entry ? { id: e.id } : {}), type: 'expense', title: st.title.trim(), date: st.date, payer: st.payer, mode: st.mode, note: st.note.trim(),
      totalCents: Math.max(0, toCents(st.total) || 0),
      taxCents: Math.max(0, toCents(st.tax) || 0),
      tipCents: Math.max(0, toCents(st.tip) || 0),
      participants: order.map(w => ({ who: w, cents: Math.max(0, toCents(st.exact.get(w)) || 0), weight: weight(w) })),
      items: st.items.filter(it => it.name.trim() || it.price.trim()).map(it => ({ id: it.id, name: it.name.trim() || 'Item', cents: toCents(it.price) || 0, who: order.filter(w => it.who.has(w)) })),
    };
  };

  return openDialog(close => {
    const err = errorLine();
    const peopleHost = h('div', { class: 'chips' });
    const modeHost = h('div');
    const preview = h('div', { class: 'split-preview', 'aria-live': 'polite' });

    const drawPreview = () => {
      const d = draft();
      const r = computeShares(d);
      const payerName = d.payer === ME ? 'you' : first(nameOf(d.payer));
      const rows = d.participants.map(p => {
        const c = r.shares.get(p.who) || 0;
        return h('li', null, h('span', null, nameOf(p.who)), h('span', { class: 'num strong' }, money(c)),
          h('span', { class: 'muted small' }, p.who === d.payer ? 'paid' : c > 0 ? `owes ${payerName}` : ''));
      });
      preview.replaceChildren(...[
        h('div', { class: 'preview-head' }, h('span', { class: 'label' }, 'Total'), h('span', { class: 'num strong' }, money(r.total)),
          d.mode === 'items' && r.extra ? h('span', { class: 'muted small' }, `${money(r.subtotal)} + ${money(r.extra)} tax${d.tipCents ? ' and tip' : ''}`) : null),
        rows.length ? h('ul', { class: 'share-list' }, rows) : h('p', { class: 'muted small' }, 'Pick who’s in.'),
        r.unassigned ? h('p', { class: 'field-hint warn' }, `${money(Math.abs(r.unassigned))} isn’t split to anyone yet${d.mode === 'items' ? ': tick who shares each item' : ''}.`) : null].filter(Boolean));
    };

    const drawPeople = () => {
      const groups = store.state.groups.filter(g => g.members.length);
      peopleHost.replaceChildren(
        ...groups.map(g => h('button', { type: 'button', class: 'chip group', title: `Pick ${g.name}`, onclick: () => { st.sel = new Set(g.members); redraw(); } }, icon('users'), g.name)),
        ...all().map(w => h('button', {
          type: 'button', class: 'chip', 'aria-pressed': String(st.sel.has(w)),
          onclick: () => { if (st.sel.has(w)) st.sel.delete(w); else { st.sel.add(w); for (const it of st.items) if (!it.name && !it.price) it.who.add(w); } redraw(); },
        }, nameOf(w))),
        h('button', { type: 'button', class: 'chip add', onclick: async () => { const p = await personDialog(); if (p) { st.sel.add(p.id); redraw(); } } }, icon('plus'), 'New'));
    };

    const itemRow = it => {
      const chips = h('div', { class: 'chips tight' });
      const drawChips = () => chips.replaceChildren(...chosen().map(w => h('button', {
        type: 'button', class: 'chip small', 'aria-pressed': String(it.who.has(w)), title: `${nameOf(w)} shares this`,
        onclick: () => { if (it.who.has(w)) it.who.delete(w); else it.who.add(w); drawChips(); drawPreview(); },
      }, first(nameOf(w)))),
      h('button', { type: 'button', class: 'chip small ghost', title: 'Everyone shares this', onclick: () => { it.who = new Set(chosen()); drawChips(); drawPreview(); } }, 'All'));
      drawChips();
      return h('li', { class: 'item-row' },
        h('input', { type: 'text', value: it.name, placeholder: 'Item', 'aria-label': 'Item', oninput: ev => { it.name = ev.target.value; drawPreview(); } }),
        moneyBox(it.price, v => { it.price = v; drawPreview(); }, { label: 'Price', neg: true }),
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Remove item', title: 'Remove', onclick: () => { st.items = st.items.filter(x => x !== it); drawMode(); drawPreview(); } }, icon('x')),
        chips);
    };

    const drawMode = () => {
      const totalField = field(st.mode === 'equal' ? 'Total, with tax and tip' : 'Total, with tax and tip', moneyBox(st.total, v => { st.total = v; drawPreview(); }, { label: 'Total' }));
      if (st.mode === 'equal') modeHost.replaceChildren(totalField);
      else if (st.mode === 'shares') {
        modeHost.replaceChildren(totalField, h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Shares'),
          h('ul', { class: 'per-person' }, chosen().map(w => h('li', null, h('span', null, nameOf(w)),
            h('input', { type: 'text', inputmode: 'decimal', class: 'num', value: st.weight.get(w) ?? '1', 'aria-label': `${nameOf(w)}'s shares`, oninput: ev => { st.weight.set(w, ev.target.value); drawPreview(); } })))),
          h('span', { class: 'field-hint' }, 'Someone with 2 shares pays twice as much as someone with 1. Use 0 to leave them out.')));
      } else if (st.mode === 'exact') {
        modeHost.replaceChildren(h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Each person’s amount'),
          h('ul', { class: 'per-person' }, chosen().map(w => h('li', null, h('span', null, nameOf(w)),
            moneyBox(st.exact.get(w) ?? '', v => { st.exact.set(w, v); drawPreview(); }, { label: `${nameOf(w)}'s amount` })))),
          h('span', { class: 'field-hint' }, 'The total is what these add up to.')));
      } else {
        const paste = h('textarea', { rows: 5, placeholder: 'E 1234567 KS WATER 4.99 A\n512515 COFFEE 19.99 N\n340212 / 512515 3.00-\nTAX 1.65' });
        modeHost.replaceChildren(
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Items'),
            h('ul', { class: 'items' }, st.items.map(itemRow)),
            h('div', { class: 'row-actions' },
              button('Item', { kind: 'small', ico: 'plus', onclick: () => { st.items.push(newItem()); drawMode(); modeHost.querySelector('.item-row:last-child input')?.focus(); } })),
            h('span', { class: 'field-hint' }, 'Tick who shares each item. A coupon or instant saving is a negative price, like -3.00.')),
          h('details', { class: 'more' }, h('summary', null, 'Paste a receipt'),
            h('p', { class: 'muted small pad-x' }, 'Type or paste the receipt’s lines. Each line ending in a price becomes an item; TAX fills in the tax.'),
            paste,
            h('div', { class: 'row-actions top-gap' }, button('Add these items', { kind: 'small', ico: 'plus', onclick: () => {
              const r = parseReceipt(paste.value);
              if (!r.items.length && r.taxCents == null) { toast('No prices found in that text'); return; }
              st.items = st.items.filter(it => it.name.trim() || it.price.trim());
              for (const it of r.items) st.items.push({ id: '', name: it.name, price: centsToInput(it.cents), who: new Set(chosen()) });
              if (r.taxCents != null && !st.tax) st.tax = centsToInput(r.taxCents);
              toast(`Added ${r.items.length} item${r.items.length === 1 ? '' : 's'}${r.taxCents != null ? ' and the tax' : ''}`);
              drawMode(); drawPreview();
            } }))),
          h('div', { class: 'grid2 tight top-gap' },
            field('Tax', moneyBox(st.tax, v => { st.tax = v; drawPreview(); }, { label: 'Tax' })),
            field('Tip', moneyBox(st.tip, v => { st.tip = v; drawPreview(); }, { label: 'Tip' }))));
      }
    };
    const redraw = () => { drawPeople(); drawMode(); drawPreview(); };
    redraw();

    const save = ev => {
      ev.preventDefault();
      const d = draft();
      const r = computeShares(d);
      if (!d.participants.length) { err.textContent = 'Pick who’s in.'; return; }
      if (d.mode === 'items' && !d.items.length) { err.textContent = 'Add at least one item.'; return; }
      if (r.total <= 0) { err.textContent = d.mode === 'exact' ? 'Enter each person’s amount.' : 'Enter the total.'; return; }
      if (r.unassigned) { err.textContent = d.mode === 'items' ? 'Every item needs at least one person ticked.' : 'Some of the total isn’t split to anyone: check the shares.'; return; }
      if (![...r.shares].some(([w, c]) => w !== d.payer && c > 0)) { err.textContent = `Nobody owes ${nameOf(d.payer, 'you')} anything: add someone besides who paid.`; return; }
      const saved = store.saveEntry(d);
      close(saved);
      toast(entry ? 'Bill updated' : `Added ${saved.title || 'the bill'}`);
    };

    return h('form', { class: 'dlg-body', onsubmit: save },
      dialogHead(entry ? 'Edit bill' : st.mode === 'items' ? 'Split by item' : 'Split a bill', close, h('span', { class: 'dlg-ico' }, icon(st.mode === 'items' ? 'cart' : 'receipt'))),
      h('div', { class: 'grid2' },
        field('What for', h('input', { type: 'text', value: st.title, placeholder: st.mode === 'items' ? 'Costco run' : 'Dinner at Bazbeaux', maxlength: 80, autofocus: !entry, oninput: ev => { st.title = ev.target.value; } })),
        field('Date', h('input', { type: 'date', value: st.date, required: true, oninput: ev => { st.date = ev.target.value; } }))),
      field('Paid by', whoSelect(st.payer, v => { st.payer = v; drawPreview(); }, { label: 'Paid by', keep: [e.payer].filter(Boolean) })),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Who’s in'), peopleHost),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Split'),
        segmented(Object.entries(MODES), st.mode, v => { st.mode = v; if (v === 'items' && !st.items.length) st.items.push(newItem()); drawMode(); drawPreview(); }, { label: 'Split', small: true })),
      modeHost,
      preview,
      field('Note', h('input', { type: 'text', value: st.note, maxlength: 500, placeholder: 'Optional', oninput: ev => { st.note = ev.target.value; } })),
      err,
      h('div', { class: 'dlg-actions' },
        entry ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { const undo = store.removeEntry(e.id); close(); toast('Bill deleted', { action: 'Undo', onAction: () => store.restoreEntry(undo) }); } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(entry ? 'Save' : 'Add bill', { kind: 'primary', type: 'submit' })));
  }, { wide: true, label: entry ? 'Edit bill' : 'Split a bill' });
}

// ---------- IOU ----------
export async function iouDialog(entry, preset = {}) {
  if (!entry && !(await needPeople())) return;
  const e = entry || {};
  const st = {
    person: e.person || preset.person || store.state.people.find(p => !p.archived)?.id || '',
    direction: e.direction || preset.direction || 'owesMe',
    amount: e.cents ? centsToInput(e.cents) : '',
    title: e.title || '', date: e.date || today(), note: e.note || '',
  };
  return openDialog(close => {
    const err = errorLine();
    const say = h('p', { class: 'preview' });
    const draw = () => {
      const c = toCents(st.amount) || 0;
      const n = st.person ? nameOf(st.person) : 'They';
      say.textContent = st.direction === 'owesMe' ? `${n} owes you ${money(c)}${st.title ? ` for ${st.title}` : ''}.` : `You owe ${n} ${money(c)}${st.title ? ` for ${st.title}` : ''}.`;
    };
    draw();
    return h('form', { class: 'dlg-body', onsubmit: ev => {
      ev.preventDefault();
      const c = toCents(st.amount);
      if (!st.person) { err.textContent = 'Pick who.'; return; }
      if (!c || c <= 0) { err.textContent = 'Enter an amount.'; return; }
      store.saveEntry({ ...(entry ? { id: e.id } : {}), type: 'iou', person: st.person, direction: st.direction, cents: c, title: st.title.trim(), date: st.date, note: st.note.trim() });
      close(true);
      toast(entry ? 'IOU updated' : 'IOU added');
    } },
    dialogHead(entry ? 'Edit IOU' : 'IOU', close, h('span', { class: 'dlg-ico' }, icon('hand'))),
    h('div', { class: 'grid2' },
      field('Who', h('select', { 'aria-label': 'Who', onchange: ev => { st.person = ev.target.value; draw(); } },
        everyone([e.person].filter(Boolean)).filter(id => id !== ME).map(id => h('option', { value: id, selected: id === st.person }, nameOf(id))))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which way'),
        segmented([['owesMe', 'They owe me'], ['iOwe', 'I owe them']], st.direction, v => { st.direction = v; draw(); }, { label: 'Which way', small: true }))),
    h('div', { class: 'grid2' },
      field('Amount', moneyBox(st.amount, v => { st.amount = v; draw(); }, { label: 'Amount' })),
      field('Date', h('input', { type: 'date', value: st.date, required: true, oninput: ev => { st.date = ev.target.value; } }))),
    field('What for', h('input', { type: 'text', value: st.title, maxlength: 80, placeholder: 'Movie tickets', autofocus: !entry, oninput: ev => { st.title = ev.target.value; draw(); } })),
    say,
    field('Note', h('input', { type: 'text', value: st.note, maxlength: 500, placeholder: 'Optional', oninput: ev => { st.note = ev.target.value; } })),
    err,
    h('div', { class: 'dlg-actions' },
      entry ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { const undo = store.removeEntry(e.id); close(); toast('IOU deleted', { action: 'Undo', onAction: () => store.restoreEntry(undo) }); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(entry ? 'Save' : 'Add IOU', { kind: 'primary', type: 'submit' })));
  }, { label: 'IOU' });
}

// ---------- Payment ----------
export async function paymentDialog(entry, preset = {}) {
  if (!entry && !(await needPeople())) return;
  const e = entry || {};
  const firstPerson = store.state.people.find(p => !p.archived)?.id || ME;
  const st = {
    from: e.from || preset.from || firstPerson,
    to: e.to || preset.to || ME,
    amount: e.cents ? centsToInput(e.cents) : preset.cents ? centsToInput(preset.cents) : '',
    method: e.method || 'venmo', date: e.date || today(), note: e.note || '', title: e.title || '',
  };
  return openDialog(close => {
    const err = errorLine();
    const say = h('p', { class: 'preview' });
    const draw = () => {
      const c = toCents(st.amount) || 0;
      if (st.from === st.to) { say.textContent = 'Pick two different people.'; return; }
      const other = st.from === ME ? st.to : st.to === ME ? st.from : null;
      let after = '';
      if (other) {
        const rest = store.state.entries.filter(x => x.id !== e.id);
        const b = balanceWith(rest, other) + (st.from === other ? -c : c);
        after = ` Afterwards: ${!b ? 'you’re square' : b > 0 ? `${nameOf(other)} owes you ${money(b)}` : `you owe ${nameOf(other)} ${money(-b)}`}.`;
      }
      say.textContent = `${nameOf(st.from)} paid ${nameOf(st.to, 'you')} ${money(c)}.${after}`;
    };
    draw();
    return h('form', { class: 'dlg-body', onsubmit: ev => {
      ev.preventDefault();
      const c = toCents(st.amount);
      if (st.from === st.to) { err.textContent = 'Pick two different people.'; return; }
      if (!c || c <= 0) { err.textContent = 'Enter an amount.'; return; }
      store.saveEntry({ ...(entry ? { id: e.id } : {}), type: 'payment', from: st.from, to: st.to, cents: c, method: st.method, date: st.date, note: st.note.trim(), title: st.title.trim() });
      close(true);
      toast(entry ? 'Payment updated' : 'Payment recorded');
    } },
    dialogHead(entry ? 'Edit payment' : 'Record a payment', close, h('span', { class: 'dlg-ico' }, icon('swap'))),
    h('p', { class: 'muted small pad-x' }, 'For money that already changed hands. Nothing is sent from here.'),
    h('div', { class: 'grid2' },
      field('Who paid', whoSelect(st.from, v => { st.from = v; draw(); }, { label: 'Who paid', keep: [e.from].filter(Boolean) })),
      field('Paid to', whoSelect(st.to, v => { st.to = v; draw(); }, { label: 'Paid to', keep: [e.to].filter(Boolean) }))),
    h('div', { class: 'grid2' },
      field('Amount', moneyBox(st.amount, v => { st.amount = v; draw(); }, { label: 'Amount' })),
      field('Date', h('input', { type: 'date', value: st.date, required: true, oninput: ev => { st.date = ev.target.value; } }))),
    field('How', h('select', { onchange: ev => { st.method = ev.target.value; } }, Object.entries(METHOD_NAMES).map(([k, v]) => h('option', { value: k, selected: k === st.method }, v)))),
    say,
    field('Note', h('input', { type: 'text', value: st.note, maxlength: 500, placeholder: 'Optional', oninput: ev => { st.note = ev.target.value; } })),
    err,
    h('div', { class: 'dlg-actions' },
      entry ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { const undo = store.removeEntry(e.id); close(); toast('Payment deleted', { action: 'Undo', onAction: () => store.restoreEntry(undo) }); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(entry ? 'Save' : 'Record payment', { kind: 'primary', type: 'submit' })));
  }, { label: 'Record a payment' });
}

// ---------- People and groups ----------
/** Resolves with the saved person, or undefined. */
export function personDialog(p) {
  const st = { name: p?.name || '', venmo: p?.venmo || '', note: p?.note || '', archived: !!p?.archived };
  return openDialog(close => {
    const err = errorLine();
    const used = p ? store.isUsed(p.id) : false;
    return h('form', { class: 'dlg-body', onsubmit: ev => {
      ev.preventDefault();
      if (!st.name.trim()) { err.textContent = 'Enter a name.'; return; }
      const saved = store.savePerson({ ...(p ? { id: p.id } : {}), name: st.name, venmo: st.venmo, note: st.note, archived: st.archived });
      close(saved);
      toast(p ? 'Saved' : `Added ${saved.name}`);
    } },
    dialogHead(p ? `Edit ${p.name}` : 'Add a person', close, h('span', { class: 'dlg-ico' }, icon('user'))),
    field('Name', h('input', { type: 'text', value: st.name, maxlength: 80, required: true, autofocus: true, oninput: ev => { st.name = ev.target.value; } })),
    field('Venmo username', h('span', { class: 'at-in' }, h('span', { class: 'cur' }, '@'), h('input', { type: 'text', value: st.venmo, maxlength: 40, placeholder: 'optional', autocomplete: 'off', oninput: ev => { st.venmo = ev.target.value; } })),
      'Goes in the message so you both know where to send it.'),
    field('Note', h('input', { type: 'text', value: st.note, maxlength: 300, placeholder: 'Optional', oninput: ev => { st.note = ev.target.value; } })),
    p ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.archived, onchange: ev => { st.archived = ev.target.checked; } }),
      h('span', null, 'Put aside', h('small', { class: 'block muted' }, 'Hidden from pickers; their history and balance stay.'))) : null,
    err,
    h('div', { class: 'dlg-actions' },
      p && !used ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
        if (!(await confirmDialog(`Remove ${p.name}?`, { title: 'Delete person' }))) return;
        store.removePerson(p.id); close(); go('/people'); toast(`Removed ${p.name}`);
      } }) : p ? h('span', { class: 'muted small' }, 'In your ledger, so they can be put aside but not deleted.') : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(p ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
  }, { label: 'Person' });
}

export function groupDialog(g) {
  const st = { name: g?.name || '', members: new Set(g?.members || [ME]) };
  return openDialog(close => {
    const err = errorLine();
    const chips = h('div', { class: 'chips' });
    const draw = () => chips.replaceChildren(...everyone(g?.members || []).map(w => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(st.members.has(w)),
      onclick: () => { if (st.members.has(w)) st.members.delete(w); else st.members.add(w); draw(); },
    }, nameOf(w))));
    draw();
    return h('form', { class: 'dlg-body', onsubmit: ev => {
      ev.preventDefault();
      if (!st.name.trim()) { err.textContent = 'Name the group.'; return; }
      store.saveGroup({ ...(g ? { id: g.id } : {}), name: st.name, members: everyone(g?.members || []).filter(w => st.members.has(w)) });
      close(true);
      toast(g ? 'Group saved' : 'Group added');
    } },
    dialogHead(g ? 'Edit group' : 'New group', close, h('span', { class: 'dlg-ico' }, icon('users'))),
    field('Name', h('input', { type: 'text', value: st.name, maxlength: 60, placeholder: 'Costco crew', required: true, autofocus: true, oninput: ev => { st.name = ev.target.value; } })),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Who’s in it'), chips),
    err,
    h('div', { class: 'dlg-actions' },
      g ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { store.removeGroup(g.id); close(); toast('Group deleted'); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(g ? 'Save' : 'Add group', { kind: 'primary', type: 'submit' })));
  }, { label: 'Group' });
}

export function atlasDialog() {
  const linked = new Set(store.state.people.map(p => p.atlasId).filter(Boolean));
  const names = new Set(store.state.people.map(p => p.name.toLowerCase()));
  const friends = readAtlas().filter(f => !linked.has(f.id));
  const pick = new Set(friends.filter(f => !names.has(f.name.toLowerCase())).map(f => f.id));
  return openDialog(close => h('form', { class: 'dlg-body', onsubmit: ev => {
    ev.preventDefault();
    const n = store.addFromAtlas(friends.filter(f => pick.has(f.id)));
    close(true);
    toast(n ? `Added ${n} friend${n === 1 ? '' : 's'} from Friend Atlas` : 'Linked with Friend Atlas');
  } },
  dialogHead('From Friend Atlas', close, h('span', { class: 'dlg-ico' }, icon('users'))),
  friends.length
    ? [h('p', { class: 'muted small pad-x' }, 'Pick who to add. Friend Atlas isn’t changed. Someone with the same name here is linked instead of added twice.'),
      h('div', { class: 'check-grid' }, friends.map(f => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: pick.has(f.id), onchange: ev => { if (ev.target.checked) pick.add(f.id); else pick.delete(f.id); } }),
        h('span', null, f.name, names.has(f.name.toLowerCase()) ? h('small', { class: 'block muted' }, 'Already here; ticking links them') : null))))]
    : h('p', { class: 'muted' }, 'Everyone in Friend Atlas is already here.'),
  h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }),
    friends.length ? button('Add', { kind: 'primary', type: 'submit' }) : null)), { label: 'From Friend Atlas' });
}

// ---------- Settings ----------
export function settingsDialog() {
  return openDialog(close => {
    const st = S();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async ev => {
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      try {
        const t = await file.text();
        if (!(await confirmDialog('Restoring replaces the people and ledger in this browser with the ones in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
        const n = store.importJSON(t);
        close();
        toast(`Restored ${n} entr${n === 1 ? 'y' : 'ies'}`);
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
    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close),
      h('section', { class: 'set' },
        h('h3', null, icon('user'), 'You'),
        h('div', { class: 'grid2' },
          field('Your name', h('input', { type: 'text', value: st.myName, maxlength: 40, placeholder: 'Nikhil', onchange: ev => store.setSettings({ myName: ev.target.value }) }), 'Used in summaries for the group chat.'),
          field('Your Venmo username', h('span', { class: 'at-in' }, h('span', { class: 'cur' }, '@'), h('input', { type: 'text', value: st.myVenmo, maxlength: 40, placeholder: 'optional', autocomplete: 'off', onchange: ev => store.setSettings({ myVenmo: ev.target.value }) })), 'Added to “you owe me” messages.')),
        field('Currency', h('select', { onchange: ev => store.setSettings({ currency: ev.target.value }) },
          Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`))))),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('save'), 'Backup'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only. Download a backup now and then, or to move to another device. The home page’s Backup button includes Bill Splitter too.'),
        h('div', { class: 'row-actions' },
          button('Download a backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`bill-splitter-${today()}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }), fileIn),
        h('div', { class: 'danger-zone' },
          button('Clear the ledger', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (!(await confirmDialog('This removes every person, group, bill, IOU and payment in this browser. Download a backup first if you might want them.', { title: 'Clear everything?', ok: 'Clear' }))) return;
            store.clear(); close(); toast('Cleared');
          } }))));
  }, { label: 'Settings' });
}
