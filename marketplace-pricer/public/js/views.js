// Pages: items, sold & earnings, and the sale page.
import { store, today, money, rerender } from './ctx.js';
import { h, icon, button, toast, plural, downloadFile } from './ui.js';
import { CONDITIONS, CATEGORIES, totals, byMonth, byPlace, staleDrop, daysBetween, netOf, listingText } from './pricing.js';
import { itemDialog, soldDialog, deleteItem } from './forms.js';
import { saleData, saleLink, cleanSale } from './sharecode.js';
import { saleDocument } from './salepage.js';
import { writeFor } from './writer-view.js';

const S = () => store.state.settings;
const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: iso.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
const fmtMonth = ym => new Date(`${ym}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const ago = days => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

function thumb(item) {
  return h('span', { class: 'thumb', 'aria-hidden': 'true' },
    item.photo ? h('img', { src: item.photo, alt: '' }) : CATEGORIES[item.category].emoji);
}

async function copyText(text, done = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('Couldn’t copy here. Select the text and copy it yourself.');
    return false;
  }
  return true;
}

function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('span', { class: 'label' }, label), h('span', { class: 'stat-val num' }, value), sub ? h('span', { class: 'muted small' }, sub) : null);
}

// ---------- Items ----------

let filter = 'open';
let query = '';

function welcome() {
  return h('section', { class: 'card welcome' },
    h('span', { class: 'welcome-art' }, icon('tag')),
    h('h1', null, 'Sell your stuff without the guesswork'),
    h('p', { class: 'lead' }, 'List what you’re selling, get a fair price from what it cost new, mark things sold as they go, and see what you’ve made.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('sparkle'), 'A suggested asking price and a lowest price to accept'),
      h('li', null, icon('check'), 'Mark items sold and keep a running total, fees and all'),
      h('li', null, icon('share'), 'A “for sale” page you can send to friends as a link')),
    h('div', { class: 'row-actions center' },
      button('Add your first item', { kind: 'primary', ico: 'plus', onclick: () => itemDialog() }),
      button('Try it with examples', { ico: 'sparkle', onclick: () => { const n = store.addExamples(); toast(`Added ${n} example items. Delete them any time.`); } })));
}

function itemRow(item) {
  const sold = item.status === 'sold';
  const t = today();
  const last = item.history.at(-1);
  const meta = sold
    ? [`Sold ${fmtDate(item.soldDate)}`, item.where, `${plural(Math.max(0, daysBetween(item.listedDate, item.soldDate)), 'day')} to sell`]
    : [CONDITIONS[item.condition].label, `listed ${ago(daysBetween(item.listedDate, t))}`, item.where];
  return h('li', { class: `item-row${sold ? ' is-sold' : ''}` },
    thumb(item),
    h('div', { class: 'item-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => itemDialog(item) }, item.name),
      h('span', { class: 'muted small' }, meta.filter(Boolean).join(' · ')),
      h('span', { class: 'chips' },
        item.status === 'pending' ? h('span', { class: 'chip warn' }, icon('clock'), 'Pending') : null,
        !sold && last && last.price > item.price ? h('span', { class: 'chip good' }, icon('down'), `Was ${money(last.price)}`) : null,
        !sold && !item.onPage ? h('span', { class: 'chip' }, 'Not on sale page') : null)),
    h('div', { class: 'item-amt' },
      sold
        ? [h('strong', { class: 'num' }, money(item.soldPrice)), item.fees > 0 ? h('span', { class: 'muted small num' }, `kept ${money(netOf(item))}`) : h('span', { class: 'muted small' }, 'sold')]
        : [h('strong', { class: 'num' }, money(item.price)), item.floor != null ? h('span', { class: 'muted small num' }, `lowest ${money(item.floor)}`) : h('span', { class: 'muted small' }, 'asking')]),
    h('div', { class: 'item-acts' },
      sold
        ? h('button', { type: 'button', class: 'icon-btn sm', title: 'Not sold after all: put it back on sale', 'aria-label': `Put ${item.name} back on sale`, onclick: () => { store.setStatus(item.id, 'listed'); toast(`${item.name} is for sale again`); } }, icon('undo'))
        : button('Mark sold', { kind: 'small soft', ico: 'check', title: 'Mark as sold', 'aria-label': `Mark ${item.name} as sold`, onclick: () => soldDialog(item) }),
      !sold ? h('button', { type: 'button', class: 'icon-btn sm', title: 'Copy listing text', 'aria-label': `Copy listing text for ${item.name}`, onclick: () => copyText(listingText(item, money), 'Listing text copied. Paste it into your listing.') }, icon('copy')) : null,
      !sold ? h('button', { type: 'button', class: 'icon-btn sm', title: 'Write an eBay or Facebook listing with prices from comps', 'aria-label': `Write a listing for ${item.name}`, onclick: () => writeFor(item) }, icon('sparkle')) : null,
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${item.name}`, onclick: () => itemDialog(item) }, icon('edit')),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Delete', 'aria-label': `Delete ${item.name}`, onclick: () => deleteItem(item) }, icon('trash'))));
}

