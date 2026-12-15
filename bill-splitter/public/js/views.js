// The pages: Balances, one person's ledger, Activity and People.
import { store, money, nameOf, myName, go, copyText, ME } from './ctx.js';
import { h, icon, button, toast, plural, downloadFile } from './ui.js';
import { summary, historyWith, openItems, effects, chronological } from './ledger.js';
import { balanceText, expenseText, entryLabel, shortDate, METHOD_NAMES } from './text.js';
import { MODES, computeShares } from './split.js';
import { readAtlas } from './atlas.js';
import * as F from './forms.js';

const enc = encodeURIComponent;
const thisYear = new Date().getFullYear();

// ---------- Small pieces ----------
const HUES = [222, 168, 12, 280, 38, 330, 196, 100];
function hueOf(id) {
  let n = 0;
  for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[n % HUES.length];
}
export function avatar(id, size = '') {
  const name = id === ME ? (store.state.settings.myName || 'You') : nameOf(id);
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  return h('span', { class: `avatar ${size}`.trim(), vars: { '--h': id === ME ? 'var(--me-h)' : String(hueOf(id)) }, 'aria-hidden': 'true' }, letters);
}

/** "Tazire owes you $34.00" / "You owe Tazire $12.00" / "All square". */
function balancePhrase(id, cents) {
  if (!cents) return 'All square';
  return cents > 0 ? `${nameOf(id)} owes you ${money(cents)}` : `You owe ${nameOf(id)} ${money(-cents)}`;
}
function balanceTag(cents) {
  if (!cents) return h('span', { class: 'tag muted' }, icon('check'), 'square');
  return cents > 0 ? h('span', { class: 'tag ok num' }, `owes you ${money(cents)}`) : h('span', { class: 'tag soon num' }, `you owe ${money(-cents)}`);
}

/** How an entry changed what you're owed (+) or owe (-). */
export function myDelta(e) {
  let d = 0;
  for (const x of effects(e)) { if (x.to === ME) d += x.cents; else if (x.from === ME) d -= x.cents; }
  return d;
}

function entryIcon(e) {
  const name = e.type === 'payment' ? 'swap' : e.type === 'iou' ? 'hand' : e.mode === 'items' ? 'cart' : 'receipt';
  return h('span', { class: `log-ico ${e.type}` }, icon(name));
}

function entryDetail(e) {
  if (e.type === 'payment') return `${nameOf(e.from)} paid ${nameOf(e.to, 'you')} · ${METHOD_NAMES[e.method] || ''}`;
  if (e.type === 'iou') return e.direction === 'iOwe' ? `You owe ${nameOf(e.person)}` : `${nameOf(e.person)} owes you`;
  const n = e.participants.length;
  return `${nameOf(e.payer)} paid ${money(computeShares(e).total)} · ${plural(n, 'person', 'people')} · ${MODES[e.mode].toLowerCase()}`;
}

function entryAmount(e) {
  if (e.type === 'payment') return h('span', { class: 'log-amt num' }, money(e.cents));
  const d = myDelta(e);
  if (!d) return h('span', { class: 'log-amt muted small' }, e.type === 'expense' && !e.participants.some(p => p.who === ME) && e.payer !== ME ? 'not you' : 'even');
  return h('span', { class: `log-amt num ${d > 0 ? 'pos' : 'neg'}` },
    h('small', null, d > 0 ? 'you lent ' : 'you borrowed '), money(Math.abs(d)));
}

export function entryRow(e, { balance } = {}) {
  return h('li', { class: 'log-row' },
    entryIcon(e),
    h('button', { type: 'button', class: 'log-main name-link', onclick: () => F.editEntry(e) },
      h('span', { class: 'strong' }, entryLabel(e)),
      h('span', { class: 'muted small' }, `${shortDate(e.date, thisYear)} · ${entryDetail(e)}`)),
    entryAmount(e),
    balance != null ? h('span', { class: 'num small run', title: 'Running balance' }, balance ? (balance > 0 ? `+${money(balance)}` : `−${money(-balance)}`) : money(0)) : null,
    h('div', { class: 'rem-acts' },
      e.type === 'expense' ? h('button', {
        type: 'button', class: 'icon-btn sm', title: 'Copy a summary for the group chat', 'aria-label': `Copy a summary of ${entryLabel(e)}`,
        onclick: async () => toast((await copyText(expenseText(e, { fmt: money, nameOf: id => nameOf(id), myName: myName(), thisYear }))) ? 'Summary copied. Paste it into the group chat.' : 'Couldn’t copy here.'),
      }, icon('copy')) : null,
      h('button', {
        type: 'button', class: 'icon-btn sm', title: 'Delete', 'aria-label': `Delete ${entryLabel(e)}`,
        onclick: () => {
          const undo = store.removeEntry(e.id);
          toast(`Deleted ${entryLabel(e)}`, { action: 'Undo', onAction: () => store.restoreEntry(undo) });
        },
      }, icon('trash'))));
}

