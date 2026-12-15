// The customer quote page, and making a quote from a calculation.
import { store, today, money, go } from './ctx.js';
import { h, icon, button, linkButton, openDialog, dialogHead, field, toast, confirmDialog } from './ui.js';
import { quoteNo, quoteTotals, quoteText, addDays } from './quote.js';
import { currencySymbol } from './money.js';

const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Puts lines on a quote: added to the open quote, or a new one. Asks which
 * when a quote with lines is already open.
 */
export async function makeQuote(lines) {
  const q = store.state.quote;
  let mode = 'new';
  if (q?.lines.length) {
    mode = await openDialog(close => h('div', { class: 'dlg-body' },
      dialogHead('Customer quote', close, h('span', { class: 'dlg-ico' }, icon('file'))),
      h('p', { class: 'dlg-text' }, `Quote ${quoteNo(q.number)}${q.customer ? ` for ${q.customer.split('\n')[0]}` : ''} is open with ${q.lines.length === 1 ? '1 item' : `${q.lines.length} items`}.`),
      h('div', { class: 'dlg-actions' },
        h('span', { class: 'spacer' }),
        button('Start a new quote', { onclick: () => close('new') }),
        button(`Add to ${quoteNo(q.number)}`, { kind: 'primary', autofocus: true, onclick: () => close('add') }))), { label: 'Customer quote' });
    if (!mode) return;
  }
  if (mode === 'add') store.addQuoteLines(lines);
  else store.startQuote(lines, today());
  go('/quote');
}