function nudges(list) {
  const t = today();
  const stale = list.map(i => ({ i, d: staleDrop(i, t, S().staleDays) })).filter(x => x.d).sort((a, b) => b.d.days - a.d.days);
  if (!stale.length) return null;
  return h('section', { class: 'card nudge' },
    h('div', { class: 'card-head' }, h('h2', null, icon('alarm'), 'Time for a price drop?')),
    h('p', { class: 'muted small pad-x' }, `These haven’t had a price change in ${plural(S().staleDays, 'day')} or more. A small drop often brings buyers back, and some sites show it as a price cut.`),
    h('ul', { class: 'nudge-rows' }, stale.slice(0, 4).map(({ i, d }) => h('li', { class: 'nudge-row' },
      thumb(i),
      h('span', { class: 'grow' }, h('strong', null, i.name), h('span', { class: 'muted small' }, ` · ${money(i.price)} for ${plural(d.days, 'day')}`)),
      button(`Drop to ${money(d.to)}`, { kind: 'small', ico: 'down', onclick: () => { store.reprice(i.id, d.to); toast(`${i.name} is now ${money(d.to)}. Update your listing too.`); } })))),
    stale.length > 4 ? h('p', { class: 'muted small' }, `And ${stale.length - 4} more.`) : null);
}

export function items() {
  const all = store.state.items;
  if (!all.length) return welcome();
  const k = totals(all);
  const q = query.trim().toLowerCase();
  const shown = all
    .filter(i => (filter === 'open' ? i.status !== 'sold' : filter === 'sold' ? i.status === 'sold' : true))
    .filter(i => !q || `${i.name} ${i.description} ${CATEGORIES[i.category].label}`.toLowerCase().includes(q))
    .sort((a, b) => (a.status === 'sold') - (b.status === 'sold') || (b.soldDate || '').localeCompare(a.soldDate || '') || b.listedDate.localeCompare(a.listedDate));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Your items'),
        h('p', { class: 'muted' }, `${k.openCount} for sale${k.pendingCount ? ` (${k.pendingCount} pending)` : ''} · ${k.soldCount} sold`)),
      h('div', { class: 'row-actions' },
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr' }, 'Search items'),
          h('input', { type: 'search', placeholder: 'Search', value: query, 'data-key': 'search', oninput: e => { query = e.target.value; rerender(); } })),
        segmented3())),
    h('section', { class: 'card stats' },
      stat('Made so far', money(k.made), k.fees > 0 ? `after ${money(k.fees)} in fees` : `from ${plural(k.soldCount, 'sale')}`),
      stat('For sale now', money(k.openValue), `${plural(k.openCount, 'item')} at asking price`),
      stat('Sold', String(k.soldCount), k.avgDays != null ? `${plural(k.avgDays, 'day')} to sell on average` : 'nothing yet'),
      k.ofAsking != null
        ? stat('Of asking price', `${Math.round(k.ofAsking * 100)}%`, 'what buyers paid on average')
        : stat('Of asking price', '–', 'shows after a sale')),
    filter !== 'sold' ? nudges(all) : null,
    h('section', { class: 'card' },
      shown.length
        ? h('ul', { class: 'item-rows' }, shown.map(itemRow))
        : h('div', { class: 'empty' }, h('p', null, q ? `Nothing matches “${query.trim()}”.` : filter === 'sold' ? 'Nothing sold yet.' : 'Nothing for sale right now.'),
          button('Add an item', { kind: 'primary', ico: 'plus', onclick: () => itemDialog() }))));
}

