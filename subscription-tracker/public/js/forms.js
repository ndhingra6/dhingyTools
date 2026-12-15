// Dialogs: add or edit a subscription, add or edit a payment method, and Settings.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, linkButton, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile, monogram, plural } from './ui.js';
import {
  CYCLES, UNITS, cycleKey, cycleShort, nthCharge, firstIndexFrom, monthlyCost, yearlyCost, myShare, priceOn, cardState, cardEnd,
  totals, phase, isPaying, lastUsed, worthIt, tracksUsage, USAGE_SKIP_CATEGORIES,
} from './billing.js';
import { CATEGORIES, COLORS, STATUS_LABEL, ALERT_WINDOWS, CARD_ALERT_WINDOWS, METHOD_TYPES, colorFor, guessMethodType, normalizeUsage } from './store.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { fmtDate, fmtMonthOf, relDays, daysBetween, addDays, isISODate, parse } from './dates.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV, renewalsICS, trialReminderICS } from './files.js';

const settings = () => store.state.settings;
const fileOpts = t => ({ currency: settings().currency, today: t, methods: store.state.methods });
/** A price typed by hand: "9,99" and "$9.99" both work. */
const readPrice = v => {
  const n = Number(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, ''));
  return String(v ?? '').trim() && Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
const pct = (from, to) => (from ? `${to > from ? 'up' : 'down'} ${Math.round(Math.abs(to - from) / from * 100)}%` : '');

/** How a payment method reads in a list: "Visa ending 4242 (expired)". */
export function methodLabel(m, t = today()) {
  const st = cardState(m, t, settings().cardAlertDays);
  return st === 'expired' ? `${m.name} (expired)` : m.name;
}

/**
 * A <select> of payment methods with "Not set" and "Add a new one…".
 * onChange(id) gets the chosen id ('' for none), including a method just added.
 */
export function methodSelect(value, onChange, { name = 'method', t = today() } = {}) {
  const sel = h('select', { name });
  let current = value || '';
  const draw = () => sel.replaceChildren(
    h('option', { value: '' }, 'Not set'),
    ...store.state.methods.map(m => h('option', { value: m.id, selected: m.id === current }, methodLabel(m, t))),
    h('option', { value: '__new' }, 'Add a new one…'));
  draw();
  sel.value = current;
  sel.addEventListener('change', async () => {
    if (sel.value !== '__new') { current = sel.value; onChange(current); return; }
    sel.value = current;
    const m = await methodDialog();
    if (m) { current = m.id; draw(); sel.value = current; onChange(current); }
  });
  return sel;
}

// ---------- Add / edit a subscription ----------

