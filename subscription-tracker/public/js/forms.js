// Dialogs: add or edit a subscription, and Settings.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, linkButton, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile, monogram } from './ui.js';
import { CYCLES, UNITS, cycleKey, cycleShort, nthCharge, firstIndexFrom, monthlyCost, yearlyCost } from './billing.js';
import { CATEGORIES, COLORS, STATUS_LABEL, ALERT_WINDOWS, colorFor } from './store.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { fmtDate, relDays, daysBetween, addDays, isISODate } from './dates.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV, renewalsICS, trialReminderICS } from './files.js';

// ---------- Add / edit a subscription ----------

export function subDialog(existing = null) {
  const t = today();
  const s = existing || { name: '', amount: null, every: 1, unit: 'month', anchor: t, status: 'active', trialEnd: '', category: 'other', payment: '', url: '', notes: '', color: '' };
  // The date shown is the next payment, rolled forward from the stored anchor.
  const shownNext = existing ? nthCharge(s.anchor, s.every, s.unit, firstIndexFrom(s.anchor, s.every, s.unit, t)) : t;
  let status = s.status;
  let color = s.color;
  let colorPicked = !!existing;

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
    const payment = h('input', { type: 'text', name: 'payment', maxlength: 60, value: s.payment, placeholder: 'e.g. Visa ending 4242' });
    // Plain text so a bare "example.com/account" is accepted; https:// is added on save.
    const url = h('input', { type: 'text', name: 'url', value: s.url, placeholder: 'example.com/account', inputmode: 'url', autocomplete: 'url', spellcheck: 'false' });
    const notes = h('textarea', { name: 'notes', rows: 2, maxlength: 2000, placeholder: 'Plan, login email, how to cancel…' }, s.notes);
    const preview = h('p', { class: 'preview', 'aria-live': 'polite' });
    const tile = h('span', { class: 'tile-slot' });

    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
    const drawSwatches = () => swatches.replaceChildren(...COLORS.map(c => h('button', {
      type: 'button', class: 'swatch', role: 'radio', 'aria-checked': String(c === color), 'aria-label': c, vars: { '--c': c },
      onclick: () => { color = c; colorPicked = true; drawSwatches(); update(); },
    })));

    const getCycle = () => {
      if (cycle.value !== 'custom') { const c = CYCLES.find(x => x.key === cycle.value); return { every: c.every, unit: c.unit }; }
      return { every: Math.min(999, Math.max(1, Math.round(Number(every.value)) || 1)), unit: unit.value };
    };
    const parseAmount = () => {
      const n = Number(String(amount.value).replace(',', '.').replace(/[^\d.]/g, ''));
      return Number.isFinite(n) ? n : 0;
    };

    const trialField = field('Free trial ends', trialEnd, `You’ll get an alert ${store.state.settings.alertDays} days before. The first charge is assumed on this day.`);
    const nextField = field('Next payment', next, 'A past payment date works too: it rolls forward on its own.');
    const amountField = field('Price', h('div', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(store.state.settings.currency)), amount));
    const statusSeg = segmented(['active', 'trial', 'paused', 'cancelled'].map(k => [k, STATUS_LABEL[k]]), status, v => { status = v; update(); }, { label: 'Status' });

    function update() {
      const isTrial = status === 'trial';
      trialField.hidden = !isTrial;
      trialEnd.required = isTrial;
      nextField.hidden = isTrial;
      amountField.querySelector('.field-label').textContent = isTrial ? 'Price after the trial' : 'Price';
      customRow.hidden = cycle.value !== 'custom';
      if (!colorPicked) color = colorFor(name.value || 'x');
      drawSwatchesIfNeeded();
      tile.replaceChildren(monogram({ name: name.value.trim() || '?', color }, 'lg'));

      const c = getCycle();
      const price = parseAmount();
      const per = { amount: price, ...c };
      const costs = c.every === 1 && c.unit === 'month'
        ? `${money(yearlyCost(per))} a year`
        : `≈ ${money(monthlyCost(per))}/mo · ${money(yearlyCost(per))}/yr`;
      let text;
      if (isTrial) {
        const d = trialEnd.value;
        text = isISODate(d) ? `Free until ${fmtDate(d, t)} (${relDays(daysBetween(t, d))}), then ${money(price)}${cycleShort(c.every, c.unit)}. ${costs}` : costs;
      } else if (status === 'paused') text = `Paused: not counted in your totals. ${costs} when it resumes.`;
      else if (status === 'cancelled') text = `Cancelled: counts as ${money(yearlyCost(per))} a year saved.`;
      else {
        const a = isISODate(next.value) ? next.value : t;
        const n = nthCharge(a, c.every, c.unit, firstIndexFrom(a, c.every, c.unit, t));
        text = `${costs} · next payment ${fmtDate(n, t)} (${relDays(daysBetween(t, n))})`;
      }
      preview.textContent = text;
    }
    let lastColor = null;
    function drawSwatchesIfNeeded() { if (lastColor !== color) { lastColor = color; drawSwatches(); } }

    for (const el of [name, amount, every, next, trialEnd]) el.addEventListener('input', update);
    for (const el of [cycle, unit]) el.addEventListener('change', update);
    cycle.addEventListener('change', () => { if (cycle.value === 'custom') every.focus(); });

    function submit(e) {
      e.preventDefault();
      const c = getCycle();
      const isTrial = status === 'trial';
      if (isTrial && !isISODate(trialEnd.value)) { trialEnd.focus(); return; }
      // Keep the stored anchor (it remembers e.g. "the 31st") unless the date or cycle changed.
      const unchanged = existing && next.value === shownNext && c.every === s.every && c.unit === s.unit;
      const data = {
        ...(existing ? { id: existing.id } : {}),
        name: name.value, amount: parseAmount(), every: c.every, unit: c.unit, status,
        anchor: isTrial ? trialEnd.value : unchanged ? s.anchor : (isISODate(next.value) ? next.value : t),
        trialEnd: isTrial ? trialEnd.value : s.trialEnd,
        category: category.value, payment: payment.value, url: url.value, notes: notes.value, color,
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
      field('Name', name),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Status'), statusSeg),
      h('div', { class: 'grid2' },
        amountField,
        field('Billed', h('div', { class: 'stack-sm' }, cycle, customRow))),
      trialField, nextField,
      preview,
      h('div', { class: 'grid2' }, field('Category', category), field('Paid with', payment)),
      field('Manage or cancel link', url, 'Where you go to change or cancel the plan. Shown with the trial alert.'),
      field('Notes', notes),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colour'), swatches),
      h('div', { class: 'dlg-actions' },
        existing ? button('Delete', { kind: 'ghost danger-text small', ico: 'trash', onclick: remove }) : null,
        existing && status === 'trial' && existing.status === 'trial' ? button('Reminder', { kind: 'ghost small', ico: 'calendarPlus', title: 'Download a calendar reminder for the day before the trial ends', onclick: () => {
          downloadFile('cancel-trial-reminder.ics', trialReminderICS(existing, { currency: store.state.settings.currency, today: t }), 'text/calendar');
          toast('Reminder downloaded. Open it to add it to your calendar.');
        } }) : null,
        existing?.url ? linkButton('Open link', existing.url, { kind: 'ghost small', external: true }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(existing ? 'Save' : 'Add', { kind: 'primary', type: 'submit' })));
    update();
    return form;
  }, { label: existing ? 'Edit subscription' : 'Add a subscription' });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = store.state.settings;
    const t = today();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!store.isEmpty() && !(await confirmDialog('Restoring replaces the subscriptions in this browser with the ones in the file.', { title: 'Replace your list?', ok: 'Replace' }))) return;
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
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Week starts on'),
          segmented([[0, 'Sunday'], [1, 'Monday']], st.weekStart, v => store.setSettings({ weekStart: v }), { label: 'Week starts on' }))),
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
          button('Spreadsheet (.csv)', { kind: 'small ghost', ico: 'list', disabled: store.isEmpty(), onclick: () => {
            downloadFile(`subscriptions-${t}.csv`, toCSV(store.state.subs, { currency: store.state.settings.currency, today: t }), 'text/csv');
            toast('Spreadsheet downloaded');
          } }),
          button('All renewals to calendar (.ics)', { kind: 'small ghost', ico: 'calendarPlus', disabled: store.isEmpty(), title: 'Every payment date as repeating calendar events, plus a reminder for each free trial', onclick: () => {
            downloadFile(`subscription-renewals-${t}.ics`, renewalsICS(store.state.subs, { currency: store.state.settings.currency, today: t }), 'text/calendar');
            toast('Calendar file downloaded. Open it to add the events.');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          store.isEmpty()
            ? button('Load sample subscriptions', { kind: 'small soft', onclick: () => { store.loadSample(t); close(); toast('Sample subscriptions loaded'); } })
            : button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
              if (await confirmDialog('This removes every subscription from this browser. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
                store.clear(); close(); toast('All subscriptions deleted');
              }
            } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
