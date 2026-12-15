// Dialogs: a vehicle, a reminder, a log entry (fill-up, service, odometer) and Settings.
import { store, today, money, go, rerender, vehicleInfo } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile } from './ui.js';
import { FUELS, COLOURS, STARTER_REMINDERS, quantity, starterReminders } from './store.js';
import { distLabel, volLabel, economyLabel, KM_PER_MI } from './calc.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV, buildICS, calendarEvents } from './files.js';

const S = () => store.state.settings;
const fmtNum = (n, d = 1) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d });
const read = (form, name) => form.elements[name]?.value ?? '';

/** A text box for a number, with the currency in front or a unit behind. */
export function numberBox(name, value, { unit, isMoney, required, autofocus, placeholder = '', oninput } = {}) {
  return h('span', { class: isMoney ? 'money-in' : 'unit-in' },
    isMoney ? h('span', { class: 'cur' }, currencySymbol(S().currency)) : null,
    h('input', { type: 'text', inputmode: 'decimal', name, value: value ?? '', placeholder, autocomplete: 'off', required, autofocus, oninput }),
    unit ? h('span', { class: 'unit' }, unit) : null);
}
const ODO = { max: 9999999, digits: 1 };

function colourPicker(initial, onPick) {
  let colour = initial;
  const el = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
  const picker = h('input', { type: 'color', value: colour, 'aria-label': 'Any colour', oninput: e => { colour = e.target.value; onPick(colour); draw(); } });
  const draw = () => el.replaceChildren(...COLOURS.map(c => h('button', {
    type: 'button', class: 'swatch', role: 'radio', 'aria-label': c, 'aria-checked': String(c === colour), vars: { '--c': c },
    onclick: () => { colour = c; picker.value = c; onPick(c); draw(); },
  })), h('label', { class: 'swatch picker', title: 'Pick any colour' }, picker));
  draw();
  return el;
}

// ---------- Vehicle ----------