function segmented3() {
  const opts = [['open', 'For sale'], ['sold', 'Sold'], ['all', 'All']];
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Show' }, opts.map(([v, label]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(filter === v), class: filter === v ? 'on' : '',
    onclick: () => { filter = v; rerender(); },
  }, label)));
}

// ---------- Sold & earnings ----------

export function sold() {
  const all = store.state.items;
  const k = totals(all);
  if (!k.soldCount) {
    return h('section', { class: 'card empty' },
      h('span', { class: 'welcome-art small-art' }, icon('wallet')),
      h('h2', null, 'Nothing sold yet'),
      h('p', null, 'When something sells, press Sold on it. What you made, fees and all, adds up here.'),
      h('a', { class: 'btn primary', href: '#/' }, 'Go to your items'));
  }
  const months = byMonth(all);
  const top = Math.max(...months.map(m => m.made), 1);
  const places = byPlace(all);
  const recent = all.filter(i => i.status === 'sold').sort((a, b) => b.soldDate.localeCompare(a.soldDate));
  const pb = k.paidBack;

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Sold & earnings'), h('p', { class: 'muted' }, `${plural(k.soldCount, 'sale')} so far`)),
      h('div', { class: 'row-actions' },
        button('Spreadsheet (.csv)', { kind: 'small', ico: 'table', onclick: async () => {
          const { toCSV } = await import('./files.js');
          downloadFile(`marketplace-items-${today()}.csv`, toCSV(all, { currency: S().currency }), 'text/csv');
          toast('Spreadsheet downloaded');
        } }))),
    h('section', { class: 'card earn' },
      h('div', { class: 'earn-top' },
        h('span', { class: 'label' }, 'You’ve made'),
        h('span', { class: 'hero-num num' }, money(k.made)),
        h('span', { class: 'muted' }, k.fees > 0 ? `${money(k.gross)} in sales, less ${money(k.fees)} in fees` : `from ${plural(k.soldCount, 'sale')}, no fees`)),
      h('div', { class: 'stats' },
        stat('Of asking price', k.ofAsking != null ? `${Math.round(k.ofAsking * 100)}%` : '–', 'what buyers paid on average'),
        stat('Time to sell', k.avgDays != null ? plural(k.avgDays, 'day') : '–', 'on average'),
        stat('Got back', pb ? `${pct(pb.net, pb.paid)}%` : '–', pb ? `${money(pb.net)} of ${money(pb.paid)} paid new` : 'add what things cost new'),
        stat('Still for sale', money(k.openValue), plural(k.openCount, 'item')))),
    h('div', { class: 'cols even' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('calendar'), 'By month')),
        h('ul', { class: 'bars' }, months.slice(0, 12).map(m => h('li', null,
          h('span', { class: 'bar-label' }, fmtMonth(m.month)),
          h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { width: `${Math.max(2, (m.made / top) * 100)}%` } })),
          h('span', { class: 'bar-val num' }, money(m.made, { round: true })),
          h('span', { class: 'muted small' }, plural(m.count, 'sale')))))),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('bank'), 'Where it sold')),
        h('table', { class: 'parts' },
          h('thead', { class: 'sr' }, h('tr', null, h('th', null, 'Where'), h('td', null, 'Sales'), h('td', null, 'Fees'), h('td', null, 'Kept'))),
          h('tbody', null, places.map(p => h('tr', null,
            h('th', null, p.where),
            h('td', { class: 'muted num' }, plural(p.count, 'sale')),
            h('td', { class: 'muted num' }, p.fees > 0 ? `${money(p.fees)} fees` : 'no fees'),
            h('td', { class: 'num strong' }, money(p.made)))))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('check'), 'Recent sales')),
      h('ul', { class: 'item-rows' }, recent.slice(0, 20).map(itemRow))));
}

// ---------- Sale page ----------

