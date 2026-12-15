// The newer pages: Spending (with who owes what), the More hub, Secret
// Santa, the Shopping and wrapping list, and Thank-you notes.
import { h, icon, avatar, button, empty, money, plural, toast, field, openDialog, dialogHead, confirmDialog, segmented } from './ui.js';
import { store, go, now, rerender } from './ctx.js';
import { pageHead, backLink, amountText } from './views.js';
import { giftDialog, advanceGift } from './forms.js';
import { compareYears, spendingYears, ledger } from './spending.js';
import { shoppingList, toWrap, wrapChecklist, wrapCounts, thankYous, NO_STORE } from './lists.js';
import { drawNames, previousPairs } from './santa.js';
import { formatDate, daysUntil, relativeDays, todayISO, monthName } from './dates.js';
import { safeUrl, hostLabel } from './shop.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => monthName(i + 1).slice(0, 3));

// =====================================================================
// Spending
// =====================================================================

let spendYear = null;

export function spending() {
  const s = store.state;
  const thisYear = now().getFullYear();
  const years = spendingYears(s, thisYear);
  if (!years.includes(spendYear)) spendYear = thisYear;
  const c = compareYears(s, spendYear);
  const change = c.change;
  const people = c.people.map(r => ({ ...r, person: store.person(r.personId) })).filter(r => r.person);
  const occs = Object.entries(c.now.occasions).map(([id, v]) => ({ occasion: id ? store.occasion(id) : null, v })).sort((a, b) => b.v - a.v);

  return h('div', { class: 'stack' },
    pageHead('Spending', 'Everything you’ve paid for, across every occasion. Shared gifts count only your share.',
      years.length > 1 ? segmented(years.slice(0, 5).map(y => [y, String(y)]), spendYear, v => { spendYear = v; rerender(); }, { label: 'Year', small: true }) : null),
    h('div', { class: 'stats' },
      statTile('wallet', money(c.now.total), `Spent in ${spendYear}`),
      statTile('calendar', money(c.last.total), `Spent in ${spendYear - 1}`),
      statTile('arrow', change == null ? '—' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(Math.round(change * 100))}%`, change == null ? 'Change (no spending last year)' : change > 0 ? 'More than last year' : change < 0 ? 'Less than last year' : 'Same as last year'),
      statTile('gift', c.now.count, `${c.now.count === 1 ? 'Gift' : 'Gifts'} paid for`)),
    h('section', { class: 'tile panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'By month'), legend(spendYear)),
      monthChart(c.now.months, c.last.months, spendYear),
      h('details', { class: 'table-view' }, h('summary', null, 'Show as a table'),
        h('table', { class: 'data' }, h('thead', null, h('tr', null, h('th', null, 'Month'), h('th', null, String(spendYear)), h('th', null, String(spendYear - 1)))),
          h('tbody', null, MONTHS.map((m, i) => h('tr', null, h('td', null, m), h('td', null, money(c.now.months[i])), h('td', null, money(c.last.months[i])))))))),
    h('div', { class: 'cols' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'By person'), legend(spendYear)),
        people.length ? h('ul', { class: 'list spend-people' }, people.map(r => personSpendRow(r, people))) : h('p', { class: 'muted' }, 'Nothing paid for yet. Gifts count once they’re ordered or bought with a price.')),
      h('div', { class: 'stack' },
        h('section', { class: 'tile panel' },
          h('div', { class: 'panel-head' }, h('h2', null, 'By occasion')),
          occs.length ? h('ul', { class: 'list' }, occs.map(({ occasion: o, v }) => h('li', null, h(o ? 'a' : 'div', { class: `row${o ? ' link-row' : ''}`, href: o ? `#/occasion/${o.id}` : null },
            h('span', { class: 'grow' }, h('strong', null, o ? o.name : 'No occasion'), o ? h('small', null, formatDate(o.date, { weekday: false })) : null),
            h('span', { class: 'amount' }, money(v))))))
            : h('p', { class: 'muted small' }, `No spending in ${spendYear} yet.`)),
        owesPanel())));
}

