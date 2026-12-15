// Dialogs: add or edit an item, mark one sold, and Settings.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, confirmDialog, field, segmented, toast, downloadFile } from './ui.js';
import { quantity } from './store.js';
import { CONDITIONS, CATEGORIES, PLACES, suggestPrice, netOf } from './pricing.js';
import { CURRENCIES, currencySymbol } from './money.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { toCSV } from './files.js';
import { shrinkPhoto } from './photo.js';

const settings = () => store.state.settings;

/** A text box for a number, with the currency in front or a unit behind. */
function numberBox(name, value, { unit, isMoney, required, autofocus, placeholder = '0', oninput } = {}) {
  return h('span', { class: isMoney ? 'money-in' : 'unit-in' },
    isMoney ? h('span', { class: 'cur' }, currencySymbol(settings().currency)) : null,
    h('input', { type: 'text', inputmode: 'decimal', name, value: value ?? '', placeholder, autocomplete: 'off', required, autofocus, oninput }),
    unit ? h('span', { class: 'unit' }, unit) : null);
}
const read = (form, name) => form.elements[name]?.value ?? '';
const placeSelect = (name, value) => h('select', { name },
  h('option', { value: '' }, 'Not set'),
  PLACES.map(p => h('option', { value: p, selected: p === value }, p)));

/** Removes an item, with Undo on the toast. */
export async function deleteItem(item) {
  const undo = store.removeItem(item.id);
  if (undo) toast(`Deleted ${item.name}`, { action: 'Undo', onAction: () => store.restoreItem(undo) });
}

// ---------- Add or edit an item ----------