export function salePage() {
  const st = store.state;
  const s = st.settings;
  const open = st.items.filter(i => i.status !== 'sold');
  const onPage = saleData(st).i;

  const linkBox = h('input', { type: 'text', readonly: true, class: 'link-box', 'aria-label': 'Link to your sale page', value: 'Making the link…', onfocus: e => e.target.select() });
  const linkNote = h('p', { class: 'muted small' });
  let link = '';
  saleLink(st).then(url => {
    link = url;
    linkBox.value = url;
    linkNote.textContent = url.length > 6000
      ? `This link is long (${url.length.toLocaleString()} characters), so some apps may cut it short. Shorter descriptions or fewer items make it shorter, or send the downloaded page instead.`
      : `${url.length.toLocaleString()} characters. Works in texts, email and chat apps.`;
  }).catch(() => { linkBox.value = 'This browser couldn’t make a link.'; });

  const preview = h('iframe', { class: 'preview-frame', title: 'Preview of your sale page', sandbox: '' });
  preview.srcdoc = saleDocument(cleanSale(saleData(st, { photos: true })));

  const setText = key => e => store.setSettings({ [key]: e.target.value });

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Your sale page'),
        h('p', { class: 'muted' }, 'A simple “for sale” page to send to friends, neighbours or a group chat.'))),
    h('div', { class: 'cols' },
      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('edit'), 'What it says')),
          field2('Title', h('input', { type: 'text', 'data-key': 'pageTitle', maxlength: 80, value: s.pageTitle, oninput: setText('pageTitle') })),
          field2('Note for buyers', h('textarea', { 'data-key': 'pageNote', maxlength: 400, rows: 3, oninput: setText('pageNote'), placeholder: 'How to reach you, pickup area, cash or app payments…' }, s.pageNote),
            'Don’t put your home address here: anyone with the link can read it.'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.pageShowSold, onchange: e => store.setSettings({ pageShowSold: e.target.checked }) }),
            h('span', null, 'Also show sold items, marked “Sold”'))),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'Items on the page'), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, `${onPage.length} of ${s.pageShowSold ? st.items.length : open.length}`)),
          (s.pageShowSold ? st.items : open).length
            ? h('ul', { class: 'pick-rows' }, (s.pageShowSold ? st.items : open).map(i => h('li', null,
              h('label', { class: 'check pick' },
                h('input', { type: 'checkbox', checked: i.onPage, onchange: e => store.toggleOnPage(i.id, e.target.checked) }),
                thumb(i),
                h('span', { class: 'grow' }, i.name, i.status !== 'listed' ? h('span', { class: 'muted small' }, ` · ${i.status === 'sold' ? 'Sold' : 'Pending'}`) : null),
                h('span', { class: 'num strong' }, i.status === 'sold' ? '' : money(i.price))))))
            : h('p', { class: 'muted' }, 'Nothing is for sale yet. Add an item first.'))),
      h('div', { class: 'stack share-col' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('share'), 'Share it')),
          linkBox,
          linkNote,
          h('div', { class: 'row-actions share-acts' },
            button('Copy link', { kind: 'primary', ico: 'link', disabled: !onPage.length, onclick: () => link && copyText(link, 'Link copied. Paste it into a text or post.') }),
            navigator.share ? button('Share…', { ico: 'share', disabled: !onPage.length, onclick: () => link && navigator.share({ title: s.pageTitle, url: link }).catch(() => {}) }) : null,
            button('Open', { ico: 'external', disabled: !onPage.length, onclick: () => link && window.open(link, '_blank', 'noopener') }),
            button('Download with photos', { ico: 'download', disabled: !onPage.length, onclick: () => {
              downloadFile(`${(s.pageTitle || 'for-sale').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'for-sale'}.html`, saleDocument(cleanSale(saleData(store.state, { photos: true }))), 'text/html');
              toast('Page downloaded. Send the file or open it to print.');
            } })),
          h('details', { class: 'more how' },
            h('summary', null, 'How does the link work?'),
            h('ul', { class: 'how-list' },
              h('li', null, 'There’s no server. The list (titles, prices, conditions and descriptions) is packed into the link itself, after the “#”.'),
              h('li', null, 'Browsers never send that part to the website, so your list only goes where you send the link.'),
              h('li', null, 'The link is a snapshot. After you change a price or sell something, copy a fresh link and send it again.'),
              h('li', null, 'Photos would make the link far too long, so the link shows category icons instead. Use “Download with photos” for a page file with your pictures, which you can email, print or save as a PDF.')))),
        h('section', { class: 'card preview-card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('eye'), 'Preview'), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, 'with photos, as downloaded')),
          preview))));
}

function field2(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);
}