export function vehicleDialog(existing = null) {
  return openDialog(close => {
    const v = existing || { fuel: 'gas', colour: COLOURS[store.state.vehicles.length % COLOURS.length] };
    let colour = v.colour;
    const d = distLabel(S());
    const picks = new Set(STARTER_REMINDERS.map(r => r.key));
    const starterList = h('fieldset', { class: 'field checks' },
      h('legend', { class: 'field-label' }, 'Start with these reminders'),
      h('div', { class: 'check-grid' }, STARTER_REMINDERS.map(r => {
        const miles = S().distanceUnit === 'km' ? Math.round((r.everyMiles * KM_PER_MI) / 500) * 500 : r.everyMiles;
        const every = [miles ? `${fmtNum(miles, 0)} ${d}` : null, r.everyMonths ? `${r.everyMonths} months` : null].filter(Boolean).join(' or ');
        return h('label', { class: 'check', 'data-ev': r.noEV ? 'no' : null },
          h('input', { type: 'checkbox', checked: true, onchange: e => (e.target.checked ? picks.add(r.key) : picks.delete(r.key)) }),
          h('span', null, r.name, h('small', { class: 'muted' }, ` every ${every}`)));
      })),
      h('span', { class: 'field-hint' }, 'Typical intervals. Check your owner’s manual and change them on the vehicle’s page.'));

    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const fuel = read(form, 'fuel');
      const data = { id: existing?.id, colour, fuel };
      for (const k of ['name', 'year', 'make', 'model', 'driver', 'plate', 'vin', 'note']) data[k] = read(form, k);
      if (!existing) {
        data.startOdometer = read(form, 'startOdometer');
        data.startDate = today();
        data.reminders = starterReminders(S(), fuel, [...picks]);
      }
      const saved = store.saveVehicle(data);
      toast(existing ? 'Vehicle saved' : `Added ${saved.name}`);
      close(saved);
      if (!existing) go(`/car/${saved.id}`);
    } },
    dialogHead(existing ? 'Edit vehicle' : 'Add a vehicle', close, h('span', { class: 'dlg-ico' }, icon('car'))),
    h('div', { class: 'grid2' },
      field('Name', h('input', { type: 'text', name: 'name', required: true, maxlength: 60, value: v.name || '', placeholder: 'e.g. Mom’s Civic', autocomplete: 'off', autofocus: true })),
      field('Main driver', h('input', { type: 'text', name: 'driver', maxlength: 60, value: v.driver || '', placeholder: 'Optional', autocomplete: 'off' }))),
    h('div', { class: 'grid3' },
      field('Year', h('input', { type: 'text', inputmode: 'numeric', name: 'year', maxlength: 4, value: v.year ?? '', placeholder: '2019', autocomplete: 'off' })),
      field('Make', h('input', { type: 'text', name: 'make', maxlength: 40, value: v.make || '', placeholder: 'Honda', autocomplete: 'off' })),
      field('Model', h('input', { type: 'text', name: 'model', maxlength: 40, value: v.model || '', placeholder: 'Civic', autocomplete: 'off' }))),
    h('div', { class: 'grid2' },
      field('Runs on', h('select', { name: 'fuel', onchange: e => form.classList.toggle('is-ev', e.target.value === 'electric') },
        Object.entries(FUELS).map(([k, label]) => h('option', { value: k, selected: k === v.fuel }, label)))),
      field('Plate', h('input', { type: 'text', name: 'plate', maxlength: 20, value: v.plate || '', placeholder: 'Optional', autocomplete: 'off' }))),
    field('VIN', h('input', { type: 'text', name: 'vin', maxlength: 17, value: v.vin || '', placeholder: 'Optional. 17 characters, for an exact recall check', autocomplete: 'off', style: { textTransform: 'uppercase' } })),
    existing ? null : field('Odometer now', numberBox('startOdometer', '', { unit: d, placeholder: 'e.g. 45,210' }), 'The reading on the dash today. You can skip it and log it later.'),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colour'), colourPicker(colour, c => { colour = c; })),
    existing ? null : starterList,
    field('Notes', h('textarea', { name: 'note', rows: 2, maxlength: 500, placeholder: 'Tire size, oil type, VIN… anything you look up at the shop' }, v.note || '')),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add vehicle', { kind: 'primary', type: 'submit' })));
    form.classList.toggle('is-ev', v.fuel === 'electric');
    return form;
  }, { label: existing ? 'Edit vehicle' : 'Add a vehicle' });
}

// ---------- Reminder ----------