function quickActions() {
  return h('div', { class: 'quick' },
    button('Split a bill', { kind: 'soft', ico: 'receipt', onclick: () => F.expenseDialog() }),
    button('Costco run', { kind: 'soft', ico: 'cart', onclick: () => F.expenseDialog(null, { mode: 'items', title: 'Costco run' }) }),
    button('IOU', { kind: 'soft', ico: 'hand', onclick: () => F.iouDialog() }),
    button('Record a payment', { kind: 'soft', ico: 'swap', onclick: () => F.paymentDialog() }));
}

async function copyBalance(id, cents) {
  const t = balanceText({ person: store.person(id), cents, items: openItems(store.state.entries, id), fmt: money, nameOf: x => nameOf(x), myVenmo: store.state.settings.myVenmo, thisYear });
  toast((await copyText(t.message)) ? `Message for ${nameOf(id)} copied` : 'Couldn’t copy here. Open their page to select it.');
}

// ---------- Balances ----------
export function balances() {
  const s = store.state;
  if (!s.people.length && !s.entries.length) return welcome();
  const sum = summary(s.entries);
  const owing = sum.people.filter(p => store.person(p.id));
  const square = s.people.filter(p => !p.archived && !owing.some(o => o.id === p.id));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Balances'), h('p', { class: 'muted' }, 'Who owes whom, across every bill, IOU and payment.')),
      quickActions()),
    h('section', { class: 'card' },
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Owed to you'), h('span', { class: 'stat-val num pos' }, money(sum.owedToMe))),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'You owe'), h('span', { class: 'stat-val num neg' }, money(sum.iOwe))),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Overall'), h('span', { class: 'stat-val num' }, sum.owedToMe - sum.iOwe >= 0 ? money(sum.owedToMe - sum.iOwe) : `−${money(sum.iOwe - sum.owedToMe)}`),
          h('span', { class: 'muted small' }, sum.owedToMe === sum.iOwe ? 'all square' : sum.owedToMe > sum.iOwe ? 'in your favour' : 'you owe overall')),
        h('div', { class: 'stat' }, h('span', { class: 'label' }, 'People'), h('span', { class: 'stat-val num' }, String(owing.length)), h('span', { class: 'muted small' }, 'not square')))),
    h('div', { class: 'cols' },
      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('users'), 'Your balances')),
          owing.length
            ? h('ul', { class: 'bal-rows' }, owing.map(({ id, cents }) => h('li', { class: 'bal-row' },
              avatar(id),
              h('a', { class: 'bal-main', href: `#/person/${enc(id)}` }, h('span', { class: 'strong' }, nameOf(id)), h('span', { class: `small ${cents > 0 ? 'pos' : 'neg'}` }, balancePhrase(id, cents))),
              h('div', { class: 'rem-acts' },
                button('Copy text', { kind: 'small', ico: 'copy', title: 'Copy a Venmo-ready message', onclick: () => copyBalance(id, cents) }),
                button('Settle up', { kind: 'small', onclick: () => F.paymentDialog(null, cents > 0 ? { from: id, to: ME, cents } : { from: ME, to: id, cents: -cents }) })))))
            : h('div', { class: 'all-good' }, icon('check'), h('p', null, 'You’re square with everyone.')),
          square.length ? h('p', { class: 'muted small square-list' }, 'Square with ', square.map((p, i) => [i ? ', ' : '', h('a', { href: `#/person/${enc(p.id)}` }, p.name)]), '.') : null),
        sum.others.length ? h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('swap'), 'Between friends')),
          h('p', { class: 'muted small pad-x' }, 'From bills where someone else paid. These don’t change what you’re owed.'),
          h('ul', { class: 'plain-rows' }, sum.others.map(o => h('li', null, h('span', null, `${nameOf(o.from)} owes ${nameOf(o.to)}`), h('span', { class: 'num strong' }, money(o.cents)))))) : null),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'Recent'), h('span', { class: 'spacer' }), s.entries.length > 8 ? h('a', { class: 'more-link', href: '#/activity' }, 'All activity', icon('right')) : null),
        s.entries.length
          ? h('ul', { class: 'log-rows' }, chronological(s.entries).reverse().slice(0, 8).map(e => entryRow(e)))
          : h('p', { class: 'muted' }, 'Nothing here yet. Split a bill or add an IOU to start.'))));
}

