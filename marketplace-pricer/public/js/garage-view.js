// The Garage sale page: add things fast, print price stickers, and on the day
// tap what sells to keep a running total.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, toast, plural, openDialog, dialogHead, field } from './ui.js';
import { CATEGORIES } from './pricing.js';
import { quantity } from './store.js';
import { currencySymbol } from './money.js';
import { GARAGE, STICKER_SIZES, perSheet, parseQuickList, parsePlain, stickerList, sheets, garageOpen, matchGarage, saleDay } from './garage.js';

const S = () => store.state.settings;
let mode = 'prep';
let query = '';
let plainText = '';
let quickText = '';
let skip = 0;

/** A price as people write it on a sticker: $5, $2.50. */
const tagPrice = n => money(n, { round: Number.isInteger(n) });

// ---------- Printing ----------

function printStickers(list) {
  const size = STICKER_SIZES[S().stickerSize];
  const note = S().stickerNote;
  const pages = sheets(list, S().stickerSize, skip);
  if (!pages.length) { toast('Tick some items or add plain stickers first.'); return; }
  const area = h('div', { id: 'print-area', class: `sticker-print size-${S().stickerSize}` },
    pages.map(cells => h('div', { class: 'sheet', vars: { '--top': `${size.top}in`, '--left': `${size.left}in`, '--w': `${size.w}in`, '--h': `${size.h}in`, '--gap': `${size.gapX}in`, '--cols': String(size.cols) } },
      cells.map(c => h('div', { class: 'sticker' }, c ? [
        h('span', { class: 'st-price' }, c.price > 0 ? tagPrice(c.price) : `${currencySymbol(S().currency)}____`),
        c.name ? h('span', { class: 'st-name' }, c.name) : null,
        h('span', { class: 'st-foot' }, [c.code != null ? `#${c.code}` : '', note].filter(Boolean).join(' · ')),
      ] : null)))));
  document.getElementById('print-area')?.remove();
  document.body.append(area);
  const done = () => { area.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  print();
}

// ---------- Before the sale ----------

function quickAdd() {
  const preview = h('ul', { class: 'pick-rows quick-preview', 'aria-live': 'polite' });
  const drawPreview = () => {
    const rows = parseQuickList(quickText);
    preview.replaceChildren(...rows.slice(0, 50).map(r => h('li', { class: 'sold-today' },
      h('span', { class: 'grow' }, r.name),
      h('span', { class: r.price > 0 ? 'num strong' : 'muted small' }, r.price > 0 ? tagPrice(r.price) : 'no price'))));
    if (rows.length > 50) preview.append(h('li', { class: 'muted small' }, `And ${rows.length - 50} more.`));
  };
  const box = h('textarea', { rows: 5, 'data-key': 'quick', oninput: e => { quickText = e.target.value; drawPreview(); }, placeholder: 'Lamp $5\nBox of books, 2\niPhone 12 - $150\nPicture frames: 1.50' }, quickText);
  drawPreview();
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'Add things fast')),
    h('p', { class: 'muted small' }, 'One thing per line. Put the price after a $, a comma or a dash, so “iPhone 12, $150” stays an iPhone 12. Check the list below, then add. They go straight into the garage sale, off your online sale page.'),
    box,
    preview,
    h('div', { class: 'row-actions' }, button('Add to the sale', { kind: 'primary', ico: 'plus', onclick: () => {
      const n = store.addGarageItems(box.value);
      if (n) { box.value = ''; quickText = ''; drawPreview(); toast(`Added ${plural(n, 'item')} to the garage sale`); } else toast('Type one thing per line, like “Lamp $5”.');
    } })));
}