function statTile(ico, num, label) {
  return h('div', { class: 'tile stat' }, h('span', { class: 'stat-ico' }, icon(ico)), h('span', { class: 'stat-num' }, num), h('span', { class: 'stat-label' }, label));
}
function legend(year) {
  return h('span', { class: 'legend' }, h('span', null, h('i', { class: 'sw now' }), year), h('span', null, h('i', { class: 'sw last' }), year - 1));
}

/** Twelve pairs of bars: this year and last year, with a hover label on each. */
function monthChart(nowM, lastM, year) {
  const max = Math.max(1, ...nowM, ...lastM);
  const ticks = niceTicks(max);
  const top = ticks.at(-1);
  return h('div', { class: 'mchart', role: 'img', 'aria-label': `Spending by month in ${year} and ${year - 1}. The table below has the numbers.` },
    h('div', { class: 'mchart-grid', 'aria-hidden': 'true' }, [...ticks].reverse().map(t => h('div', { class: 'tick' }, h('span', null, money(t))))),
    h('div', { class: 'mchart-cols' }, MONTHS.map((m, i) => h('div', { class: 'mcol', title: `${monthName(i + 1)}: ${money(nowM[i])} in ${year}, ${money(lastM[i])} in ${year - 1}` },
      h('div', { class: 'mbars' },
        h('span', { class: 'mbar now', style: { height: `${(nowM[i] / top) * 100}%` } }),
        h('span', { class: 'mbar last', style: { height: `${(lastM[i] / top) * 100}%` } })),
      h('span', { class: 'mlabel' }, m)))));
}
function niceTicks(max) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function personSpendRow(r, all) {
  const max = Math.max(1, ...all.map(x => Math.max(x.now, x.last)));
  const diff = r.now - r.last;
  return h('li', null, h('a', { class: 'row link-row spend-row', href: `#/person/${r.person.id}` },
    avatar(r.person, 'sm'),
    h('span', { class: 'grow' },
      h('strong', null, r.person.name),
      h('span', { class: 'pbars', title: `${money(r.now)} this year, ${money(r.last)} last year` },
        h('span', { class: 'pbar now', style: { width: `${(r.now / max) * 100}%` } }),
        h('span', { class: 'pbar last', style: { width: `${(r.last / max) * 100}%` } }))),
    h('span', { class: 'amount' }, money(r.now), h('small', { class: 'muted' }, r.last ? ` ${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))}` : ' new'))));
}

/** Who owes what on shared gifts, with buttons to mark each one paid. */
function owesPanel() {
  const entries = ledger(store.state);
  const open = entries.filter(e => e.owesYou || e.youOwe);
  const settled = entries.flatMap(e => e.items.filter(i => i.settled)).length;
  return h('section', { class: 'tile panel', id: 'owes' },
    h('div', { class: 'panel-head' }, h('h2', null, 'Who owes what')),
    open.length ? h('div', { class: 'stack-sm' }, open.map(e => h('div', { class: 'owe' },
      h('div', { class: 'owe-head' }, h('strong', null, e.name),
        h('span', { class: `owe-net ${e.net >= 0 ? 'pos' : 'neg'}` }, e.owesYou && e.youOwe
          ? (e.net === 0 ? 'You’re even overall' : e.net > 0 ? `Owes you ${money(e.net, { cents: true })} overall` : `You owe ${money(-e.net, { cents: true })} overall`)
          : e.net >= 0 ? `Owes you ${money(e.net, { cents: true })}` : `You owe ${money(-e.net, { cents: true })}`)),
      h('ul', { class: 'list' }, e.items.filter(i => !i.settled).map(i => {
        const p = store.person(i.gift.personId);
        return h('li', null, h('div', { class: 'row' },
          h('span', { class: 'grow' }, h('strong', null, i.gift.title), h('small', null, `${p ? `For ${p.name} · ` : ''}${i.dir === 'owes-you' ? `${e.name} owes you` : `You owe ${e.name}`} ${money(i.amount, { cents: true })}`)),
          button(i.dir === 'owes-you' ? 'Paid me' : 'I paid', { kind: 'small', ico: 'check', onclick: () => {
            if (i.dir === 'owes-you') store.settleShare(i.gift.id, i.share, true); else store.settleMine(i.gift.id, true);
            toast('Marked as paid', { action: 'Undo', onAction: () => { if (i.dir === 'owes-you') store.settleShare(i.gift.id, i.share, false); else store.settleMine(i.gift.id, false); } });
          } })));
      })))))
      : h('p', { class: 'muted small' }, entries.length ? 'All settled up.' : 'Split a gift with someone (in the gift’s “Split the cost” section) to keep track of who owes what.'),
    settled ? h('p', { class: 'muted small' }, `${plural(settled, 'share')} already paid back.`) : null);
}

