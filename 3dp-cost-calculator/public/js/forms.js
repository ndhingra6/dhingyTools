// Dialogs: add or edit a printer or a filament, and Settings.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile } from './ui.js';
import { MATERIALS, quantity, normalizePrinter, normalizeFilament } from './store.js';
import { pricePerGram, wearPerHour } from './cost.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV } from './files.js';

const settings = () => store.state.settings;
const rate = n => (n > 0 && n < 0.1
  ? new Intl.NumberFormat(undefined, { style: 'currency', currency: settings().currency, minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(n)
  : money(n));

/** A text box for a number, with the currency in front or a unit behind. */
function numberBox(name, value, { unit, isMoney, required, autofocus, placeholder = '0', oninput } = {}) {
  return h('span', { class: isMoney ? 'money-in' : 'unit-in' },
    isMoney ? h('span', { class: 'cur' }, currencySymbol(settings().currency)) : null,
    h('input', { type: 'text', inputmode: 'decimal', name, value: value ?? '', placeholder, autocomplete: 'off', required, autofocus, oninput }),
    unit ? h('span', { class: 'unit' }, unit) : null);
}
const read = (form, name) => form.elements[name]?.value ?? '';

// ---------- Printer ----------

export function printerDialog(existing = null) {
  return openDialog(close => {
    const p = existing || { watts: '', price: '', lifeHours: 5000, maintPerHour: 0.03 };
    const preview = h('p', { class: 'preview' });
    let form;
    const draw = () => {
      const x = normalizePrinter({ watts: read(form, 'watts'), price: read(form, 'price'), lifeHours: read(form, 'lifeHours'), maintPerHour: read(form, 'maintPerHour') });
      preview.textContent = `An hour of printing costs ${rate(wearPerHour(x))} in wear and ${rate((x.watts / 1000) * settings().kwhPrice)} in electricity (at ${rate(settings().kwhPrice)} a kWh).`;
    };
    form = h('form', { class: 'dlg-body', oninput: draw, onsubmit: e => {
      e.preventDefault();
      const data = { id: existing?.id };
      for (const k of ['name', 'watts', 'price', 'lifeHours', 'maintPerHour']) data[k] = read(form, k);
      const saved = store.savePrinter(data);
      toast(existing ? 'Printer saved' : `Added ${saved.name}`);
      close(saved);
    } },
    dialogHead(existing ? 'Edit printer' : 'Add a printer', close, h('span', { class: 'dlg-ico' }, icon('printer'))),
    field('Name', h('input', { type: 'text', name: 'name', required: true, maxlength: 60, value: existing?.name || '', placeholder: 'e.g. Workshop printer', autocomplete: 'off', autofocus: true })),
    h('div', { class: 'grid2' },
      field('Power while printing', numberBox('watts', p.watts, { unit: 'W', required: true }), 'The average draw, not the power supply’s rating. 90–150 W is common.'),
      field('What it cost', numberBox('price', p.price, { isMoney: true }), 'Include upgrades like a hardened nozzle or enclosure.')),
    h('div', { class: 'grid2' },
      field('Expected life', numberBox('lifeHours', p.lifeHours, { unit: 'hours' }), 'Hours of printing before it’s worn out or replaced.'),
      field('Upkeep per hour', numberBox('maintPerHour', p.maintPerHour, { isMoney: true }), 'Nozzles, belts, plates, fans: a year’s spend ÷ hours printed.')),
    preview,
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add printer', { kind: 'primary', type: 'submit' })));
    queueMicrotask(draw);
    return form;
  }, { label: existing ? 'Edit printer' : 'Add a printer' });
}

// ---------- Filament ----------

const COLOURS = ['#2b2b2b', '#f2f2f2', '#8a8a8a', '#d23b2f', '#f08a24', '#f2c230', '#3d9a4a', '#2f6fd1', '#7b4bc9', '#e07ab4', '#8b5a2b', '#c9b48a'];

export function filamentDialog(existing = null) {
  return openDialog(close => {
    const f = existing || { material: 'PLA', colour: '#2b2b2b', spoolPrice: '', spoolGrams: 1000 };
    let colour = f.colour;
    const preview = h('p', { class: 'preview' });
    let form;
    const draw = () => {
      const x = normalizeFilament({ spoolPrice: read(form, 'spoolPrice'), spoolGrams: read(form, 'spoolGrams') });
      preview.textContent = `${rate(pricePerGram(x))} a gram, so a 100 g print uses ${money(pricePerGram(x) * 100)} of filament.`;
    };
    const picker = h('input', { type: 'color', value: colour, 'aria-label': 'Any colour', oninput: e => { colour = e.target.value; drawSwatches(); } });
    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
    const drawSwatches = () => swatches.replaceChildren(...COLOURS.map(c => h('button', {
      type: 'button', class: 'swatch', role: 'radio', 'aria-label': c, 'aria-checked': String(c === colour), vars: { '--c': c },
      onclick: () => { colour = c; picker.value = c; drawSwatches(); },
    })), h('label', { class: 'swatch picker', title: 'Pick any colour' }, picker));
    drawSwatches();

    form = h('form', { class: 'dlg-body', oninput: draw, onsubmit: e => {
      e.preventDefault();
      const saved = store.saveFilament({ id: existing?.id, name: read(form, 'name'), material: read(form, 'material'), colour, spoolPrice: read(form, 'spoolPrice'), spoolGrams: read(form, 'spoolGrams') });
      toast(existing ? 'Filament saved' : `Added ${saved.material} ${saved.name}`);
      close(saved);
    } },
    dialogHead(existing ? 'Edit filament' : 'Add a filament', close, h('span', { class: 'dlg-ico' }, icon('spool'))),
    h('div', { class: 'grid2' },
      field('Material', h('select', { name: 'material' }, MATERIALS.map(m => h('option', { value: m, selected: m === f.material }, m)))),
      field('Name or colour', h('input', { type: 'text', name: 'name', required: true, maxlength: 60, value: existing?.name || '', placeholder: 'e.g. Galaxy black', autocomplete: 'off', autofocus: true }))),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Colour'), swatches),
    h('div', { class: 'grid2' },
      field('Spool price', numberBox('spoolPrice', f.spoolPrice, { isMoney: true, required: true }), 'Shipping included, if you paid it.'),
      field('Filament on the spool', numberBox('spoolGrams', f.spoolGrams, { unit: 'g', required: true }), 'Without the empty spool. Most are 1,000 g.')),
    preview,
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add filament', { kind: 'primary', type: 'submit' })));
    queueMicrotask(draw);
    return form;
  }, { label: existing ? 'Edit filament' : 'Add a filament' });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = settings();
    const t = today();
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        if (!(await confirmDialog('Restoring replaces the printers, filaments and saved prints in this browser with the ones in the file.', { title: 'Replace what’s here?', ok: 'Replace' }))) return;
        const n = store.importJSON(text);
        close();
        toast(`Restored ${n} saved print${n === 1 ? '' : 's'}`);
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

    // Rates save as you type (when they read as a number).
    const rateBox = (key, opts) => numberBox(key, st[key], { ...opts, oninput: e => {
      const v = quantity(e.target.value, { max: key === 'markup' ? 10000 : key === 'failRate' ? 100 : 1e9 });
      if (v != null) store.setSettings({ [key]: v });
    } });

    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close),
      h('section', { class: 'set' },
        h('h3', null, icon('bolt'), 'Your rates'),
        h('div', { class: 'grid2' },
          field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
            Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`)))),
          field('Electricity per kWh', rateBox('kwhPrice', { isMoney: true }), 'From your power bill. Include delivery charges if they go up with use.')),
        h('div', { class: 'grid2' },
          field('Your time per hour', rateBox('labourRate', { isMoney: true }), 'For finishing work: supports, sanding, packing.'),
          h('div', { class: 'grid2 tight' },
            field('Failed-print buffer', rateBox('failRate', { unit: '%' })),
            field('Markup', rateBox('markup', { unit: '%' })))),
        h('p', { class: 'muted small' }, 'The buffer and markup are the starting values for new calculations. Saved prints keep the rates they were saved with.')),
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
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`3dp-costs-${t}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions' },
          button('Saved prints as a spreadsheet (.csv)', { kind: 'small ghost', ico: 'table', disabled: !store.state.prints.length, onclick: () => {
            downloadFile(`3dp-prints-${t}.csv`, toCSV(store.state.prints, { currency: st.currency }), 'text/csv');
            toast('Spreadsheet downloaded');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('This removes every saved print, printer and filament from this browser and puts back the starting ones. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
              store.clear(); close(); toast('Everything deleted');
            }
          } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