function stickerCard() {
  const s = S();
  const open = store.state.items.filter(i => i.status !== 'sold');
  const inSale = garageOpen(store.state.items);
  const plain = parsePlain(plainText);
  const count = inSale.length + plain.reduce((n, p) => n + p.count, 0);
  const per = perSheet(s.stickerSize);
  const sheetCount = count ? Math.ceil((count + Math.min(skip, per - 1)) / per) : 0;

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('printer'), 'Price stickers'), h('span', { class: 'spacer' }),
      h('span', { class: 'muted small' }, `${inSale.length} of ${open.length} in the sale`)),
    open.length
      ? [h('div', { class: 'row-actions' },
        button('Tick all', { kind: 'small', onclick: () => store.setGarage(open.map(i => i.id), true) }),
        button('Untick all', { kind: 'small ghost', onclick: () => store.setGarage(open.map(i => i.id), false) })),
      h('ul', { class: 'pick-rows' }, open.map(i => h('li', null,
        h('label', { class: 'check pick' },
          h('input', { type: 'checkbox', checked: i.garage, onchange: e => store.setGarage([i.id], e.target.checked) }),
          h('span', { class: 'thumb', 'aria-hidden': 'true' }, i.photo ? h('img', { src: i.photo, alt: '' }) : CATEGORIES[i.category].emoji),
          h('span', { class: 'grow' }, i.name, i.garage && i.code != null ? h('span', { class: 'muted small' }, ` · #${i.code}`) : null),
          h('span', { class: 'num strong' }, i.price > 0 ? tagPrice(i.price) : 'no price')))))]
      : h('p', { class: 'muted' }, 'Nothing for sale yet. Add things above.'),
    h('div', { class: 'grid2' },
      field('Sticker sheet', h('select', { onchange: e => store.setSettings({ stickerSize: e.target.value }) },
        Object.entries(STICKER_SIZES).map(([k, z]) => h('option', { value: k, selected: k === s.stickerSize }, z.label)))),
      field('Small print on each sticker', h('input', { type: 'text', maxlength: 30, 'data-key': 'stickerNote', value: s.stickerNote, oninput: e => store.setSettings({ stickerNote: e.target.value }) }))),
    h('div', { class: 'grid2' },
      field('Plain price stickers', h('input', { type: 'text', 'data-key': 'plain', value: plainText, placeholder: '1 x 20, 5 x 10', oninput: e => { plainText = e.target.value; rerender(); } }),
        'Price x how many, for things you don’t list one by one.'),
      field('Skip stickers already used', h('input', { type: 'number', min: 0, max: per - 1, 'data-key': 'skip', value: String(skip), oninput: e => { skip = Math.max(0, Math.min(per - 1, Number(e.target.value) || 0)); rerender(); } }),
        'To start part way down a sheet you’ve used before.')),
    h('div', { class: 'row-actions' },
      button(count ? `Print ${plural(count, 'sticker')}` : 'Print stickers', { kind: 'primary', ico: 'printer', disabled: !count, onclick: () => printStickers(stickerList(inSale, plain)) }),
      count ? h('span', { class: 'muted small' }, plural(sheetCount, 'sheet')) : null),
    h('p', { class: 'field-hint warn' }, 'In the print window, set the scale to 100% (or “Actual size”) and turn off “Fit to page”, or the stickers won’t line up with the sheet.'));
}

// ---------- Sale day ----------

function soldToast(name, price, before) {
  toast(`Sold ${name} for ${tagPrice(price)}`, { action: 'Undo', onAction: () => store.undoGarage(before) });
}

function otherPrice(item) {
  return openDialog(close => {
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const price = quantity(form.elements.price.value);
      if (price == null) return;
      const before = store.sellGarage(item.id, price);
      if (before) soldToast(item.name, price, before);
      close();
    } },
    dialogHead(`Sell ${item.name}`, close),
    field('Sold for', h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(S().currency)),
      h('input', { type: 'text', inputmode: 'decimal', name: 'price', value: item.price || '', required: true, autofocus: true, autocomplete: 'off' })),
    `The sticker says ${item.price > 0 ? tagPrice(item.price) : 'no price'}.`),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }), button('Sold', { kind: 'primary', type: 'submit', ico: 'check' })));
    return form;
  }, { label: 'Sell for a different price' });
}