// =====================================================================
// More
// =====================================================================

export function more() {
  const s = store.state;
  const n = now();
  const thanks = thankYous(s).todo.length;
  const shop = shoppingList(s, 'upcoming', n).reduce((t, g) => t + g.gifts.length, 0);
  const wrap = toWrap(s, n).length;
  const nextX = [...s.exchanges].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return h('div', { class: 'stack' },
    pageHead('More', 'Lists and tools for the busy season'),
    h('div', { class: 'grid tiles' },
      hubTile('bag', 'Shopping list', '#/shopping', `${plural(shop, 'idea')} to buy, grouped by store. Print it for a shopping trip, and tick off wrapping supplies.${wrap ? ` ${plural(wrap, 'gift')} to wrap.` : ''}`),
      hubTile('users', 'Secret Santa', '#/santa', nextX ? `${nextX.name}: ${nextX.draw ? 'names drawn' : 'ready to draw'}.` : 'Draw names for a family exchange, with rules like “couples don’t draw each other”.'),
      hubTile('note', 'Thank-you notes', '#/thanks', thanks ? `${plural(thanks, 'note')} still to write.` : 'Keep track of gifts you receive and the notes you’ve sent.'),
      hubTile('wallet', 'Spending and who owes what', '#/spending', 'Your yearly total by person and by month, compared with last year, and shared-gift balances.')));
}
function hubTile(ico, title, href, text) {
  return h('a', { class: 'tile otile hub', href }, h('span', { class: 'ot-main' }, h('span', { class: 'occ-ico' }, icon(ico)), h('span', { class: 'grow' }, h('h3', null, title))), h('p', { class: 'muted small' }, text));
}

// =====================================================================
// Shopping and wrapping
// =====================================================================

let shopScope = 'upcoming';