/** Adds or edits an item. `start`: details to fill in a new one with (from another tool). */
export function itemDialog(existing = null, start = null) {
  return openDialog(close => {
    const it = existing || { condition: 'good', category: 'other', status: 'listed', listedDate: today(), onPage: true, ...(start || {}) };
    let condition = it.condition;
    let status = it.status;
    let photo = it.photo || '';
    let form, condHint;

    // Photo
    const photoBox = h('div', { class: 'photo-field' });
    const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try { photo = await shrinkPhoto(file); drawPhoto(); } catch (err) { toast(err.message); }
    } });
    const drawPhoto = () => photoBox.replaceChildren(
      h('div', { class: 'photo-thumb' }, photo ? h('img', { src: photo, alt: '' }) : h('span', { 'aria-hidden': 'true' }, CATEGORIES[read(form, 'category') || it.category]?.emoji || '📦')),
      h('div', { class: 'stack-sm' },
        h('div', { class: 'row-actions' },
          button(photo ? 'Change photo' : 'Add a photo', { kind: 'small', ico: 'camera', onclick: () => fileIn.click() }),
          photo ? button('Remove', { kind: 'small ghost', onclick: () => { photo = ''; drawPhoto(); } }) : null),
        h('span', { class: 'field-hint' }, 'Shown on the downloaded sale page. It’s shrunk and saved in this browser only.')),
      fileIn);

    // The price helper
    const helper = h('div', { class: 'helper' });
    const drawHelper = () => {
      const paid = quantity(read(form, 'paid'));
      const years = quantity(read(form, 'years'), { max: 100, digits: 1 }) || 0;
      const s = suggestPrice({ paid, years, condition });
      if (!s) {
        helper.replaceChildren(icon('sparkle'), h('span', null, 'Enter what it cost new to get a suggested price.'));
        return;
      }
      helper.replaceChildren(icon('sparkle'),
        h('span', { class: 'grow' }, `In ${CONDITIONS[condition].label.toLowerCase()} condition, this often sells for about `,
          h('strong', { class: 'num' }, money(s.fair, { round: true })), '. List at ', h('strong', { class: 'num' }, money(s.ask, { round: true })),
          ' to leave room for offers, and take no less than ', h('strong', { class: 'num' }, money(s.floor, { round: true })), '.'),
        button('Use these', { kind: 'small soft', onclick: () => {
          form.elements.price.value = s.ask; form.elements.floor.value = s.floor;
          form.elements.price.dispatchEvent(new Event('input', { bubbles: true }));
        } }));
    };

    // Sold details only show for sold items.
    const soldBox = h('div', { class: 'sold-box' });
    const drawSold = () => {
      soldBox.hidden = status !== 'sold';
      if (status !== 'sold' || soldBox.childElementCount) return;
      soldBox.append(h('div', { class: 'grid2' },
        field('Sold for', numberBox('soldPrice', it.soldPrice ?? it.price ?? '', { isMoney: true })),
        field('Sold on', h('input', { type: 'date', name: 'soldDate', value: it.soldDate || today(), max: today() }))),
      field('Fees', numberBox('fees', it.fees ?? '', { isMoney: true }), 'What the site kept, plus any shipping you paid. 0 for a cash sale.'));
    };

    const floorWarn = h('span', { class: 'field-hint' });
    const checkFloor = () => {
      const p = quantity(read(form, 'price')), f = quantity(read(form, 'floor'));
      floorWarn.className = `field-hint${p != null && f != null && f > p ? ' warn' : ''}`;
      floorWarn.textContent = p != null && f != null && f > p ? 'This is higher than the asking price.' : 'Only you see this. Handy when offers come in.';
    };

    form = h('form', { class: 'dlg-body', oninput: () => { drawHelper(); checkFloor(); }, onsubmit: e => {
      e.preventDefault();
      const data = {
        id: existing?.id,
        name: read(form, 'name'), category: read(form, 'category'), condition, status,
        price: read(form, 'price'), floor: read(form, 'floor'), paid: read(form, 'paid'), years: read(form, 'years'),
        where: read(form, 'where'), listedDate: read(form, 'listedDate') || today(), description: read(form, 'description'),
        onPage: form.elements.onPage.checked, photo,
      };
      if (status === 'sold') Object.assign(data, { soldPrice: read(form, 'soldPrice'), soldDate: read(form, 'soldDate'), fees: read(form, 'fees') });
      const saved = store.saveItem(data);
      toast(existing ? 'Saved' : `Added ${saved.name}`);
      close(saved);
    } },
    dialogHead(existing ? 'Edit item' : 'Add an item', close, h('span', { class: 'dlg-ico' }, icon('tag'))),
    start?.from ? h('p', { class: 'muted small' }, icon('tag'), ` Filled in from ${start.from}. Check the details, then add it.`) : null,
    photoBox,
    h('div', { class: 'grid2' },
      field('What is it?', h('input', { type: 'text', name: 'name', required: true, maxlength: 80, value: it.name || '', placeholder: 'e.g. Oak dining table', autocomplete: 'off', autofocus: !existing })),
      field('Category', h('select', { name: 'category', onchange: drawPhoto },
        Object.entries(CATEGORIES).map(([k, c]) => h('option', { value: k, selected: k === it.category }, `${c.emoji} ${c.label}`))))),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Condition'),
      segmented(Object.entries(CONDITIONS).map(([k, c]) => [k, c.label]), condition, v => { condition = v; drawHelper(); condHint.textContent = CONDITIONS[v].hint; }, { label: 'Condition', small: true }),
      h('span', { class: 'field-hint', ref: el => { condHint = el; } }, CONDITIONS[condition].hint)),
    h('div', { class: 'grid2' },
      field('What it cost new', numberBox('paid', it.paid ?? '', { isMoney: true, placeholder: 'Optional' }), 'For the price helper and to see what you got back.'),
      field('How old', numberBox('years', it.years ?? '', { unit: 'years', placeholder: 'Optional' }))),
    helper,
    h('div', { class: 'grid2' },
      field('Asking price', numberBox('price', it.price ?? '', { isMoney: true, required: true })),
      field('Lowest you’ll take', numberBox('floor', it.floor ?? '', { isMoney: true, placeholder: 'Optional' }), floorWarn)),
    h('div', { class: 'grid2' },
      field('Where it’s listed', placeSelect('where', it.where)),
      field('Listed since', h('input', { type: 'date', name: 'listedDate', value: it.listedDate || today(), max: today() }))),
    field('Description', h('textarea', { name: 'description', maxlength: 1000, rows: 3, placeholder: 'Size, brand, what’s included, pickup or delivery…' }, it.description || '')),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Status'),
      segmented([['listed', 'For sale'], ['pending', 'Pending'], ['sold', 'Sold']], status, v => { status = v; drawSold(); }, { label: 'Status' })),
    soldBox,
    h('label', { class: 'check pad' }, h('input', { type: 'checkbox', name: 'onPage', checked: it.onPage !== false }),
      h('span', null, 'Show on my sale page')),
    h('div', { class: 'dlg-actions' },
      existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { close(); deleteItem(existing); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add item', { kind: 'primary', type: 'submit' })));
    queueMicrotask(() => { drawPhoto(); drawHelper(); drawSold(); checkFloor(); });
    return form;
  }, { label: existing ? 'Edit item' : 'Add an item', wide: true });
}