function quickSaleRow() {
  const amt = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Amount', placeholder: 'Other', class: 'quick-amt' });
  const sell = (amount, note) => {
    const before = store.quickSale(amount, note);
    if (before) soldToast(note || 'something', quantity(amount), before); else toast('Enter an amount over 0.');
  };
  return h('div', { class: 'quick-sale' },
    h('span', { class: 'muted small' }, 'Sold something without a sticker?'),
    [1, 2, 5, 10].map(n => button(tagPrice(n), { kind: 'small soft', onclick: () => sell(n) })),
    h('form', { class: 'quick-form', onsubmit: e => { e.preventDefault(); sell(amt.value); amt.value = ''; } }, amt, button('Add', { kind: 'small', type: 'submit' })));
}

function saleDayView() {
  const t = today();
  const day = saleDay(store.state.items, t);
  const open = garageOpen(store.state.items);
  const shown = open.filter(i => matchGarage(i, query));
  return h('div', { class: 'stack' },
    h('section', { class: 'card earn' },
      h('div', { class: 'earn-top' },
        h('span', { class: 'label' }, 'Taken today'),
        h('span', { class: 'hero-num num' }, money(day.total)),
        h('span', { class: 'muted' }, `${plural(day.count, 'sale')} · ${plural(open.length, 'item')} left`)),
      quickSaleRow()),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('tag'), 'Tap what sells'), h('span', { class: 'spacer' }),
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr' }, 'Find by name or sticker number'),
          h('input', { type: 'search', placeholder: 'Name or #', value: query, 'data-key': 'gsearch', oninput: e => { query = e.target.value; rerender(); } }))),
      shown.length
        ? h('ul', { class: 'tally' }, shown.map(i => h('li', null,
          h('button', { type: 'button', class: 'tally-btn', 'aria-label': `Sold ${i.name} for ${tagPrice(i.price)}`, onclick: () => { const b = store.sellGarage(i.id); if (b) soldToast(i.name, i.price, b); } },
            h('span', { class: 'tally-price num' }, i.price > 0 ? tagPrice(i.price) : '–'),
            h('span', { class: 'tally-name' }, i.name),
            i.code != null ? h('span', { class: 'muted small' }, `#${i.code}`) : null),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Sold for a different price', 'aria-label': `${i.name} sold for a different price`, onclick: () => otherPrice(i) }, icon('edit')))))
        : h('p', { class: 'muted empty' }, open.length ? `Nothing matches “${query.trim()}”.` : 'Everything in the sale has sold, or nothing is in it yet. Tick items under Before the sale.')),
    day.count ? h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('check'), 'Sold today')),
      h('ul', { class: 'pick-rows' }, day.sales.map(i => h('li', { class: 'sold-today' },
        h('span', { class: 'grow' }, i.name, i.price !== i.soldPrice && i.price > 0 ? h('span', { class: 'muted small' }, ` · sticker ${tagPrice(i.price)}`) : null),
        h('span', { class: 'num strong' }, tagPrice(i.soldPrice)),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Not sold after all', 'aria-label': `Undo the sale of ${i.name}`, onclick: () => {
          if (i.quick) { const undo = store.removeItem(i.id); toast(`Removed ${i.name}`, { action: 'Undo', onAction: () => store.restoreItem(undo) }); } else { store.setStatus(i.id, 'listed'); toast(`${i.name} is back in the sale`); }
        } }, icon('undo')))))) : null);
}

export function garage() {
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Garage sale' }, [['prep', 'Before the sale'], ['day', 'Sale day']].map(([v, label]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(mode === v), class: mode === v ? 'on' : '', onclick: () => { mode = v; rerender(); },
  }, label)));
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, GARAGE), h('p', { class: 'muted' }, mode === 'prep' ? 'Price everything and print stickers before the day.' : 'Tap each thing as it sells. Sales count in Sold & earnings.')),
      h('div', { class: 'row-actions' }, seg)),
    mode === 'prep' ? [quickAdd(), stickerCard()] : saleDayView());
}
