// Dialogs: add or edit a transaction, a category or a recurring item, and Settings.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile } from './ui.js';
import { KINDS, WARN_LEVELS, amount } from './store.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { isISODate, fmtDate, monthKey } from './dates.js';
import { dueDate, shiftMonth } from './budget.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV } from './files.js';
import { sourceOf } from './links.js';

const settings = () => store.state.settings;
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

function moneyField(value, { autofocus, name = 'amount' } = {}) {
  return h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(settings().currency)),
    h('input', { type: 'text', inputmode: 'decimal', name, required: true, autocomplete: 'off', placeholder: '0.00', value: value ?? '', autofocus }));
}

/** A <select> of the categories for one kind, with "No category" and "New category…". */
function categorySelect(kind, value, onNew) {
  const sel = h('select', { name: 'category' });
  const draw = (k, v) => {
    sel.replaceChildren(
      h('option', { value: '' }, 'No category'),
      ...store.state.categories.filter(c => c.kind === k && (!c.archived || c.id === v)).map(c => h('option', { value: c.id, selected: c.id === v }, `${c.emoji}  ${c.name}`)),
      h('option', { value: '__new' }, 'New category…'));
    sel.value = v || '';
  };
  draw(kind, value);
  let current = value || '';
  sel.addEventListener('change', async () => {
    if (sel.value !== '__new') { current = sel.value; return; }
    sel.value = current;
    const c = await categoryDialog(null, sel.dataset.kind || kind);
    if (c) { current = c.id; draw(c.kind, c.id); onNew?.(c); }
  });
  sel.dataset.kind = kind;
  sel.redraw = k => { sel.dataset.kind = k; const keep = store.category(current)?.kind === k ? current : ''; current = keep; draw(k, keep); };
  return sel;
}

// ---------- Transaction ----------