export function reminderDialog(vehicle, existing = null) {
  return openDialog(close => {
    const r = existing || { everyDist: '', everyMonths: '' };
    const d = distLabel(S());
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const data = { id: existing?.id };
      for (const k of ['name', 'everyDist', 'everyMonths', 'lastDate', 'lastOdo', 'note']) data[k] = read(form, k);
      if (!quantity(data.everyDist) && !quantity(data.everyMonths)) { toast(`Set how often: every so many ${d}, months, or both.`); return; }
      const saved = store.saveReminder(vehicle.id, data);
      toast(existing ? 'Reminder saved' : `Added ${saved.name}`);
      close(saved);
    } },
    dialogHead(existing ? 'Edit reminder' : 'Add a reminder', close, h('span', { class: 'dlg-ico' }, icon('bell'))),
    field('What', h('input', { type: 'text', name: 'name', required: true, maxlength: 60, value: r.name || '', placeholder: 'e.g. Transmission fluid', autocomplete: 'off', autofocus: !existing })),
    h('div', { class: 'grid2' },
      field(`Every (${d})`, numberBox('everyDist', r.everyDist || '', { unit: d, placeholder: 'e.g. 5,000' })),
      field('Or every (months)', numberBox('everyMonths', r.everyMonths || '', { unit: 'months', placeholder: 'e.g. 6' }))),
    h('p', { class: 'field-hint pad-x' }, 'Fill in one or both. With both, it’s due at whichever comes first.'),
    h('h3', { class: 'sub' }, 'Last done before you started logging'),
    h('div', { class: 'grid2' },
      field('On', h('input', { type: 'date', name: 'lastDate', value: r.lastDate || '', max: today() })),
      field('At', numberBox('lastOdo', r.lastOdo ?? '', { unit: d }))),
    h('p', { class: 'field-hint pad-x' }, 'Optional. Once you log a service that includes this, that’s used instead.'),
    field('Notes', h('textarea', { name: 'note', rows: 2, maxlength: 300, placeholder: 'e.g. 0W-20 synthetic, 4.4 qt' }, r.note || '')),
    h('div', { class: 'dlg-actions' },
      existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => {
        const undo = store.removeReminder(vehicle.id, existing.id);
        close();
        toast(`Deleted ${existing.name}`, { action: 'Undo', onAction: () => store.restoreReminder(undo) });
      } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add reminder', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: existing ? 'Edit reminder' : 'Add a reminder' });
}

// ---------- Log entry ----------

const TITLES = { fuel: ['Log a fill-up', 'Edit fill-up', 'fuel'], service: ['Log a service', 'Edit service', 'wrench'], odometer: ['Update odometer', 'Edit odometer reading', 'gauge'] };

/**
 * Adds or edits a log entry. opts: { vehicleId, entry, reminderIds (ticked for a new service) }.
 */
export function entryDialog(kind, { vehicleId, entry = null, reminderIds = [] } = {}) {
  const st = store.state;
  const live = st.vehicles.filter(v => !v.archived || v.id === (entry?.vehicleId || vehicleId));
  if (!live.length) { toast('Add a vehicle first'); return Promise.resolve(); }
  kind = entry?.kind || kind;
  const [newTitle, editTitle, ico] = TITLES[kind];
  return openDialog(close => {
    let vid = entry?.vehicleId || vehicleId || (live.some(v => v.id === st.lastVehicleId) ? st.lastVehicleId : live[0].id);
    const d = distLabel(S());
    const ticked = new Set(entry?.reminderIds || reminderIds);
    const odoHint = h('span', { class: 'field-hint' });
    const priceHint = h('p', { class: 'preview', hidden: true });
    const kindPart = h('div');
    let form;

    const vehicle = () => store.vehicle(vid);
    const drawOdoHint = () => {
      const info = vehicleInfo(vehicle());
      const odo = quantity(read(form, 'odometer'), ODO);
      const others = info.entries.filter(e => e.id !== entry?.id && e.odometer != null);
      const date = read(form, 'date') || today();
      const before = others.filter(e => e.date <= date).reduce((m, e) => Math.max(m, e.odometer), -1);
      const last = others.length ? Math.max(...others.map(e => e.odometer)) : info.odometer;
      if (odo != null && before > odo) { odoHint.className = 'field-hint warn'; odoHint.textContent = `That’s lower than ${fmtNum(before)} ${d}, logged on or before this date. Check for a typo.`; } else {
        odoHint.className = 'field-hint';
        odoHint.textContent = last ? `Last reading: ${fmtNum(last)} ${d}` : 'The reading on the dash.';
      }
    };
    const drawPrice = () => {
      if (kind !== 'fuel') return;
      const vol = quantity(read(form, 'volume')), cost = quantity(read(form, 'cost'));
      priceHint.hidden = !(vol > 0 && cost > 0);
      if (!priceHint.hidden) priceHint.textContent = `That’s ${money(cost / vol)} a ${volLabel(S(), vehicle()) === 'gal' ? 'gallon' : volLabel(S(), vehicle()) === 'L' ? 'litre' : 'kWh'}.`;
    };

    const drawKind = () => {
      const v = vehicle();
      const vl = volLabel(S(), v);
      if (kind === 'fuel') {
        const e = entry || { full: true };
        kindPart.replaceChildren(
          h('div', { class: 'grid2' },
            field(v.fuel === 'electric' ? 'Energy added' : 'Fuel added', numberBox('volume', entry?.volume ?? '', { unit: vl, required: true, placeholder: vl === 'gal' ? 'e.g. 11.2' : '' })),
            field('Total paid', numberBox('cost', entry?.cost ?? '', { isMoney: true, placeholder: '0.00' }))),
          priceHint,
          h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'full', checked: e.full !== false }),
            h('span', null, v.fuel === 'electric' ? 'Charged to full' : 'Filled the tank', h('small', { class: 'muted block' }, 'Fuel economy is worked out between full tanks. Leave it off for a top-up.'))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'missed', checked: !!e.missed }),
            h('span', null, 'I missed logging a fill-up before this one', h('small', { class: 'muted block' }, 'So the gap isn’t counted in fuel economy.'))),
          field('Station', h('input', { type: 'text', name: 'station', maxlength: 60, value: entry?.station || '', placeholder: 'Optional', autocomplete: 'off' }), null, { cls: 'top-gap' }));
      } else if (kind === 'service') {
        kindPart.replaceChildren(
          v.reminders.length ? h('fieldset', { class: 'field checks' },
            h('legend', { class: 'field-label' }, 'What was done'),
            h('div', { class: 'check-grid' }, v.reminders.map(r => h('label', { class: 'check' },
              h('input', { type: 'checkbox', checked: ticked.has(r.id), onchange: ev => (ev.target.checked ? ticked.add(r.id) : ticked.delete(r.id)) }),
              h('span', null, r.name))))) : null,
          field(v.reminders.length ? 'Anything else' : 'What was done', h('input', { type: 'text', name: 'title', maxlength: 120, value: entry?.title || '', placeholder: 'e.g. New battery, alignment', autocomplete: 'off' })),
          h('div', { class: 'grid2' },
            field('Cost', numberBox('cost', entry?.cost ?? '', { isMoney: true, placeholder: '0.00' })),
            field('Shop', h('input', { type: 'text', name: 'shop', maxlength: 60, value: entry?.shop || '', placeholder: 'Optional, or “Did it myself”', autocomplete: 'off' }))));
      } else kindPart.replaceChildren();
      drawPrice();
    };

    form = h('form', { class: 'dlg-body', oninput: () => { drawOdoHint(); drawPrice(); }, onsubmit: e => {
      e.preventDefault();
      if (kind === 'fuel' && !(quantity(read(form, 'volume')) > 0)) { toast('Enter how much fuel you added'); return; }
      if (kind !== 'service' && quantity(read(form, 'odometer'), ODO) == null) { toast('Enter the odometer reading'); return; }
      if (kind === 'service' && !ticked.size && !read(form, 'title')) { toast('Tick or type what was done'); return; }
      const data = { id: entry?.id, vehicleId: vid, kind, date: read(form, 'date'), odometer: read(form, 'odometer'), note: read(form, 'note') };
      if (kind === 'fuel') Object.assign(data, { volume: read(form, 'volume'), cost: read(form, 'cost'), station: read(form, 'station'), full: form.elements.full.checked, missed: form.elements.missed.checked });
      if (kind === 'service') Object.assign(data, { reminderIds: [...ticked], title: read(form, 'title'), cost: read(form, 'cost'), shop: read(form, 'shop') });
      const saved = store.saveEntry(data);
      toast(entry ? 'Saved' : kind === 'fuel' ? 'Fill-up logged' : kind === 'service' ? 'Service logged' : 'Odometer updated');
      close(saved);
    } },
    dialogHead(entry ? editTitle : newTitle, close, h('span', { class: 'dlg-ico' }, icon(ico))),
    live.length > 1 && !entry ? field('Vehicle', h('select', { name: 'vehicle', onchange: e => { vid = e.target.value; ticked.clear(); drawKind(); drawOdoHint(); } },
      live.map(v => h('option', { value: v.id, selected: v.id === vid }, v.name)))) : null,
    h('div', { class: 'grid2' },
      field('Date', h('input', { type: 'date', name: 'date', required: true, value: entry?.date || today(), max: kind === 'service' ? null : today() })),
      field(kind === 'service' ? 'Odometer (optional)' : 'Odometer', numberBox('odometer', entry?.odometer ?? '', { unit: d, autofocus: true, placeholder: kind === 'service' ? 'Needed for mileage reminders' : '' }), odoHint)),
    kindPart,
    field('Notes', h('textarea', { name: 'note', rows: 2, maxlength: 500, placeholder: 'Optional' }, entry?.note || '')),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(entry ? 'Save' : 'Log it', { kind: 'primary', type: 'submit' })));
    drawKind();
    queueMicrotask(drawOdoHint);
    return form;
  }, { label: entry ? editTitle : newTitle });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = S();
    const t = today();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!(await confirmDialog('Restoring replaces the vehicles and log in this browser with the ones in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${n} vehicle${n === 1 ? '' : 's'}`);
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

    const unitsNote = h('p', { class: 'muted small' }, 'Changing units converts everything you’ve logged, so 45,000 mi becomes 72,420 km.');
    const soonBox = numberBox('soonDist', st.soonDist, { unit: distLabel(st), oninput: e => { const n = quantity(e.target.value, { digits: 0 }); if (n != null) store.setSettings({ soonDist: n }); } });
    const econ = h('div', { class: 'field' });
    const drawEcon = () => {
      const now = S();
      econ.replaceChildren(h('span', { class: 'field-label' }, 'Fuel economy as'),
        segmented([['dpv', economyLabel({ ...now, economy: 'dpv' })], ['per100', economyLabel({ ...now, economy: 'per100' })]], now.economy, v => store.setSettings({ economy: v }), { label: 'Fuel economy as', small: true }));
    };
    drawEcon();
    const units = h('div', null,
      h('div', { class: 'grid2' },
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Distance'),
          segmented([['mi', 'Miles'], ['km', 'Kilometres']], st.distanceUnit, v => { store.setSettings({ distanceUnit: v }); soonBox.querySelector('input').value = S().soonDist; soonBox.querySelector('.unit').textContent = v; drawEcon(); }, { label: 'Distance', small: true })),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Fuel'),
          segmented([['gal', 'Gallons'], ['L', 'Litres']], st.volumeUnit, v => { store.setSettings({ volumeUnit: v }); drawEcon(); }, { label: 'Fuel', small: true }))),
      econ);

    const events = calendarEvents(store.state).length;
    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close),
      h('section', { class: 'set' },
        h('h3', null, icon('road'), 'Units'),
        units, unitsNote,
        field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
          Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`))), null, { cls: 'top-gap' })),
      h('section', { class: 'set' },
        h('h3', null, icon('bell'), 'Due soon means'),
        h('div', { class: 'grid2' },
          field('Within', soonBox),
          field('Or within', numberBox('soonDays', st.soonDays, { unit: 'days', oninput: e => { const n = quantity(e.target.value, { digits: 0 }); if (n != null) store.setSettings({ soonDays: n }); } }))),
        h('p', { class: 'muted small' }, 'Reminders inside either limit show as due soon on the overview.')),
      h('section', { class: 'set' },
        h('h3', null, icon('sparkle'), 'Look'),
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colours'), swatches),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
            segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => setPref('mode', v), { label: 'Light or dark' })))),
      h('section', { class: 'set' },
        h('h3', null, icon('calendarPlus'), 'Calendar'),
        h('p', { class: 'muted small' }, 'Put every reminder’s due date in Google Calendar, Apple Calendar or Outlook, with an alert a week before. Download it again after logging a service, and importing it moves the dates rather than adding copies.'),
        h('div', { class: 'row-actions' },
          button(`Download calendar file (.ics)${events ? ` · ${events}` : ''}`, { kind: 'small', ico: 'calendar', disabled: !events, onclick: () => {
            downloadFile(`vehicle-log-${t}.ics`, buildICS(store.state), 'text/calendar');
            toast('Calendar file downloaded. Open it to add the reminders.');
          } }))),
      h('section', { class: 'set' },
        h('h3', null, icon('download'), 'Your data'),
        h('p', { class: 'muted small' }, 'Everything is saved in this browser only. Download a backup now and then, and use it to move to another device. To keep family phones in step, use Share with family (the people button at the top).'),
        h('div', { class: 'row-actions' },
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`vehicle-log-${t}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions' },
          button('Log as a spreadsheet (.csv)', { kind: 'small ghost', ico: 'table', disabled: !store.state.entries.length, onclick: () => {
            downloadFile(`vehicle-log-${t}.csv`, toCSV(store.state), 'text/csv');
            toast('Spreadsheet downloaded');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('This removes every vehicle and its whole log from this browser. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
              store.clear(); close(); toast('Everything deleted'); go('/');
            }
          } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