export function shopping() {
  const s = store.state;
  const n = now();
  const upcomingOcc = s.occasions.filter(o => daysUntil(o.date, n) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  if (shopScope !== 'upcoming' && !store.occasion(shopScope)) shopScope = 'upcoming';
  const groups = shoppingList(s, shopScope, n);
  const count = groups.reduce((t, g) => t + g.gifts.length, 0);
  const wrapGifts = toWrap(s, n);
  const counts = wrapCounts(wrapGifts);
  const supplies = wrapChecklist(s.wrap);
  const scopeName = shopScope === 'upcoming' ? 'everything coming up' : store.occasion(shopScope).name;
  const newSupply = h('input', { type: 'text', maxlength: 60, placeholder: 'Add something, e.g. Batteries', 'aria-label': 'Add a supply', 'data-key': 'new-supply' });

  return h('div', { class: 'stack shopping' },
    pageHead('Shopping list', `Ideas still to buy for ${scopeName}, grouped by store.`,
      h('select', { 'aria-label': 'Which occasion', onchange: e => { shopScope = e.target.value; rerender(); } },
        h('option', { value: 'upcoming' }, 'Everything coming up'), upcomingOcc.map(o => h('option', { value: o.id, selected: o.id === shopScope }, o.name))),
      button('Print', { kind: 'primary', ico: 'download', onclick: () => print() })),
    h('h1', { class: 'print-only' }, `Shopping list · ${scopeName}`),
    count ? h('div', { class: 'grid shop-groups' }, groups.map(gr => h('section', { class: 'tile panel shop-group' },
      h('div', { class: 'panel-head' }, h('h2', null, gr.store === NO_STORE ? gr.store : gr.store, gr.online ? h('small', { class: 'muted' }, ' · online') : null), h('span', { class: 'count' }, gr.gifts.length)),
      h('ul', { class: 'list checklist' }, gr.gifts.map(g => shopRow(g))))))
      : empty('bag', 'Nothing left to buy', shopScope === 'upcoming' ? 'Every idea for what’s coming up has been ordered or bought.' : 'Every idea for this occasion has been ordered or bought.'),
    h('p', { class: 'muted small no-print' }, 'Add a store to a gift (in its edit box) to group it here. Ticking an item marks it bought.'),
    h('div', { class: 'cols wrap-cols' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'To wrap'), h('span', { class: 'count' }, wrapGifts.length)),
        wrapGifts.length ? h('ul', { class: 'list checklist' }, wrapGifts.map(g => {
          const p = store.person(g.personId);
          return h('li', null, h('label', { class: 'check-row' },
            h('input', { type: 'checkbox', onchange: () => advanceGift(g, 'wrapped') }),
            h('span', { class: 'grow' }, h('strong', null, g.title), h('small', null, [p?.name, g.occasionId ? store.occasion(g.occasionId)?.name : null].filter(Boolean).join(' · ')))));
        })) : h('p', { class: 'muted small' }, 'Nothing waiting. Gifts show up here once they’re bought.')),
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'Wrapping supplies'), button('Untick all', { kind: 'small ghost', onclick: () => store.resetSupplies() })),
        counts.gifts ? h('p', { class: 'small muted' }, `For ${plural(counts.gifts, 'gift')}: about ${plural(counts.tags, 'tag')} and ${plural(counts.cards, 'card')} (one per person).`) : null,
        h('ul', { class: 'list checklist' }, supplies.map(x => h('li', null, h('label', { class: 'check-row' },
          h('input', { type: 'checkbox', checked: x.have, onchange: e => store.toggleSupply(x.name, e.target.checked) }),
          h('span', { class: `grow${x.have ? ' done' : ''}` }, x.name),
          x.custom ? h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove ${x.name}`, onclick: e => { e.preventDefault(); store.removeSupply(x.name); } }, icon('x')) : null)))),
        h('form', { class: 'quick-row no-print', onsubmit: e => { e.preventDefault(); store.addSupply(newSupply.value); } }, newSupply, button('Add', { type: 'submit' })))));
}

function shopRow(g) {
  const p = store.person(g.personId);
  const o = g.occasionId ? store.occasion(g.occasionId) : null;
  const url = safeUrl(g.url);
  return h('li', null, h('div', { class: 'check-row' },
    h('input', { type: 'checkbox', 'aria-label': `Bought ${g.title}`, onchange: e => { e.target.checked = false; advanceGift(g, 'bought'); } }),
    h('span', { class: 'grow' },
      h('button', { type: 'button', class: 'linkish plain', onclick: () => giftDialog(g) }, h('strong', null, g.title)),
      h('small', null, [p?.name, o?.name, g.notes].filter(Boolean).join(' · '))),
    h('span', { class: 'amount' }, amountText(g)),
    url ? h('a', { class: 'icon-btn sm', href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Open ${hostLabel(url)}` }, icon('external')) : null));
}

// =====================================================================
// Secret Santa
// =====================================================================

export function santaList() {
  const list = [...store.state.exchanges].sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
  return h('div', { class: 'stack' },
    backLink('More', '/more'),
    pageHead('Secret Santa', 'Everyone draws one name. Nobody draws themselves, and couples never draw each other.',
      button('New draw', { kind: 'primary', ico: 'plus', onclick: () => exchangeDialog().then(x => x && go(`/santa/${x.id}`)) })),
    list.length ? h('div', { class: 'grid tiles' }, list.map(x => h('a', { class: 'tile otile', href: `#/santa/${x.id}` },
      h('span', { class: 'ot-main' }, h('span', { class: 'occ-ico' }, icon('users')),
        h('span', { class: 'grow' }, h('h3', null, x.name), h('span', { class: 'muted small' }, [x.date ? formatDate(x.date, { weekday: false }) : null, plural(x.participants.length, 'person', 'people'), x.budget != null ? `${money(x.budget)} limit` : null].filter(Boolean).join(' · '))),
        h('span', { class: `when${x.draw ? '' : ' soon'}` }, x.draw ? 'Drawn' : 'Not drawn')))))
      : empty('users', 'No exchanges yet', 'Set up who’s in, mark the couples, then draw names. You can reveal each person’s match one at a time, so the phone can be passed around.',
        button('Set one up', { kind: 'primary', ico: 'plus', onclick: () => exchangeDialog().then(x => x && go(`/santa/${x.id}`)) })));
}