export function txnDialog(existing = null, defaults = {}) {
  const t = today();
  const x = existing || { kind: 'expense', date: t, amount: null, categoryId: '', note: '', ...defaults };
  let kind = x.kind;
  return openDialog(close => {
    const amt = moneyField(x.amount, { autofocus: true });
    const cat = categorySelect(kind, x.categoryId);
    const err = h('p', { class: 'field-hint warn', hidden: true });
    const submit = e => {
      e.preventDefault();
      const f = e.target;
      const value = amount(f.amount.value);
      if (!value) { err.textContent = 'Enter an amount more than zero.'; err.hidden = false; f.amount.focus(); return; }
      const saved = store.saveTxn({ ...x, kind, amount: value, date: isISODate(f.date.value) ? f.date.value : t, categoryId: cat.value === '__new' ? '' : cat.value, note: f.note.value }, t);
      close(saved);
      toast(existing ? 'Saved' : `${kind === 'income' ? 'Income' : 'Spending'} of ${money(saved.amount)} added`);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(existing ? 'Edit transaction' : 'Add a transaction', close),
      h('div', { class: 'field' }, segmented(Object.entries(KINDS), kind, v => { kind = v; cat.redraw(v); }, { label: 'Spending or income' })),
      h('div', { class: 'grid2' },
        field('Amount', amt),
        field('Date', h('input', { type: 'date', name: 'date', value: x.date, required: true }))),
      err,
      field('Category', cat),
      field('Note', h('input', { type: 'text', name: 'note', value: x.note, maxlength: 120, placeholder: 'What was it for?' }),
        x.desc && x.desc !== x.note ? `Statement: ${x.desc}` : null),
      x.recurringId ? h('p', { class: 'muted small pad-x' }, icon('repeat'), ' Added by a recurring item. Changing it here changes only this one.') : null,
      x.linkSrc ? h('p', { class: 'muted small pad-x' }, icon('sparkle'), ` Added from ${sourceOf(x.linkSrc)?.name || 'another tool'}. Change the amount, date or note there; here you can change the category. Deleting it here stops it being added again.`) : null,
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removeTxn(x.id);
          close();
          toast('Transaction deleted', { action: 'Undo', onAction: () => store.restoreTxn(undo) });
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
  }, { label: existing ? 'Edit transaction' : 'Add a transaction' });
}

// ---------- Category ----------

const EMOJIS = ['🏠', '🛒', '🍽️', '☕', '🚗', '⛽', '🚌', '💡', '📱', '🔁', '🛍️', '👕', '🩺', '💊', '🏋️', '🎟️', '🎮', '📚', '✈️', '🏖️', '🎁', '🐶', '👶', '🎓', '💇', '🧾', '🏦', '📦', '💼', '💵', '📈', '🪙'];

export function categoryDialog(existing = null, kind = 'expense') {
  const t = today();
  const c = existing || { name: '', emoji: kind === 'income' ? '💵' : '📦', kind, budget: null, rollover: false };
  let emoji = c.emoji;
  return openDialog(close => {
    const picks = h('div', { class: 'emoji-picks', role: 'radiogroup', 'aria-label': 'Icon' });
    const draw = () => picks.replaceChildren(...EMOJIS.map(e => h('button', {
      type: 'button', role: 'radio', class: 'emoji-pick', 'aria-checked': String(e === emoji), 'aria-label': e, onclick: () => { emoji = e; draw(); },
    }, e)));
    draw();
    const inUse = existing ? store.state.txns.filter(x => x.categoryId === c.id).length : 0;
    const submit = e => {
      e.preventDefault();
      const f = e.target;
      const data = { ...c, name: f.name.value, emoji };
      if (c.kind === 'expense') { data.budget = f.budget.value.trim() === '' ? null : f.budget.value; data.rollover = f.rollover.checked; }
      const saved = store.saveCategory(data, t);
      close(saved);
      toast(existing ? 'Category saved' : `${saved.name} added`);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit },
      dialogHead(existing ? 'Edit category' : `New ${c.kind === 'income' ? 'income' : 'spending'} category`, close),
      field('Name', h('input', { type: 'text', name: 'name', value: c.name, required: true, maxlength: 40, autofocus: true, placeholder: c.kind === 'income' ? 'Side job' : 'Pets' })),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Icon'), picks),
      c.kind === 'expense' ? h('div', { class: 'grid2' },
        field('Monthly budget', h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(settings().currency)),
          h('input', { type: 'text', inputmode: 'decimal', name: 'budget', value: c.budget ?? '', placeholder: 'No budget' })), 'Leave empty for no budget.'),
        h('label', { class: 'check roll-field' }, h('input', { type: 'checkbox', name: 'rollover', checked: c.rollover }),
          h('span', null, h('strong', null, 'Roll over'), h('br'), h('span', { class: 'muted small' }, 'Carry what’s left, or overspent, into next month.')))) : null,
      existing ? h('label', { class: 'check pad-x' }, h('input', { type: 'checkbox', checked: c.archived, onchange: e => { c.archived = e.target.checked; } }),
        h('span', null, 'Hide it from lists (keeps its history)')) : null,
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          if (inUse && !(await confirmDialog(`${inUse} transaction${inUse === 1 ? '' : 's'} will be left with no category.`, { title: `Delete ${c.name}?` }))) return;
          const undo = store.removeCategory(c.id);
          close();
          toast(`${c.name} deleted`, { action: 'Undo', onAction: () => store.restoreCategory(undo) });
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
  }, { label: 'Category' });
}

// ---------- Recurring item ----------