// ---------- Mark as sold ----------

export function soldDialog(item) {
  return openDialog(close => {
    const preview = h('p', { class: 'preview' });
    let form;
    const draw = () => {
      const x = { soldPrice: quantity(read(form, 'soldPrice')) ?? 0, fees: quantity(read(form, 'fees')) ?? 0 };
      const kept = netOf(x);
      const bits = [`You keep ${money(kept)}`];
      if (item.price > 0) bits.push(`${Math.round((x.soldPrice / item.price) * 100)}% of your asking price`);
      if (item.paid > 0) bits.push(`${Math.round((kept / item.paid) * 100)}% of what it cost new`);
      preview.textContent = `${bits.join(' · ')}.`;
    };
    form = h('form', { class: 'dlg-body', oninput: draw, onsubmit: e => {
      e.preventDefault();
      store.markSold(item.id, { soldPrice: read(form, 'soldPrice'), soldDate: read(form, 'soldDate'), fees: read(form, 'fees'), where: read(form, 'where') });
      toast(`Sold! ${item.name} is in your earnings.`);
      close(true);
    } },
    dialogHead(`Sold: ${item.name}`, close, h('span', { class: 'dlg-ico' }, icon('check'))),
    h('div', { class: 'grid2' },
      field('Sold for', numberBox('soldPrice', item.price || '', { isMoney: true, required: true, autofocus: true })),
      field('Sold on', h('input', { type: 'date', name: 'soldDate', value: today(), max: today(), required: true }))),
    h('div', { class: 'grid2' },
      field('Where', placeSelect('where', item.where)),
      field('Fees', numberBox('fees', '', { isMoney: true }), 'What the site kept, plus shipping you paid.')),
    preview,
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button('Mark as sold', { kind: 'primary', type: 'submit', ico: 'check' })));
    queueMicrotask(draw);
    return form;
  }, { label: 'Mark as sold' });
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const st = settings();
    const t = today();
    const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const n = store.importJSON(await file.text());
        close();
        toast(`Restored ${n} item${n === 1 ? '' : 's'}`);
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
        h('h3', null, icon('tag'), 'Selling'),
        h('div', { class: 'grid2' },
          field('Currency', h('select', { onchange: e => store.setSettings({ currency: e.target.value }) },
            Object.entries(CURRENCIES).map(([k, label]) => h('option', { value: k, selected: k === st.currency }, `${k} · ${label}`)))),
          field('Suggest a price drop after', numberBox('staleDays', st.staleDays, { unit: 'days', oninput: e => {
            const v = quantity(e.target.value, { max: 365, digits: 0 });
            if (v >= 1) store.setSettings({ staleDays: v });
          } }), 'Items with no price change for this long get a nudge.'))),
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
          button('Download backup', { kind: 'small', ico: 'download', onclick: () => { downloadFile(`marketplace-pricer-${t}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }),
          fileIn),
        h('div', { class: 'row-actions' },
          button('Items as a spreadsheet (.csv)', { kind: 'small ghost', ico: 'table', disabled: !store.state.items.length, onclick: () => {
            downloadFile(`marketplace-items-${t}.csv`, toCSV(store.state.items, { currency: st.currency }), 'text/csv');
            toast('Spreadsheet downloaded');
          } })),
        h('div', { class: 'row-actions danger-zone' },
          button('Delete everything', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('This removes every item, sold or not, from this browser. Download a backup first if you might want them back.', { title: 'Delete everything?', ok: 'Delete everything' })) {
              store.clear(); close(); toast('Everything deleted');
            }
          } }))));
  }, { label: 'Settings' }).then(() => rerender());
}