const revealed = new Set();

/** The exchange before this one with the most people in common, for "don't repeat last time". */
function previousExchange(x) {
  const names = new Set(x.participants.map(p => p.name.toLowerCase()));
  return store.state.exchanges
    .filter(o => o.id !== x.id && o.draw && (o.date || o.createdAt) < (x.date || x.createdAt))
    .map(o => ({ o, shared: o.participants.filter(p => names.has(p.name.toLowerCase())).length }))
    .filter(e => e.shared >= 2)
    .sort((a, b) => (b.o.date || b.o.createdAt).localeCompare(a.o.date || a.o.createdAt))[0]?.o || null;
}

function runDraw(x) {
  const prev = x.avoidRepeat ? previousExchange(x) : null;
  const ids = x.participants.map(p => p.id);
  let res = drawNames(ids, { couples: x.couples, avoid: previousPairs(x, prev) });
  let note = '';
  if (!res.ok && prev) { res = drawNames(ids, { couples: x.couples }); note = res.ok ? ' Some pairs from last time had to repeat.' : ''; }
  if (!res.ok) {
    const who = res.who && x.participants.find(p => p.id === res.who)?.name;
    toast(res.reason === 'stuck' ? `${who} has nobody they’re allowed to draw. Remove a rule or add someone.` : res.reason === 'rules' ? 'The rules leave no way to draw names. Remove a couple or add someone.' : res.reason);
    return;
  }
  revealed.clear();
  store.saveExchange({ ...x, draw: res.pairs, drawnAt: new Date().toISOString() });
  toast(`Names drawn.${note}`);
}