/** Your shop's details, shown on every quote. */
export function shopDialog() {
  return openDialog(close => {
    const s = store.state.settings.shop;
    let form;
    const read = k => form.elements[k].value;
    form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      store.setShop({ name: read('name'), contact: read('contact'), terms: read('terms'), validDays: read('validDays'), taxRate: read('taxRate'), taxLabel: read('taxLabel') });
      toast('Saved your details');
      close(true);
    } },
    dialogHead('Your details for quotes', close, h('span', { class: 'dlg-ico' }, icon('edit'))),
    field('Your name or shop name', h('input', { type: 'text', name: 'name', maxlength: 80, value: s.name, placeholder: 'e.g. Layer Lab Prints', autocomplete: 'organization', autofocus: true })),
    field('Contact details', h('textarea', { name: 'contact', rows: 3, maxlength: 400, placeholder: 'Email, phone, website: one per line' }, s.contact)),
    h('div', { class: 'grid2' },
      field('Quotes are valid for', h('span', { class: 'unit-in' }, h('input', { type: 'text', inputmode: 'numeric', name: 'validDays', value: s.validDays, autocomplete: 'off' }), h('span', { class: 'unit' }, 'days'))),
      h('div', { class: 'grid2 tight' },
        field('Tax', h('span', { class: 'unit-in' }, h('input', { type: 'text', inputmode: 'decimal', name: 'taxRate', value: s.taxRate || '', placeholder: '0', autocomplete: 'off' }), h('span', { class: 'unit' }, '%'))),
        field('Called', h('input', { type: 'text', name: 'taxLabel', maxlength: 30, value: s.taxLabel, placeholder: 'Tax' })))),
    field('Terms', h('textarea', { name: 'terms', rows: 3, maxlength: 1000, placeholder: 'e.g. 50% up front. Colours may vary slightly. Ready about 5 days after you confirm.' }, s.terms), 'Printed at the bottom of every quote.'),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button('Save', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Your details for quotes' });
}

export function quotePage() {
  const q = store.state.quote;
  const shop = store.state.settings.shop;
  if (!q) {
    return h('div', { class: 'card welcome' },
      h('span', { class: 'welcome-art' }, icon('file')),
      h('h1', null, 'No quote open'),
      h('p', { class: 'lead' }, 'Work out a print in the calculator and press Customer quote, or use the quote button on a saved print. You get a clean page with your prices (never your costs) to print, save as a PDF or send.'),
      h('div', { class: 'row-actions center' },
        linkButton('Open the calculator', '#/', { kind: 'primary', ico: 'calc' }),
        button('Your details for quotes', { onclick: () => shopDialog() })));
  }
  const cur = currencySymbol(store.state.settings.currency);
  const amounts = new Map();
  const moneyIn = (key, value, onInput, prefix = '') => h('span', { class: 'q-money' }, prefix ? h('span', { class: 'muted' }, prefix) : null, h('span', { class: 'muted' }, cur),
    h('input', { type: 'text', inputmode: 'decimal', class: 'q-in num', 'data-key': `q-${key}`, 'aria-label': key, value: value ? value.toFixed(2) : '', placeholder: '0.00', autocomplete: 'off',
      oninput: e => { onInput(e.target.value); drawTotals(); } }));
  // The totals are built once; typing only changes their text, so the caret stays put.
  const fig = () => h('span', { class: 'num' });
  const subtotal = fig(), tax = fig(), total = h('strong', { class: 'num' });
  const rows = {
    subtotal: h('div', { class: 'q-row' }, h('span', null, 'Subtotal'), subtotal),
    shipping: h('div', { class: 'q-row' }, h('span', null, 'Shipping'), moneyIn('shipping', q.shipping, v => store.setQuote({ shipping: v }, { quiet: true }))),
    discount: h('div', { class: 'q-row' }, h('span', null, 'Discount'), moneyIn('discount', q.discount, v => store.setQuote({ discount: v }, { quiet: true }), '−')),
    tax: h('div', { class: 'q-row' }, h('span', null, `${shop.taxLabel} (${shop.taxRate}%)`), tax),
  };
  const totalsHost = h('div', { class: 'q-totals' }, rows.subtotal, rows.shipping, rows.discount, rows.tax,
    h('div', { class: 'q-row total' }, h('span', null, 'Total'), total));
  const drawTotals = () => {
    const t = quoteTotals(store.state.quote, shop.taxRate);
    t.lines.forEach(l => { const el = amounts.get(l.id); if (el) el.textContent = money(l.amount); });
    subtotal.textContent = money(t.subtotal);
    tax.textContent = money(t.tax);
    total.textContent = money(t.total);
    rows.subtotal.hidden = !(t.shipping || t.discount || t.tax);
    rows.tax.hidden = !t.tax;
    rows.shipping.classList.toggle('empty', !t.shipping);
    rows.discount.classList.toggle('empty', !t.discount);
  };

  const lines = q.lines.map(l => {
    const amount = h('td', { class: 'num q-amt' });
    amounts.set(l.id, amount);
    return h('tr', null,
      h('td', null,
        h('input', { type: 'text', class: 'q-in q-desc', 'data-key': `d-${l.id}`, 'aria-label': 'Item', value: l.desc, placeholder: 'What it is', maxlength: 120, oninput: e => store.setQuoteLine(l.id, { desc: e.target.value }, { quiet: true }) }),
        h('input', { type: 'text', class: 'q-in q-detail', 'data-key': `t-${l.id}`, 'aria-label': 'Details', value: l.detail, placeholder: 'Material, colour, size (optional)', maxlength: 200, oninput: e => store.setQuoteLine(l.id, { detail: e.target.value }, { quiet: true }) })),
      h('td', null, h('input', { type: 'text', inputmode: 'decimal', class: 'q-in num q-qty', 'data-key': `q-${l.id}`, 'aria-label': 'Quantity', value: l.qty, oninput: e => { store.setQuoteLine(l.id, { qty: e.target.value }, { quiet: true }); drawTotals(); } })),
      h('td', null, h('span', { class: 'q-money' }, h('span', { class: 'muted' }, cur),
        h('input', { type: 'text', inputmode: 'decimal', class: 'q-in num', 'data-key': `u-${l.id}`, 'aria-label': 'Price each', value: l.unit.toFixed(2), oninput: e => { store.setQuoteLine(l.id, { unit: e.target.value }, { quiet: true }); drawTotals(); } }))),
      amount,
      h('td', { class: 'no-print' }, h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove ${l.desc || 'line'}`, title: 'Remove', onclick: () => store.removeQuoteLine(l.id) }, icon('x'))));
  });
  drawTotals();

  const text = () => quoteText(store.state.quote, shop, v => money(v), fmtDate);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text()); toast('Quote copied. Paste it into an email or a message.'); } catch { toast('Couldn’t copy here. Use Print to save a PDF instead.'); }
  };
  const share = async () => {
    try { await navigator.share({ title: `Quote ${quoteNo(q.number)}`, text: text() }); } catch { /* cancelled */ }
  };

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head no-print' },
      h('div', null, h('h1', null, 'Customer quote'),
        h('p', { class: 'muted' }, 'Click any text on the quote to change it. Your costs and profit are never shown.')),
      h('div', { class: 'row-actions' },
        button('Print or save as PDF', { kind: 'primary', ico: 'download', onclick: () => print() }),
        button('Copy as text', { ico: 'copy', onclick: copy }),
        navigator.share ? button('Send', { ico: 'external', onclick: share }) : null)),
    !shop.name ? h('div', { class: 'card hint-card no-print' }, icon('sparkle'),
      h('span', { class: 'grow' }, 'Add your name, contact details and terms so they appear on every quote.'),
      button('Add your details', { kind: 'small soft', onclick: () => shopDialog() })) : null,
    h('article', { class: 'card quote-sheet' },
      h('header', { class: 'q-head' },
        h('div', { class: 'q-from' },
          h('h2', { class: 'q-shop' }, shop.name || 'Your name'),
          shop.contact ? h('p', { class: 'q-contact muted' }, shop.contact) : null,
          h('button', { type: 'button', class: 'linkish small no-print', onclick: () => shopDialog() }, shop.name ? 'Edit your details' : 'Add your details')),
        h('div', { class: 'q-meta' },
          h('span', { class: 'q-title' }, 'Quote'),
          h('dl', null,
            h('dt', null, 'Number'), h('dd', { class: 'num' }, quoteNo(q.number)),
            h('dt', null, 'Date'), h('dd', null, fmtDate(q.date)),
            shop.validDays ? [h('dt', null, 'Valid until'), h('dd', null, fmtDate(addDays(q.date, shop.validDays)))] : null))),
      h('label', { class: 'q-for' }, h('span', { class: 'label' }, 'For'),
        h('textarea', { class: 'q-in', rows: 2, 'data-key': 'q-customer', placeholder: 'Customer name and contact', maxlength: 300, oninput: e => store.setQuote({ customer: e.target.value }, { quiet: true }) }, q.customer)),
      h('table', { class: 'q-lines' },
        h('thead', null, h('tr', null, h('th', null, 'Item'), h('th', { class: 'num' }, 'Qty'), h('th', { class: 'num' }, 'Each'), h('th', { class: 'num' }, 'Amount'), h('th', { class: 'no-print' }))),
        h('tbody', null, lines)),
      h('div', { class: 'q-foot' },
        h('div', { class: 'no-print' },
          button('Add a line', { kind: 'small ghost', ico: 'plus', onclick: () => store.addQuoteLines([{ desc: '', qty: 1, unit: 0 }]) })),
        totalsHost),
      h('textarea', { class: 'q-in q-note', rows: 2, 'data-key': 'q-note', placeholder: 'A note for the customer (optional)', maxlength: 1000, oninput: e => store.setQuote({ note: e.target.value }, { quiet: true }) }, q.note),
      shop.terms ? h('p', { class: 'q-terms muted small' }, shop.terms) : null),
    h('div', { class: 'row-actions no-print' },
      button('Your details for quotes', { kind: 'small ghost', ico: 'edit', onclick: () => shopDialog() }),
      h('span', { class: 'spacer' }),
      button('Close this quote', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
        if (await confirmDialog(`Close quote ${quoteNo(q.number)}? Print or copy it first if you need to keep it. The next quote gets a new number.`, { title: 'Close this quote?', ok: 'Close quote' })) store.clearQuote();
      } })));
}