function welcome() {
  const atlas = readAtlas();
  return h('div', { class: 'card welcome' },
    h('div', { class: 'welcome-art' }, icon('receipt')),
    h('h1', null, 'Bill Splitter'),
    h('p', { class: 'lead' }, 'Keep a running tab with friends: who paid, who owes, and a message ready to paste into Venmo when it’s time to settle.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('receipt'), 'Split a bill equally, by exact amounts or by shares'),
      h('li', null, icon('cart'), 'Split a Costco run item by item, tax included'),
      h('li', null, icon('hand'), 'Quick IOUs like “Tazire owes me $34”'),
      h('li', null, icon('copy'), 'Copy Venmo-ready text; no money moves from here')),
    h('div', { class: 'row-actions center' },
      button('Add a friend', { kind: 'primary', ico: 'plus', onclick: () => F.personDialog() }),
      atlas.length ? button(`Bring in ${plural(atlas.length, 'friend')} from Friend Atlas`, { ico: 'users', onclick: () => F.atlasDialog() }) : null));
}

// ---------- One person ----------
export function person(id) {
  const p = store.person(id);
  if (!p) return h('div', { class: 'card empty' }, h('h2', null, 'Not found'), h('p', null, 'This person isn’t in your ledger.'), h('a', { class: 'btn', href: '#/' }, 'Balances'));
  const entries = store.state.entries;
  const hist = historyWith(entries, id);
  const cents = hist.length ? hist[hist.length - 1].balance : 0;
  const t = balanceText({ person: p, cents, items: openItems(entries, id), fmt: money, nameOf: x => nameOf(x), myVenmo: store.state.settings.myVenmo, thisYear });

  const copyRow = (label, value, multiline) => h('div', { class: 'copy-row' },
    h('span', { class: 'label' }, label),
    multiline ? h('textarea', { class: 'copy-val', readonly: true, rows: Math.min(10, value.split('\n').length + 1), onfocus: e => e.target.select() }, value)
      : h('input', { type: 'text', class: 'copy-val', readonly: true, value, onfocus: e => e.target.select() }),
    button('Copy', { kind: 'small', ico: 'copy', onclick: async () => toast((await copyText(value)) ? `${label} copied` : 'Couldn’t copy here. Select the text instead.') }));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', { class: 'car-title' },
        h('a', { class: 'back', href: '#/' }, icon('left'), 'Balances'),
        h('h1', { class: 'person-h' }, avatar(id, 'lg'), p.name, p.venmo ? h('span', { class: 'tag muted' }, `@${p.venmo}`) : null),
        h('p', { class: `big-bal ${cents > 0 ? 'pos' : cents < 0 ? 'neg' : 'muted'}` }, balancePhrase(id, cents))),
      h('div', { class: 'row-actions' },
        cents ? button('Settle up', { kind: 'primary', ico: 'swap', onclick: () => F.paymentDialog(null, cents > 0 ? { from: id, to: ME, cents } : { from: ME, to: id, cents: -cents }) }) : null,
        button('IOU', { ico: 'hand', onclick: () => F.iouDialog(null, { person: id }) }),
        button('Bill', { ico: 'receipt', onclick: () => F.expenseDialog(null, { with: [id] }) }),
        button('', { kind: 'ghost', ico: 'edit', title: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => F.personDialog(p) }))),
    h('div', { class: 'cols' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'Running balance')),
        hist.length
          ? h('ul', { class: 'log-rows' }, [...hist].reverse().map(r => entryRow(r.entry, { balance: r.balance })))
          : h('p', { class: 'muted' }, `Nothing with ${p.name} yet.`),
        hist.length ? h('p', { class: 'muted small top-gap' }, 'The right-hand column is the balance after each entry: + means they owe you.') : null),
      h('section', { class: 'card venmo-card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('copy'), 'Venmo-ready text')),
        cents
          ? h('div', { class: 'stack-sm' },
            h('p', { class: 'muted small' }, t.direction === 'request'
              ? `In Venmo, tap Request, pick ${p.venmo ? `@${p.venmo}` : p.name}, and paste the amount and note.`
              : `In Venmo, tap Pay, pick ${p.venmo ? `@${p.venmo}` : p.name}, and paste the amount and note.`),
            copyRow('Amount', (Math.abs(cents) / 100).toFixed(2)),
            copyRow('Note', t.note),
            copyRow('Message', t.message, true),
            h('p', { class: 'muted small' }, 'Nothing is sent from here. When they pay, use Settle up so the balance goes back to zero.'))
          : h('div', { class: 'all-good' }, icon('check'), h('p', null, `You and ${p.name} are square.`)))));
}