export function santaPage(id) {
  const x = store.exchange(id);
  if (!x) return h('div', { class: 'stack' }, backLink('Secret Santa', '/santa'), empty('search', 'Not found', 'That exchange isn’t on your list.'));
  const nameOf = pid => x.participants.find(p => p.id === pid)?.name || '?';
  const coupled = new Map();
  for (const [a, b] of x.couples) { coupled.set(a, b); coupled.set(b, a); }
  const prev = previousExchange(x);
  const me = x.participants.find(p => p.name.trim().toLowerCase() === 'me');
  const mine = me && x.draw ? x.participants.find(p => p.id === x.draw[me.id]) : null;

  return h('div', { class: 'stack' },
    backLink('Secret Santa', '/santa'),
    h('section', { class: 'tile occ-head' },
      h('span', { class: 'occ-ico xl' }, icon('users')),
      h('div', { class: 'grow' },
        h('p', { class: 'eyebrow' }, 'Secret Santa'),
        h('h1', null, x.name),
        h('p', { class: 'muted' }, [x.date ? formatDate(x.date, { now: now(), year: true }) : null, x.budget != null ? `Spending limit ${money(x.budget)}` : null, plural(x.participants.length, 'person', 'people')].filter(Boolean).join(' · '))),
      h('div', { class: 'row-actions' },
        button('Edit', { ico: 'edit', onclick: () => exchangeDialog(x) }),
        x.draw ? button('Draw again', { onclick: async () => { if (await confirmDialog('Everyone gets a new name. Anyone who already knows theirs will need telling again.', { title: 'Draw again?', ok: 'Draw again', danger: false })) runDraw(store.exchange(id)); } })
          : button('Draw names', { kind: 'primary', ico: 'sparkle', onclick: () => runDraw(x), disabled: x.participants.length < 3 }))),
    h('div', { class: 'cols' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, x.draw ? 'Who has whom' : 'Who’s in'),
          x.draw ? button(revealed.size === x.participants.length ? 'Hide all' : 'Show all', { kind: 'small ghost', onclick: () => { if (revealed.size === x.participants.length) revealed.clear(); else x.participants.forEach(p => revealed.add(`${x.id}:${p.id}`)); rerender(); } }) : null),
        x.participants.length < 3 ? h('p', { class: 'muted small' }, 'Add at least three people to draw names.') : null,
        h('ul', { class: 'list' }, x.participants.map(p => {
          const key = `${x.id}:${p.id}`;
          const shown = revealed.has(key);
          return h('li', null, h('div', { class: 'row santa-row' },
            h('span', { class: 'grow' }, h('strong', null, p.name), coupled.has(p.id) ? h('small', null, `With ${nameOf(coupled.get(p.id))}`) : null),
            x.draw ? (shown
              ? h('span', { class: 'santa-match' }, icon('gift'), nameOf(x.draw[p.id]), button('Hide', { kind: 'small ghost', onclick: () => { revealed.delete(key); rerender(); } }))
              : button(`Show ${p.name}’s name`, { kind: 'small', onclick: () => { revealed.add(key); rerender(); } })) : null));
        })),
        x.draw ? h('p', { class: 'muted small' }, 'Pass the phone around: each person taps their own button, then Hide.') : null),
      h('div', { class: 'stack' },
        h('section', { class: 'tile panel' },
          h('div', { class: 'panel-head' }, h('h2', null, 'Rules')),
          h('ul', { class: 'list rules' },
            h('li', null, 'Nobody draws themselves.'),
            x.couples.length ? x.couples.map(([a, b]) => h('li', null, `${nameOf(a)} and ${nameOf(b)} don’t draw each other.`)) : h('li', { class: 'muted' }, 'No couples marked.'),
            h('li', null, x.avoidRepeat ? (prev ? `Nobody gets the same person as in ${prev.name}.` : 'Nobody gets the same person as last time (once there’s a last time).') : 'Repeats from last time are allowed.'))),
        mine ? h('section', { class: 'tile panel' },
          h('div', { class: 'panel-head' }, h('h2', null, 'Your match')),
          h('p', null, 'You’re buying for ', h('strong', null, mine.name), x.budget != null ? ` (up to ${money(x.budget)})` : '', '.'),
          mine.personId && store.person(mine.personId) ? h('div', { class: 'row-actions' },
            button('Find gifts', { kind: 'small', ico: 'search', onclick: () => go(`/find?person=${mine.personId}`) }),
            button('Add idea', { kind: 'small', ico: 'plus', onclick: () => giftDialog(null, { personId: mine.personId }) })) : null) : null)));
}