/** Adds or edits a subscription. `start`: details to fill in a new one with (from another tool). */
export function subDialog(existing = null, start = null) {
  const t = today();
  const s = existing || {
    name: '', amount: null, every: 1, unit: 'month', anchor: t, status: 'active', trialEnd: '', category: 'other',
    methodId: '', share: null, priceChanges: [], url: '', notes: '', color: '',
    ...(start ? { name: start.name, amount: start.amount, every: start.every, unit: start.unit, category: start.category, notes: start.notes } : {}),
  };
  // The date shown is the next payment, rolled forward from the stored anchor.
  const shownNext = existing ? nthCharge(s.anchor, s.every, s.unit, firstIndexFrom(s.anchor, s.every, s.unit, t)) : start?.next || t;
  let status = s.status;
  let color = s.color;
  let colorPicked = !!existing;
  let methodId = s.methodId || '';
  let iPay = s.share ? s.share.iPay : true;
  let changes = [...(s.priceChanges || [])];

  return openDialog(close => {
    const name = h('input', { type: 'text', name: 'name', required: true, maxlength: 80, value: s.name, placeholder: 'e.g. Netflix, gym, phone plan', autofocus: !existing, autocomplete: 'off' });
    const amount = h('input', { type: 'text', inputmode: 'decimal', name: 'amount', required: true, value: s.amount ?? '', placeholder: '0.00', pattern: '\\s*[0-9]*[.,]?[0-9]{0,2}\\s*', title: 'A price, like 9.99' });
    const cycle = h('select', { name: 'cycle' },
      CYCLES.map(c => h('option', { value: c.key, selected: cycleKey(s.every, s.unit) === c.key }, c.label)),
      h('option', { value: 'custom', selected: cycleKey(s.every, s.unit) === 'custom' }, 'Custom…'));
    const every = h('input', { type: 'number', min: 1, max: 999, step: 1, value: s.every, 'aria-label': 'Every how many' });
    const unit = h('select', { 'aria-label': 'Unit' }, Object.entries(UNITS).map(([k, u]) => h('option', { value: k, selected: k === s.unit }, u.many)));
    const customRow = h('div', { class: 'custom-cycle' }, h('span', null, 'Every'), every, unit);
    const next = h('input', { type: 'date', name: 'next', value: shownNext });
    const trialEnd = h('input', { type: 'date', name: 'trialEnd', value: s.trialEnd || addDays(t, 7), min: existing ? undefined : t });
    const category = h('select', { name: 'category' }, Object.entries(CATEGORIES).map(([k, label]) => h('option', { value: k, selected: k === s.category }, label)));
    // Plain text so a bare "example.com/account" is accepted; https:// is added on save.
    const url = h('input', { type: 'text', name: 'url', value: s.url, placeholder: 'example.com/account', inputmode: 'url', autocomplete: 'url', spellcheck: 'false' });
    const notes = h('textarea', { name: 'notes', rows: 2, maxlength: 2000, placeholder: 'Plan, login email, how to cancel…' }, s.notes);
    const preview = h('p', { class: 'preview', 'aria-live': 'polite' });
    const budgetHint = h('p', { class: 'field-hint budget-hint', 'aria-live': 'polite' });
    const started = h('input', { type: 'date', name: 'started', value: s.started || '', max: t });

    // Worth it? When it was last used, and whether to check it at all.
    const origLast = existing ? lastUsed(existing) || '' : '';
    const trackUse = h('input', { type: 'checkbox', checked: existing ? tracksUsage(existing) : true });
    const usedOn = h('input', { type: 'date', max: t, value: origLast, 'aria-label': 'Last used on' });
    const usageHint = h('span', { class: 'field-hint' });
    const usageBox = h('div', { class: 'field usage-box' },
      h('span', { class: 'field-label' }, 'Last used'),
      h('div', { class: 'usage-line' }, usedOn,
        button('Today', { kind: 'small', ico: 'check', onclick: () => { usedOn.value = t; update(); } }),
        h('label', { class: 'check small' }, trackUse, h('span', null, 'Check whether I use it'))),
      usageHint);
    const tile = h('span', { class: 'tile-slot' });
    const sym = currencySymbol(settings().currency);

    // Paid with
    const methodHint = h('span', { class: 'field-hint' });
    const method = methodSelect(methodId, id => { methodId = id; update(); }, { t });

    // Shared plan
    const shared = h('input', { type: 'checkbox', checked: !!s.share });
    const people = h('input', { type: 'number', min: 2, max: 50, step: 1, value: s.share?.people ?? 2, 'aria-label': 'Number of people, you included' });
    const mine = h('input', { type: 'text', inputmode: 'decimal', value: s.share?.mine ?? '', 'aria-label': 'Your share', pattern: '\\s*[0-9]*[.,]?[0-9]{0,2}\\s*' });
    const payerSeg = segmented([[true, 'I pay the bill'], [false, 'Someone else pays it']], iPay, v => { iPay = v; update(); }, { label: 'Who pays the bill', small: true });
    const shareBox = h('div', { class: 'share-box' },
      h('div', { class: 'grid2' },
        field('Split between', h('div', { class: 'with-suffix' }, people, h('span', null, 'people, you included'))),
        field('Your share', h('div', { class: 'money-in' }, h('span', { class: 'cur' }, sym), mine), 'Leave empty to split it equally.')),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Who pays the bill?'), payerSeg),
      h('p', { class: 'field-hint share-hint' }));

    // Price history, and recording a change when the price is edited
    const record = h('input', { type: 'checkbox', checked: true });
    const recordDate = h('input', { type: 'date', value: t, 'aria-label': 'Date of the price change' });
    const recordText = h('span');
    const recordBox = h('div', { class: 'price-note' },
      h('label', { class: 'check' }, record, recordText),
      h('label', { class: 'inline-date' }, h('span', { class: 'muted small' }, 'from'), recordDate),
      h('span', { class: 'field-hint' }, 'Untick if you’re only fixing a typo.'));
    const historyList = h('ul', { class: 'history' });
    const earlierDate = h('input', { type: 'date', max: t, 'aria-label': 'Date the price changed' });
    const earlierFrom = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0.00', 'aria-label': 'Price before then' });
    const earlierRow = h('div', { class: 'earlier', hidden: true },
      h('span', { class: 'muted small' }, 'It was'),
      h('div', { class: 'money-in sm' }, h('span', { class: 'cur' }, sym), earlierFrom),
      h('span', { class: 'muted small' }, 'until'), earlierDate,
      button('Add', { kind: 'small', onclick: addEarlier }));
    const historyBox = h('details', { class: 'history-box', open: changes.length > 0 && changes.length <= 3 },
      h('summary', null, icon('up'), h('span', { class: 'history-title' })),
      historyList,
      h('button', { type: 'button', class: 'linkish small', onclick: e => { earlierRow.hidden = false; e.target.hidden = true; earlierFrom.focus(); } }, 'Add an earlier change'),
      earlierRow);

    function addEarlier() {
      const from = readPrice(earlierFrom.value);
      const date = earlierDate.value;
      if (from == null) { earlierFrom.focus(); return; }
      if (!isISODate(date)) { earlierDate.focus(); return; }
      const to = priceOn({ amount: readPrice(amount.value) ?? s.amount, priceChanges: changes }, date);
      if (from === to) { toast(`The price was already ${money(to)} then.`); return; }
      changes = [...changes.filter(c => c.date !== date), { date, from, to }].sort((a, b) => a.date.localeCompare(b.date));
      earlierFrom.value = ''; earlierDate.value = '';
      drawHistory();
    }
    function drawHistory() {
      historyBox.querySelector('.history-title').textContent = changes.length ? `Price history (${plural(changes.length, 'change')})` : 'Price history';
      historyList.replaceChildren(...(changes.length ? [...changes].reverse().map(c => h('li', null,
        h('span', { class: 'num' }, fmtDate(c.date, t, { weekday: false, year: true })),
        h('span', { class: 'num grow' }, `${money(c.from)} → ${money(c.to)}`),
        h('span', { class: `tag ${c.to > c.from ? 'up' : 'down'}` }, pct(c.from, c.to)),
        h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove the change on ${c.date}`, onclick: () => { changes = changes.filter(x => x !== c); drawHistory(); } }, icon('x'))))
        : [h('li', { class: 'muted small' }, 'No price changes recorded.')]));
    }

    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
    const drawSwatches = () => swatches.replaceChildren(...COLORS.map(c => h('button', {
      type: 'button', class: 'swatch', role: 'radio', 'aria-checked': String(c === color), 'aria-label': c, vars: { '--c': c },
      onclick: () => { color = c; colorPicked = true; drawSwatches(); update(); },
    })));

    const getCycle = () => {
      if (cycle.value !== 'custom') { const c = CYCLES.find(x => x.key === cycle.value); return { every: c.every, unit: c.unit }; }
      return { every: Math.min(999, Math.max(1, Math.round(Number(every.value)) || 1)), unit: unit.value };
    };
    const getShare = () => (shared.checked ? {
      people: Math.min(50, Math.max(2, Math.round(Number(people.value)) || 2)), mine: readPrice(mine.value), iPay,
    } : null);

    const trialField = field('Free trial ends', trialEnd, `You’ll get an alert ${settings().alertDays} days before. The first charge is assumed on this day.`);
    const nextField = field('Next payment', next, 'A past payment date works too: it rolls forward on its own.');
    const startedField = field('Paying since', started, 'Optional. For the spending trend; leave empty if it’s been a while.');
    const amountField = field('Price', h('div', { class: 'money-in' }, h('span', { class: 'cur' }, sym), amount));
    const statusSeg = segmented(['active', 'trial', 'paused', 'cancelled'].map(k => [k, STATUS_LABEL[k]]), status, v => { status = v; update(); }, { label: 'Status' });

    function update() {
      const isTrial = status === 'trial';
      trialField.hidden = !isTrial;
      trialEnd.required = isTrial;
      nextField.hidden = isTrial;
      startedField.hidden = isTrial;
      usageBox.hidden = !existing || isTrial || status === 'cancelled';
      usedOn.disabled = !trackUse.checked;
      if (existing) {
        const w = worthIt({ ...existing, usage: normalizeUsage(getUsage().usage) }, t);
        usageHint.textContent = !trackUse.checked ? 'Not checked: it won’t appear in “Worth it?”.'
          : !w || w.level === 'unknown' ? 'Mark when you last used it, so unused plans stand out on the overview.'
            : w.cpu?.perUse != null ? `${money(w.cpu.perUse)} a use over the last ${w.cpu.days} days (${plural(w.cpu.uses, 'day')} used).`
              : w.cpu ? `Not used in the last ${w.cpu.days} days: it cost ${money(w.cpu.cost)} in that time.` : '';
      }
      amountField.querySelector('.field-label').textContent = isTrial ? 'Price after the trial' : 'Price';
      customRow.hidden = cycle.value !== 'custom';
      if (!colorPicked) color = colorFor(name.value || 'x');
      drawSwatchesIfNeeded();
      tile.replaceChildren(monogram({ name: name.value.trim() || '?', color }, 'lg'));

      const c = getCycle();
      const price = readPrice(amount.value) ?? 0;
      const share = getShare();
      const per = { amount: price, ...c, share };
      shareBox.hidden = !share;
      mine.placeholder = share ? (price / share.people).toFixed(2) : '';
      if (share) {
        const others = price - myShare(per);
        shareBox.querySelector('.share-hint').textContent = !price ? '' : share.iPay
          ? `You pay ${money(price)} and the others owe you ${money(Math.max(0, others))} each time. Your totals count only your share.`
          : `You pay ${money(myShare(per))} each time to whoever pays the bill. Your totals count only your share.`;
      }

      // Recording a price change: only when an existing plan's price is edited.
      const changed = existing && existing.amount > 0 && price > 0 && price !== existing.amount;
      recordBox.hidden = !changed;
      if (changed) recordText.textContent = `Record this as a price change: ${money(existing.amount)} → ${money(price)} (${pct(existing.amount, price)})`;
      recordDate.disabled = !record.checked;

      const m = store.method(methodId);
      const st = m ? cardState(m, t, settings().cardAlertDays) : null;
      methodHint.textContent = st === 'expired' ? `This card expired at the end of ${fmtMonthOf(cardEnd(m), t)}. Update it in Wallet.`
        : st === 'expiring' ? `This card expires at the end of ${fmtMonthOf(cardEnd(m), t)}.` : '';
      methodHint.className = `field-hint${st === 'expired' || st === 'expiring' ? ' warn' : ''}`;

      const costs = c.every === 1 && c.unit === 'month'
        ? `${money(yearlyCost(per))} a year`
        : `≈ ${money(monthlyCost(per))}/mo · ${money(yearlyCost(per))}/yr`;
      const yours = share ? 'Your share: ' : '';
      let text;
      if (isTrial) {
        const d = trialEnd.value;
        text = isISODate(d) ? `Free until ${fmtDate(d, t)} (${relDays(daysBetween(t, d))}), then ${money(price)}${cycleShort(c.every, c.unit)}. ${yours}${costs}` : yours + costs;
      } else if (status === 'paused') text = `Paused: not counted in your totals. ${yours}${costs} when it resumes.`;
      else if (status === 'cancelled') text = `Cancelled: counts as ${money(yearlyCost(per))} a year saved.`;
      else {
        const a = isISODate(next.value) ? next.value : t;
        const n = nthCharge(a, c.every, c.unit, firstIndexFrom(a, c.every, c.unit, t));
        text = `${yours}${costs} · next payment ${fmtDate(n, t)} (${relDays(daysBetween(t, n))})`;
      }
      preview.textContent = text;

      // How this plan sits against the monthly budget.
      const budget = settings().budget;
      const was = existing && isPaying(phase(existing, t)) ? monthlyCost(existing) : 0;
      const counts = status === 'active' && price > 0;
      const after = totals(store.state.subs, t).monthly - was + (counts ? monthlyCost(per) : 0);
      budgetHint.hidden = !budget || !counts;
      if (budget && counts) {
        budgetHint.textContent = after > budget + 0.005
          ? `With this plan, your subscriptions cost ${money(after)} a month: ${money(after - budget)} over your ${money(budget)} budget.`
          : `With this, your plans cost ${money(after)} a month: ${money(budget - after)} left of your ${money(budget)} budget.`;
        budgetHint.className = `field-hint budget-hint${after > budget + 0.005 ? ' warn' : ''}`;
      }
    }
    /** The usage record the dialog would save. */
    function getUsage() {
      const u = existing?.usage || { since: '', days: [], skip: null };
      let days = u.days;
      const v = usedOn.value;
      if (isISODate(v) && v <= t && v !== origLast) days = [...days.filter(d => d < v), v];
      const skip = trackUse.checked ? (USAGE_SKIP_CATEGORIES.includes(category.value) ? false : null) : true;
      return { usage: { since: u.since, days, skip } };
    }
    let lastColor = null;
    function drawSwatchesIfNeeded() { if (lastColor !== color) { lastColor = color; drawSwatches(); } }

    for (const el of [name, amount, every, next, trialEnd, people, mine]) el.addEventListener('input', update);
    for (const el of [cycle, unit, shared, record, trackUse, usedOn, category]) el.addEventListener('change', update);
    shared.addEventListener('change', () => { if (shared.checked) people.focus(); });
    cycle.addEventListener('change', () => { if (cycle.value === 'custom') every.focus(); });

    function submit(e) {
      e.preventDefault();
      const c = getCycle();
      const isTrial = status === 'trial';
      if (isTrial && !isISODate(trialEnd.value)) { trialEnd.focus(); return; }
      const price = readPrice(amount.value) ?? 0;
      let priceChanges = changes;
      if (existing && existing.amount > 0 && price > 0 && price !== existing.amount && record.checked) {
        const date = isISODate(recordDate.value) ? recordDate.value : t;
        priceChanges = [...changes.filter(x => x.date !== date), { date, from: existing.amount, to: price }];
      }
      // Keep the stored anchor (it remembers e.g. "the 31st") unless the date or cycle changed.
      const unchanged = existing && next.value === shownNext && c.every === s.every && c.unit === s.unit;
      const data = {
        ...(existing ? { id: existing.id } : {}),
        name: name.value, amount: price, every: c.every, unit: c.unit, status,
        anchor: isTrial ? trialEnd.value : unchanged ? s.anchor : (isISODate(next.value) ? next.value : t),
        trialEnd: isTrial ? trialEnd.value : s.trialEnd,
        category: category.value, methodId, share: getShare(), priceChanges,
        started: isTrial ? s.started || '' : started.value,
        ...(existing ? getUsage() : {}),
        url: url.value, notes: notes.value, color,
      };
      const saved = store.saveSub(data, t);
      close(saved);
      toast(existing ? `Saved ${saved.name}` : `Added ${saved.name}`);
    }

    function remove() {
      close();
      const undo = store.removeSub(existing.id);
      if (undo) toast(`Deleted ${existing.name}`, { action: 'Undo', onAction: () => store.restoreSub(undo) });
    }

    const form = h('form', { class: 'dlg-body', onsubmit: submit, novalidate: false },
      dialogHead(existing ? 'Edit subscription' : 'Add a subscription', close, tile),
      start?.from ? h('p', { class: 'muted small', style: 'margin-bottom:10px' }, `Filled in from ${start.from}. Add the price, check the next payment date, then add it.`) : null,
      field('Name', name),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Status'), statusSeg),
      h('div', { class: 'grid2' },
        amountField,
        field('Billed', h('div', { class: 'stack-sm' }, cycle, customRow))),
      recordBox,
      trialField, h('div', { class: 'grid2' }, nextField, startedField),
      h('label', { class: 'check share-toggle' }, shared, h('span', null, icon('users'), 'Shared plan: split the cost with others')),
      shareBox,
      preview,
      budgetHint,
      h('div', { class: 'grid2' },
        field('Category', category),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Paid with'), method, methodHint)),
      usageBox,
      field('Manage or cancel link', url, 'Where you go to change or cancel the plan. Shown with the trial alert.'),
      field('Notes', notes),
      existing ? historyBox : null,
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colour'), swatches),
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text small', ico: 'trash', onclick: remove }) : null,
        existing && status === 'trial' && existing.status === 'trial' ? button('Reminder', { kind: 'ghost small', ico: 'calendarPlus', title: 'Download a calendar reminder for the day before the trial ends', onclick: () => {
          downloadFile('cancel-trial-reminder.ics', trialReminderICS(existing, fileOpts(t)), 'text/calendar');
          toast('Reminder downloaded. Open it to add it to your calendar.');
        } }) : null,
        existing?.url ? linkButton('Open link', existing.url, { kind: 'ghost small', external: true }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    drawHistory();
    update();
    return form;
  }, { label: existing ? 'Edit subscription' : 'Add a subscription' });
}

// ---------- Add / edit a payment method ----------

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2026, i, 1)));

/** Resolves with the saved method, or undefined if cancelled. */
export function methodDialog(existing = null) {
  const t = today();
  let type = existing?.type || 'card';
  let typePicked = !!existing;
  return openDialog(close => {
    const name = h('input', { type: 'text', required: true, maxlength: 60, value: existing?.name || '', placeholder: 'e.g. Visa ending 4242', autofocus: true, autocomplete: 'off' });
    const [ey, em] = (existing?.expires || '').split('-');
    const thisYear = parse(t).y;
    const years = [];
    for (let y = Math.min(thisYear - 1, Number(ey) || thisYear); y <= Math.max(thisYear + 15, Number(ey) || 0); y++) years.push(y);
    const month = h('select', { 'aria-label': 'Expiry month' }, h('option', { value: '' }, 'Month'),
      MONTH_NAMES.map((n, i) => { const v = String(i + 1).padStart(2, '0'); return h('option', { value: v, selected: v === em }, `${v} · ${n}`); }));
    const year = h('select', { 'aria-label': 'Expiry year' }, h('option', { value: '' }, 'Year'),
      years.map(y => h('option', { value: y, selected: String(y) === ey }, String(y))));
    const expField = h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Expires'),
      h('div', { class: 'grid2 tight' }, month, year),
      h('span', { class: 'field-hint' }, 'The month and year printed on the card. You’ll be warned before it runs out.'));
    const seg = h('div');
    const drawSeg = () => seg.replaceChildren(segmented(Object.entries(METHOD_TYPES), type, v => { type = v; typePicked = true; update(); }, { label: 'Type' }));
    const used = existing ? store.state.subs.filter(s => s.methodId === existing.id).length : 0;

    function update() {
      expField.hidden = type !== 'card';
      name.placeholder = { card: 'e.g. Visa ending 4242', bank: 'e.g. Joint checking', other: 'e.g. PayPal, Apple ID' }[type];
    }
    name.addEventListener('input', () => {
      if (typePicked) return;
      const g = guessMethodType(name.value);
      if (g !== type && name.value.trim()) { type = g; drawSeg(); update(); }
    });

    function submit(e) {
      e.preventDefault();
      if (type === 'card' && !!month.value !== !!year.value) { (month.value ? year : month).focus(); return; }
      const m = store.saveMethod({ ...(existing ? { id: existing.id } : {}), name: name.value, type, expires: type === 'card' && month.value ? `${year.value}-${month.value}` : '' });
      close(m);
      toast(existing ? `Saved ${m.name}` : `Added ${m.name}`);
    }
    async function remove() {
      if (used && !(await confirmDialog(`${plural(used, 'subscription')} ${used === 1 ? 'uses' : 'use'} ${existing.name}. They’ll be kept, with no payment method set.`, { title: `Delete ${existing.name}?` }))) return;
      close();
      const undo = store.removeMethod(existing.id);
      if (undo) toast(`Deleted ${existing.name}`, { action: 'Undo', onAction: () => store.restoreMethod(undo) });
    }

    drawSeg();
    update();
    return h('form', { class: 'dlg-body', onsubmit: submit },
      dialogHead(existing ? 'Edit payment method' : 'Add a payment method', close),
      field('Name', name, 'Something you’ll recognise. Don’t enter the full card number: the last 4 digits are plenty.'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Type'), seg),
      expField,
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text small', ico: 'trash', onclick: remove }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
  }, { label: existing ? 'Edit payment method' : 'Add a payment method' });
}

// ---------- Settings ----------

export function settingsDialog({ openImport } = {}) {
  return openDialog(close => {
    const st = settings();
    const t = today();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!store.isEmpty() && !(await confirmDialog('Restoring replaces the subscriptions and payment methods in this browser with the ones in the file.', { title: 'Replace your list?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${n} subscription${n === 1 ? '' : 's'}`);
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file isn’t a backup (it isn’t valid JSON).' : err.message);
      }
    } });

    const backup = () => {
      downloadFile(`subscriptions-${t}.json`, store.exportJSON());
      try { localStorage.setItem('subscription-tracker:last-backup', t); } catch { /* ignore */ }
      toast('Backup downloaded');
    };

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
        h('h3', null, icon('bell'), 'Money and alerts'),
        h('div', { class: 'grid2' },
          field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
            Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`)))),
          field('Trial alerts', h('select', { onchange: e => store.setSettings({ alertDays: Number(e.target.value) }) },
            ALERT_WINDOWS.map(n => h('option', { value: n, selected: n === st.alertDays }, `${n} day${n === 1 ? '' : 's'} before it ends`))))),
        h('div', { class: 'grid2' },
          field('Monthly budget', h('div', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(st.currency)),
            h('input', { type: 'text', inputmode: 'decimal', value: st.budget ?? '', placeholder: 'No limit', 'aria-label': 'Monthly budget', onchange: e => store.setSettings({ budget: readPrice(e.target.value) || null }) })),
            'A limit for all your subscriptions together. Leave empty for none.'),
          field('Card expiry warnings', h('select', { onchange: e => store.setSettings({ cardAlertDays: Number(e.target.value) }) },
            CARD_ALERT_WINDOWS.map(n => h('option', { value: n, selected: n === st.cardAlertDays }, `${n} days before it expires`)))),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Week starts on'),
            segmented([[0, 'Sunday'], [1, 'Monday']], st.weekStart, v => store.setSettings({ weekStart: v }), { label: 'Week starts on' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Your list is saved in this browser only. Download a backup now and then, and use it to move to another device.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: backup }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions' },
          openImport ? button('Import a bank statement', { kind: 'small ghost', ico: 'file', title: 'Find recurring charges in a CSV statement from your bank or card', onclick: () => { close(); openImport(); } }) : null,
          button('Spreadsheet (.csv)', { kind: 'small ghost', ico: 'list', disabled: store.isEmpty(), onclick: () => {
            downloadFile(`subscriptions-${t}.csv`, toCSV(store.state.subs, fileOpts(t)), 'text/csv');
            toast('Spreadsheet downloaded');
          } }),
          button('All renewals to calendar (.ics)', { kind: 'small ghost', ico: 'calendarPlus', disabled: store.isEmpty(), title: 'Every payment date as repeating calendar events, plus a reminder for each free trial', onclick: () => {
            downloadFile(`subscription-renewals-${t}.ics`, renewalsICS(store.state.subs, fileOpts(t)), 'text/calendar');
            toast('Calendar file downloaded. Open it to add the events.');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          store.isEmpty() && !store.state.methods.length
            ? button('Load sample subscriptions', { kind: 'small soft', onclick: () => { store.loadSample(t); close(); toast('Sample subscriptions loaded'); } })
            : button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (await confirmDialog('This removes every subscription and payment method from this browser. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
                store.clear(); close(); toast('Everything deleted');
              }
            } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