// ---------- Activity ----------
let filter = '';
export function activity() {
  const s = store.state;
  const list = chronological(s.entries).reverse().filter(e => !filter || (filter === ME ? myDelta(e) !== 0 : involvesId(e, filter)));
  const byMonth = new Map();
  for (const e of list) {
    const k = e.date.slice(0, 7);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k).push(e);
  }
  const monthName = k => new Date(`${k}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Activity'), h('p', { class: 'muted' }, `${plural(s.entries.length, 'entry', 'entries')} in your ledger.`)),
      h('div', { class: 'row-actions' },
        h('select', { class: 'inline', 'aria-label': 'Show', onchange: e => { filter = e.target.value; go('/activity'); } },
          h('option', { value: '', selected: !filter }, 'Everything'),
          h('option', { value: ME, selected: filter === ME }, 'Only what changes your balances'),
          s.people.map(p => h('option', { value: p.id, selected: filter === p.id }, `With ${p.name}`))),
        button('Spreadsheet', { ico: 'table', title: 'Download as a spreadsheet (CSV)', onclick: () => downloadFile(`bill-splitter-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(list), 'text/csv') }))),
    list.length
      ? [...byMonth].map(([k, es]) => h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, monthName(k))),
        h('ul', { class: 'log-rows' }, es.map(e => entryRow(e)))))
      : h('div', { class: 'card empty' }, h('p', null, 'Nothing to show.'), quickActions()));
}
const involvesId = (e, id) => e.payer === id || e.from === id || e.to === id || e.person === id || (e.participants || []).some(p => p.who === id);

const csvCell = v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function toCSV(list) {
  const rows = [['Date', 'Type', 'What', 'Paid by / from', 'To / people', 'Total', 'Your change (+ you are owed more)']];
  for (const e of chronological(list)) {
    const d = (myDelta(e) / 100).toFixed(2);
    if (e.type === 'expense') rows.push([e.date, 'Bill', entryLabel(e), nameOf(e.payer), e.participants.map(p => nameOf(p.who)).join('; '), (computeShares(e).total / 100).toFixed(2), d]);
    else if (e.type === 'payment') rows.push([e.date, 'Payment', entryLabel(e), nameOf(e.from), nameOf(e.to), (e.cents / 100).toFixed(2), d]);
    else rows.push([e.date, 'IOU', entryLabel(e), e.direction === 'iOwe' ? 'You' : nameOf(e.person), e.direction === 'iOwe' ? nameOf(e.person) : 'You', (e.cents / 100).toFixed(2), d]);
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\n');
}

// ---------- People ----------
export function people() {
  const s = store.state;
  const sum = summary(s.entries);
  const bal = id => sum.people.find(p => p.id === id)?.cents || 0;
  const active = s.people.filter(p => !p.archived).sort((a, b) => a.name.localeCompare(b.name));
  const archived = s.people.filter(p => p.archived);
  const atlas = readAtlas();
  const row = p => h('li', { class: 'bal-row' },
    avatar(p.id),
    h('a', { class: 'bal-main', href: `#/person/${enc(p.id)}` }, h('span', { class: 'strong' }, p.name), h('span', { class: 'muted small' }, [p.venmo ? `@${p.venmo}` : 'No Venmo username', p.atlasId ? 'in Friend Atlas' : ''].filter(Boolean).join(' · '))),
    balanceTag(bal(p.id)),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Edit ${p.name}`, title: 'Edit', onclick: () => F.personDialog(p) }, icon('edit')));
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'People'), h('p', { class: 'muted' }, 'Friends you share bills with, and groups to pick them in one tap.')),
      h('div', { class: 'row-actions' },
        atlas.length ? button('From Friend Atlas', { ico: 'users', onclick: () => F.atlasDialog() }) : null,
        button('Person', { kind: 'primary', ico: 'plus', onclick: () => F.personDialog() }))),
    h('div', { class: 'cols' },
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('users'), 'Friends')),
        active.length ? h('ul', { class: 'bal-rows' }, active.map(row)) : h('p', { class: 'muted' }, 'No one yet.'),
        archived.length ? h('details', { class: 'more top-gap' }, h('summary', null, `Put aside (${archived.length})`), h('ul', { class: 'bal-rows' }, archived.map(row))) : null),
      h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, icon('cart'), 'Groups'), h('span', { class: 'spacer' }), button('Group', { kind: 'small', ico: 'plus', onclick: () => F.groupDialog() })),
        s.groups.length
          ? h('ul', { class: 'plain-rows' }, s.groups.map(g => h('li', null,
            h('button', { type: 'button', class: 'name-link', onclick: () => F.groupDialog(g) }, g.name),
            h('span', { class: 'muted small' }, g.members.map(m => nameOf(m)).join(', ') || 'No one'))))
          : h('p', { class: 'muted' }, 'Make a group like “Costco crew” or “Roommates” to pick everyone at once when you split a bill.'))));
}