/** Set up or edit an exchange: who's in, couples, budget and date. */
export function exchangeDialog(exchange = null) {
  const isNew = !exchange;
  const y = now().getFullYear();
  const x = exchange ? structuredClone(exchange) : { name: `Secret Santa ${y}`, date: `${y}-12-25`, budget: null, participants: [], couples: [], avoidRepeat: true };
  return openDialog(close => {
    const name = h('input', { type: 'text', required: true, maxlength: 80, value: x.name, autofocus: true });
    const date = h('input', { type: 'date', value: x.date });
    const budget = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: x.budget ?? '', placeholder: 'e.g. 30' });
    const avoid = h('input', { type: 'checkbox', checked: x.avoidRepeat });
    let people = x.participants.map(p => ({ ...p }));
    let couples = x.couples.map(c => [...c]);
    const box = h('div', { class: 'stack-sm' });
    const newName = h('input', { type: 'text', maxlength: 60, placeholder: 'Someone not on your list, e.g. Priya', 'aria-label': 'Add a name' });
    const addName = (n, personId = '') => {
      const t = n.trim();
      if (!t || people.some(p => p.name.toLowerCase() === t.toLowerCase())) return;
      people.push({ id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: t, personId });
      draw();
    };
    newName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addName(newName.value); newName.value = ''; newName.focus(); } });
    function draw() {
      const inIds = new Set(people.map(p => p.personId).filter(Boolean));
      const hasMe = people.some(p => p.name.toLowerCase() === 'me');
      const quick = [
        ...(hasMe ? [] : [h('button', { type: 'button', class: 'chip add', onclick: () => addName('Me') }, icon('plus'), 'Me')]),
        ...store.state.people.filter(p => !inIds.has(p.id) && !people.some(q => q.name.toLowerCase() === p.name.toLowerCase()))
          .map(p => h('button', { type: 'button', class: 'chip add', onclick: () => addName(p.name, p.id) }, icon('plus'), p.name)),
      ];
      const opts = sel => [h('option', { value: '' }, 'Choose…'), ...people.map(p => h('option', { value: p.id, selected: p.id === sel }, p.name))];
      couples = couples.filter(([a, b]) => people.some(p => p.id === a) && people.some(p => p.id === b));
      box.replaceChildren(
        people.length ? h('div', { class: 'chips' }, people.map((p, i) => h('span', { class: 'chip' }, p.name,
          h('button', { type: 'button', class: 'chip-x', 'aria-label': `Remove ${p.name}`, onclick: () => { people.splice(i, 1); draw(); } }, icon('x'))))) : h('p', { class: 'muted small' }, 'Nobody yet.'),
        quick.length ? h('div', { class: 'chips' }, h('span', { class: 'muted small' }, 'Add: '), quick) : null,
        h('div', { class: 'quick-row' }, newName, button('Add', { onclick: () => { addName(newName.value); newName.value = ''; } })),
        h('span', { class: 'field-label' }, 'Couples (they won’t draw each other)'),
        ...couples.map((c, i) => h('div', { class: 'couple-row' },
          h('select', { 'aria-label': 'Partner one', onchange: e => { c[0] = e.target.value; } }, opts(c[0])), h('span', { class: 'muted' }, 'and'),
          h('select', { 'aria-label': 'Partner two', onchange: e => { c[1] = e.target.value; } }, opts(c[1])),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove couple', onclick: () => { couples.splice(i, 1); draw(); } }, icon('x')))),
        people.length >= 2 ? button('Add a couple', { kind: 'small', ico: 'plus', onclick: () => { couples.push(['', '']); draw(); } }) : null);
    }
    draw();
    const submit = e => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      const cleanCouples = couples.filter(([a, b]) => a && b && a !== b);
      const changed = !exchange || JSON.stringify(exchange.participants.map(p => p.id)) !== JSON.stringify(people.map(p => p.id)) || JSON.stringify(exchange.couples) !== JSON.stringify(cleanCouples);
      const saved = store.saveExchange({ ...x, name: name.value, date: date.value, budget: budget.value, avoidRepeat: avoid.checked, participants: people, couples: cleanCouples,
        draw: changed ? null : x.draw });
      if (exchange?.draw && changed) toast('People or couples changed, so the names need drawing again.');
      else toast(isNew ? 'Exchange added' : 'Saved');
      close(saved);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(isNew ? 'New Secret Santa' : `Edit ${x.name}`, close, 'users'),
      field('Name', name),
      h('div', { class: 'grid2' }, field('Exchange day', date), field('Spending limit', budget, 'Optional.')),
      h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, 'Who’s in'), box),
      h('label', { class: 'field toggle tight' }, avoid, h('span', null, h('span', { class: 'field-label' }, 'Don’t repeat last time'), h('span', { class: 'field-hint' }, 'Nobody gets the person they had in your previous exchange with these people.'))),
      h('div', { class: 'dlg-actions' },
        !isNew ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          if (await confirmDialog(`Delete ${x.name}?`)) { store.removeExchange(x.id); close(null); go('/santa'); }
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Add' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'New Secret Santa' : 'Edit Secret Santa', wide: true });
}

// =====================================================================
// Thank-you notes
// =====================================================================

const HOW = [['card', 'Card'], ['note', 'Note'], ['message', 'Message'], ['call', 'Call'], ['in person', 'In person']];