export function recurringDialog(existing = null) {
  const t = today();
  const r = existing || { name: '', amount: null, kind: 'expense', categoryId: '', day: Number(t.slice(8)), start: t, end: '' };
  let kind = r.kind;
  return openDialog(close => {
    const cat = categorySelect(kind, r.categoryId);
    const preview = h('p', { class: 'preview' });
    const form = h('form', { class: 'dlg-body', novalidate: true });
    const update = () => {
      const day = Math.min(31, Math.max(1, Number(form.day?.value) || 1));
      const start = isISODate(form.start?.value) ? form.start.value : t;
      let ym = monthKey(start);
      if (dueDate({ day }, ym) < start) ym = shiftMonth(ym, 1);
      const first = dueDate({ day }, ym);
      const past = first <= t;
      preview.textContent = existing ? `Every month on the ${ordinal(day)}${day >= 29 ? ' (or the last day of shorter months)' : ''}.`
        : past ? `Every month on the ${ordinal(day)}. It adds itself from ${fmtDate(first, t)}, so months since then fill in now.`
          : `Every month on the ${ordinal(day)}, starting ${fmtDate(first, t)}.`;
    };
    const err = h('p', { class: 'field-hint warn', hidden: true });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const value = amount(form.amount.value);
      if (!value) { err.textContent = 'Enter an amount more than zero.'; err.hidden = false; form.amount.focus(); return; }
      const saved = store.saveRecurring({ ...r, kind, name: form.name.value, amount: value, categoryId: cat.value === '__new' ? '' : cat.value,
        day: form.day.value, start: form.start.value, end: form.end.value }, t);
      const added = store.postRecurring(t).filter(x => x.recurringId === saved.id).length;
      close(saved);
      toast(added ? `${saved.name} saved, and ${added} past payment${added === 1 ? '' : 's'} added` : `${saved.name} saved`);
    });
    form.addEventListener('input', update);
    form.append(
      dialogHead(existing ? 'Edit recurring item' : 'Add a recurring item', close),
      h('div', { class: 'field' }, segmented(Object.entries(KINDS), kind, v => { kind = v; cat.redraw(v); }, { label: 'Spending or income' })),
      field('Name', h('input', { type: 'text', name: 'name', value: r.name, required: true, maxlength: 80, autofocus: true, placeholder: 'Rent, paycheck, phone bill…' })),
      h('div', { class: 'grid2' },
        field('Amount', moneyField(r.amount)),
        field('Day of the month', h('input', { type: 'number', name: 'day', min: 1, max: 31, value: r.day, required: true }))),
      err,
      field('Category', cat),
      h('div', { class: 'grid2' },
        field('Starts', h('input', { type: 'date', name: 'start', value: r.start, required: true })),
        field('Ends (optional)', h('input', { type: 'date', name: 'end', value: r.end || '' }), 'Leave empty to keep going.')),
      preview,
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removeRecurring(r.id);
          close();
          toast(`${r.name} deleted. Payments it already added stay.`, { action: 'Undo', onAction: () => store.restoreRecurring(undo) });
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    queueMicrotask(update);
    return form;
  }, { label: 'Recurring item' });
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
        if (!store.isEmpty() && !(await confirmDialog('Restoring replaces the budgets, categories and transactions in this browser with the ones in the file.', { title: 'Replace your budget?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${n} transaction${n === 1 ? '' : 's'}`);
      } catch (err) {
        toast(err instanceof SyntaxError ? 'That file isn’t a backup (it isn’t valid JSON).' : err.message);
      }
    } });
    const backup = () => {
      downloadFile(`budget-${t}.json`, store.exportJSON());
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
        h('h3', null, icon('bell'), 'Money and warnings'),
        h('div', { class: 'grid2' },
          field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
            Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`)))),
          field('Warn me when a budget is', h('select', { onchange: e => store.setSettings({ warnAt: Number(e.target.value) }) },
            WARN_LEVELS.map(n => h('option', { value: n, selected: n === st.warnAt }, `${n}% used`)))))),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Your budget is saved in this browser only. Download a backup now and then, and use it to move to another device.'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: backup }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions' },
          openImport ? button('Import a bank statement', { kind: 'small ghost', ico: 'file', onclick: () => { close(); openImport(); } }) : null,
          button('Spreadsheet (.csv)', { kind: 'small ghost', ico: 'list', disabled: !store.state.txns.length, onclick: () => {
            downloadFile(`budget-transactions-${t}.csv`, toCSV(store.state.txns, store.state.categories, { currency: st.currency }), 'text/csv');
            toast('Spreadsheet downloaded');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          store.isEmpty()
            ? button('Load a sample budget', { kind: 'small soft', onclick: () => { store.loadSample(t); close(); toast('Sample budget loaded'); } })
            : button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (await confirmDialog('This removes every transaction, budget and recurring item from this browser, and puts back the starting categories. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
                store.clear(); close(); toast('Everything deleted');
              }
            } }))));
  }, { label: 'Settings' }).then(() => rerender());
}

// ---------- Savings goals ----------

const GOAL_EMOJIS = ['🎯', '🏖️', '✈️', '🛟', '🏠', '🚗', '💻', '📱', '🎓', '💍', '👶', '🎁', '🎄', '🐶', '🩺', '🚲', '🎸', '📷', '🏦', '🪙'];

export function goalDialog(existing = null) {
  const t = today();
  const g = existing || { name: '', emoji: '🎯', target: null, by: '', moves: [] };
  let emoji = g.emoji;
  return openDialog(close => {
    const picks = h('div', { class: 'emoji-picks', role: 'radiogroup', 'aria-label': 'Icon' });
    const draw = () => picks.replaceChildren(...GOAL_EMOJIS.map(e => h('button', {
      type: 'button', role: 'radio', class: 'emoji-pick', 'aria-checked': String(e === emoji), 'aria-label': e, onclick: () => { emoji = e; draw(); },
    }, e)));
    draw();
    const err = h('p', { class: 'field-hint warn', hidden: true });
    const submit = e => {
      e.preventDefault();
      const f = e.target;
      const target = amount(f.target.value);
      if (!target) { err.textContent = 'Enter a target more than zero.'; err.hidden = false; f.target.focus(); return; }
      const data = { ...g, name: f.name.value, emoji, target, by: f.by.value };
      const start = !existing ? amount(f.start.value) : null;
      if (start) data.moves = [{ date: t, amount: start, note: 'Starting amount' }];
      const saved = store.saveGoal(data, t);
      close(saved);
      toast(existing ? 'Goal saved' : `${saved.name} goal added`);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(existing ? 'Edit goal' : 'New savings goal', close),
      field('What are you saving for?', h('input', { type: 'text', name: 'name', value: g.name, required: true, maxlength: 60, autofocus: true, placeholder: 'Holiday, emergency fund, new laptop…' })),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Icon'), picks),
      h('div', { class: 'grid2' },
        field('Target', moneyField(g.target, { name: 'target' })),
        field('Reach it by (optional)', h('input', { type: 'month', name: 'by', value: g.by, min: monthKey(t), placeholder: 'YYYY-MM' }), 'Leave empty for no deadline.')),
      err,
      existing ? null : field('Already saved (optional)', h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(settings().currency)),
        h('input', { type: 'text', inputmode: 'decimal', name: 'start', placeholder: '0.00' }))),
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
          const undo = store.removeGoal(g.id);
          close();
          toast(`${g.name} deleted`, { action: 'Undo', onAction: () => store.restoreGoal(undo) });
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add goal', { kind: 'primary', type: 'submit' })));
  }, { label: 'Savings goal' });
}

/** Put money into a goal (sign 1) or take some out (sign -1). */
export function goalMoveDialog(g, sign = 1) {
  const t = today();
  return openDialog(close => {
    const err = h('p', { class: 'field-hint warn', hidden: true });
    const have = g.moves.reduce((a, m) => a + m.amount, 0);
    const submit = e => {
      e.preventDefault();
      const f = e.target;
      const value = amount(f.amount.value);
      if (!value) { err.textContent = 'Enter an amount more than zero.'; err.hidden = false; f.amount.focus(); return; }
      if (sign < 0 && value > have + 0.001) { err.textContent = `There’s only ${money(have)} in this goal.`; err.hidden = false; return; }
      store.moveToGoal(g.id, sign * value, isISODate(f.date.value) ? f.date.value : t, f.note.value.trim());
      close(true);
      toast(sign > 0 ? `${money(value)} added to ${g.name}` : `${money(value)} taken out of ${g.name}`);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(sign > 0 ? `Add to ${g.name}` : `Take out of ${g.name}`, close),
      h('div', { class: 'grid2' },
        field('Amount', moneyField('', { autofocus: true })),
        field('Date', h('input', { type: 'date', name: 'date', value: t, max: t }))),
      err,
      field('Note (optional)', h('input', { type: 'text', name: 'note', maxlength: 80, placeholder: sign > 0 ? 'Birthday money' : 'Paid the deposit' })),
      h('p', { class: 'muted small pad-x' }, 'This only records the move here. Move the money between your accounts yourself.'),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(sign > 0 ? 'Add' : 'Take out', { kind: 'primary', type: 'submit' })));
  }, { label: sign > 0 ? 'Add to goal' : 'Take out of goal' });
}