export function thanks() {
  const s = store.state;
  const { todo, done } = thankYous(s);
  const n = now();
  return h('div', { class: 'stack' },
    backLink('More', '/more'),
    pageHead('Thank-you notes', 'Gifts you’ve received, and who you’ve thanked.',
      button('Add a gift I got', { kind: 'primary', ico: 'plus', onclick: () => receivedDialog() })),
    h('div', { class: 'cols' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'To thank'), h('span', { class: 'count' }, todo.length)),
        todo.length ? h('ul', { class: 'list' }, todo.map(r => h('li', null, h('div', { class: 'row' },
          h('button', { type: 'button', class: 'gift-title grow', onclick: () => receivedDialog(r) },
            h('span', null, r.item ? `${r.item} from ${r.from}` : r.from),
            h('small', null, [r.occasionId ? store.occasion(r.occasionId)?.name : null, `Received ${relativeDays(daysUntil(r.date, n)).toLowerCase()}`].filter(Boolean).join(' · '))),
          button('Thanked', { kind: 'small', ico: 'check', onclick: () => {
            store.setThanked(r.id, todayISO(n));
            toast(`Thanked ${r.from}`, { action: 'Undo', onAction: () => store.setThanked(r.id, '') });
          } })))))
          : h('p', { class: 'muted' }, s.received.length ? 'All caught up.' : 'Nothing yet. Add gifts as you open them, then tick them off once you’ve said thank you.')),
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'Thanked'), h('span', { class: 'count' }, done.length)),
        done.length ? h('ul', { class: 'list' }, done.map(r => h('li', null, h('div', { class: 'row past' },
          h('button', { type: 'button', class: 'gift-title grow', onclick: () => receivedDialog(r) },
            h('span', null, r.item ? `${r.item} from ${r.from}` : r.from),
            h('small', null, [r.how ? HOW.find(([k]) => k === r.how)[1] : 'Thanked', formatDate(r.thankedOn, { weekday: false })].join(' · '))),
          icon('check', 'dim')))))
          : h('p', { class: 'muted small' }, 'Thank-yous you’ve sent show up here.'))));
}

export function receivedDialog(rec = null) {
  const isNew = !rec;
  const r = rec || { from: '', personId: '', occasionId: '', item: '', date: todayISO(now()), thankedOn: '', how: '', notes: '' };
  return openDialog(close => {
    const from = h('input', { type: 'text', required: true, maxlength: 80, value: r.from, list: 'from-list', autofocus: true, placeholder: 'e.g. Aunt Rita' });
    const fromList = h('datalist', { id: 'from-list' }, store.state.people.map(p => h('option', { value: p.name })));
    const item = h('input', { type: 'text', maxlength: 200, value: r.item, placeholder: 'e.g. Cookbook' });
    const date = h('input', { type: 'date', value: r.date });
    const occ = h('select', null, h('option', { value: '' }, 'None'),
      [...store.state.occasions].sort((a, b) => b.date.localeCompare(a.date)).map(o => h('option', { value: o.id, selected: o.id === r.occasionId }, o.name)));
    const thanked = h('input', { type: 'checkbox', checked: !!r.thankedOn });
    let how = r.how || 'card';
    const howSeg = segmented(HOW, how, v => { how = v; }, { label: 'How', small: true });
    const notes = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Anything to mention in the note…' }, r.notes);
    const submit = e => {
      e.preventDefault();
      if (!from.value.trim()) { from.focus(); return; }
      const match = store.state.people.find(p => p.name.toLowerCase() === from.value.trim().toLowerCase());
      store.saveReceived({ ...r, from: from.value, personId: match?.id || '', item: item.value, date: date.value, occasionId: occ.value, notes: notes.value,
        thankedOn: thanked.checked ? (r.thankedOn || todayISO(now())) : '', how: thanked.checked ? how : '' });
      toast(isNew ? 'Added' : 'Saved');
      close(true);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(isNew ? 'A gift you received' : 'Edit', close, 'gift'),
      h('div', { class: 'grid2' }, field('From', h('div', null, from, fromList)), field('Gift', item)),
      h('div', { class: 'grid2' }, field('Received', date), field('Occasion', occ)),
      h('label', { class: 'field toggle tight' }, thanked, h('span', null, h('span', { class: 'field-label' }, 'I’ve said thank you'))),
      field('How', howSeg),
      field('Notes', notes),
      h('div', { class: 'dlg-actions' },
        !isNew ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          if (await confirmDialog('Delete this entry?')) { store.removeReceived(r.id); close(null); }
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Add' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: 'A gift you received' });
}
