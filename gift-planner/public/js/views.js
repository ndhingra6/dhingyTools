// The pages: Overview, People (and one person), Occasions (and one occasion),
// the Gifts board and Find gifts. Each returns a fresh DOM tree; app.js
// redraws the current page whenever the list changes.
import { h, icon, avatar, statusPill, bar, button, linkButton, empty, money, plural, toast, chipInput, downloadFile, deliveryChip, deliveryText } from './ui.js';
import { store, go, now, rerender } from './ctx.js';
import { personDialog, occasionDialog, giftDialog, planBirthday, advanceGift, advanceLabel, nextStatus, planningContext, settingsDialog } from './forms.js';
import { STATUSES, STATUS_LABEL, occasionSummary, statusCounts, upcoming, nextOccasionFor, budgetFor, deliveryInfo, deliveryAlerts } from './store.js';
import { occasionType, daysUntil, relativeDays, formatDate, formatMonthDay, nextBirthday, todayISO } from './dates.js';
import { suggestionsFor, normalize } from './ideas.js';
import { amazonSearchUrl, googleShoppingUrl, safeUrl, hostLabel } from './shop.js';
import { getKey, liveSearch, estimateCost, LiveSearchError } from './live.js';
import { downloadCalendar, atlasImportDialog, atlasFriend, addressBlock, shortPlace, formatAddress } from './connect.js';
import { readAtlas, matchAtlas } from './atlas.js';
import { giftHistory, similarPastGifts, shoppingAge } from './history.js';
import { myCost, ledgerTotals } from './spending.js';
import { thankYous, toWrap, shoppingList } from './lists.js';
import { openDialog, dialogHead } from './ui.js';

const regionKey = () => store.state.settings.region;
const occIcon = (type, size = '') => h('span', { class: `occ-ico ${size}`.trim() }, icon(occasionType(type).icon));
const when = iso => `${formatDate(iso, { now: now() })} · ${relativeDays(daysUntil(iso, now()))}`;

export function pageHead(title, sub, ...actions) {
  return h('div', { class: 'page-head' },
    h('div', null, h('h1', null, title), sub ? h('p', { class: 'muted' }, sub) : null),
    actions.length ? h('div', { class: 'row-actions' }, actions) : null);
}
export function meter(label, value, barEl) {
  return h('div', { class: 'meter' }, h('div', { class: 'meter-top' }, h('span', null, label), h('span', { class: 'meter-val' }, value)), barEl);
}
export function backLink(label, path) {
  return h('a', { class: 'back', href: `#${path}` }, icon('back'), label);
}
function notFound(text, path, label) {
  return h('div', { class: 'stack' }, backLink(label, path), empty('search', 'Not found', text));
}
/** Where one person's gift for an occasion stands, from occasionSummary's row. */
function rowState(r) {
  if (r.wrapped) return { cls: 'is-wrapped', label: 'Wrapped' };
  if (r.late && !r.inHand) return { cls: 'is-late', label: 'Arriving late' };
  if (r.inHand) return { cls: 'is-covered', label: 'Bought' };
  if (r.covered) return { cls: 'is-ordered', label: 'Ordered' };
  return { cls: '', label: 'To get' };
}
const giftTiming = g => deliveryChip(deliveryInfo(store.state, g, now()));

/** "Post to Dallas, TX" on a gift that has to be sent, until it's given. */
function postChip(g) {
  if (!g.post || g.status === 'given') return null;
  const p = store.person(g.personId);
  const f = p ? atlasFriend(p) : null;
  const place = shortPlace(f);
  return h('span', { class: `due post${f && formatAddress(f) ? '' : ' due-warn'}`, title: f ? `${f.name}\n${formatAddress(f)}` : 'No address yet: import this person from Friend Atlas' },
    icon('house'), place ? `Post to ${place}` : 'Post: no address yet');
}

/** "Split with Dev" / "Dev paid" on a shared gift. */
export function shareChip(g) {
  if (!g.shares?.length) return null;
  const names = g.shares.map(x => x.name);
  const text = g.paidBy ? `${g.paidBy} paid · your share ${money(myCost(g), { cents: true })}` : `Split with ${names.join(', ')}`;
  return h('span', { class: 'due share-chip' }, icon('users'), text);
}

export function amountText(g) {
  if (g.price != null && g.shares?.length) return money(myCost(g), { cents: true });
  if (g.price != null) return money(g.price, { cents: true });
  if (g.estimate) return `~${money(g.estimate[0])}–${money(g.estimate[1])}`;
  return '';
}

/** One gift as a row: status, title (opens the editor), amount, link and next step. */
export function giftRow(g, { showPerson = false, showOccasion = true } = {}) {
  const p = store.person(g.personId);
  const o = g.occasionId ? store.occasion(g.occasionId) : null;
  const url = safeUrl(g.url);
  const sub = [showPerson && p ? p.name : null, showOccasion ? (o ? o.name : 'No occasion yet') : null, g.notes || null].filter(Boolean).join(' · ');
  const next = nextStatus(g.status);
  return h('li', { class: `gift-row st-${g.status}` },
    statusPill(g.status),
    h('button', { type: 'button', class: 'gift-title', onclick: () => giftDialog(g), title: 'Edit' }, h('span', null, g.title), sub ? h('small', null, sub) : null, giftTiming(g), postChip(g), shareChip(g)),
    h('span', { class: 'amount', title: g.shares?.length ? `Your share of ${money(g.price ?? 0, { cents: true })}` : null }, amountText(g)),
    url ? h('a', { class: 'icon-btn', href: url, target: '_blank', rel: 'noopener noreferrer', title: `Open on ${hostLabel(url)}`, 'aria-label': `Open the link for ${g.title}` }, icon('external')) : h('span', { class: 'icon-spacer' }),
    next ? button(advanceLabel(g.status), { kind: 'small ghost advance', ico: 'check', title: advanceLabel(g.status), onclick: () => advanceGift(g) }) : h('span', { class: 'advance-spacer' }));
}

// =====================================================================
// Overview
// =====================================================================

let quickPersonId = null;

export function overview() {
  if (store.isEmpty()) return welcome();
  const s = store.state;
  const items = upcoming(s, { now: now() });
  const nextOcc = items.find(i => i.kind === 'occasion')?.occasion || null;
  const c = statusCounts(s.gifts);
  return h('div', { class: 'stack' },
    backupNudge(),
    nextOcc ? hero(nextOcc) : h('section', { class: 'tile hero' },
      h('div', { class: 'hero-main' }, occIcon('other', 'lg'),
        h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, 'Next up'), h('h2', { class: 'hero-title' }, 'Nothing planned yet'),
          h('p', { class: 'muted' }, 'Add an occasion, like Christmas or a birthday, to set budgets and track who still needs a gift.'))),
      h('div', { class: 'row-actions' }, button('Add an occasion', { kind: 'primary', ico: 'plus', onclick: () => occasionDialog() }))),
    h('div', { class: 'stats' },
      stat('bookmark', c.idea, 'Ideas saved', '/gifts'),
      stat('truck', c.ordered, 'Ordered, on the way', '/gifts'),
      stat('bag', c.bought, 'Bought, to wrap', '/gifts'),
      stat('bow', c.wrapped, 'Wrapped', '/gifts')),
    h('div', { class: 'cols' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'Coming up'), h('a', { href: '#/occasions', class: 'more' }, 'All occasions', icon('chevron'))),
        items.length ? h('ul', { class: 'list' }, items.slice(0, 7).map(upcomingRow))
          : h('p', { class: 'muted' }, 'Nothing in the next year. Add occasions or birthdays to see them here.')),
      h('div', { class: 'stack' },
        deliveryPanel(),
        looseEnds(),
        nextOcc ? toGetPanel(nextOcc) : null,
        quickIdea(),
        recentIdeas())));
}

function welcome() {
  return h('div', { class: 'stack' },
    h('section', { class: 'tile welcome' },
      h('div', { class: 'welcome-ico' }, icon('bow')),
      h('h1', null, 'Your gift list starts here'),
      h('p', null, 'Add the people you buy for and the occasions coming up, with a budget for each. Save ideas whenever they come to you, get suggestions from each person’s interests, and follow every gift from idea to ordered, bought and wrapped.'),
      h('div', { class: 'row-actions center' },
        button('Add a person', { kind: 'primary', ico: 'plus', onclick: () => personDialog() }),
        button('Add an occasion', { ico: 'calendar', onclick: () => occasionDialog() }),
        button('Try a sample list', { kind: 'ghost', onclick: () => { store.loadSample(now()); toast('Sample list loaded. Erase it any time in Settings.'); } }))),
    h('div', { class: 'features' },
      feature('users', 'People and interests', 'Note what each person loves. Find gifts turns their interests into ideas, with Amazon and Google searches set to your budget.'),
      feature('calendar', 'Occasions and budgets', 'Christmas, birthdays, anniversaries and more, with a budget for each person and a running total of what you’ve spent.'),
      feature('bow', 'Idea, ordered, wrapped', 'Jot ideas down all year, get a nudge when it’s time to order, and a warning if something won’t arrive in time.')));
}
const feature = (ico, title, text) => h('div', { class: 'tile feature' }, h('span', { class: 'feature-ico' }, icon(ico)), h('h3', null, title), h('p', { class: 'muted' }, text));

function stat(ico, value, label, path) {
  return h('a', { class: 'tile stat', href: `#${path}` }, h('span', { class: 'stat-ico' }, icon(ico)), h('span', { class: 'stat-num' }, value), h('span', { class: 'stat-label' }, label));
}

function hero(o) {
  const sum = occasionSummary(store.state, o);
  const days = daysUntil(o.date, now());
  return h('section', { class: 'tile hero' },
    h('div', { class: 'hero-main' },
      occIcon(o.type, 'lg'),
      h('div', { class: 'grow' },
        h('p', { class: 'eyebrow' }, 'Next up'),
        h('h2', { class: 'hero-title' }, h('a', { href: `#/occasion/${o.id}` }, o.name)),
        h('p', { class: 'muted' }, formatDate(o.date, { now: now() }))),
      h('div', { class: 'countdown' }, days === 0 ? h('span', { class: 'big' }, 'Today')
        : [h('span', { class: 'big' }, days), h('span', null, days === 1 ? 'day to go' : 'days to go')])),
    sum.total ? h('div', { class: 'hero-meters' },
      meter('Have a gift', `${sum.covered} of ${sum.total}`, bar(sum.covered, sum.total, { tone: 'ok' })),
      meter('Wrapped', `${sum.wrapped} of ${sum.total}`, bar(sum.wrapped, sum.total, { tone: 'gold' })),
      meter('Spent', sum.budget ? `${money(sum.spent)} of ${money(sum.budget)}` : money(sum.spent), bar(sum.spent, sum.budget, { tone: sum.budget ? undefined : 'muted' })))
      : h('p', { class: 'muted' }, 'No one is on this occasion yet.'),
    h('div', { class: 'hero-foot' },
      sum.total ? h('div', { class: 'who-row' }, sum.rows.map(r => { const st = rowState(r); return h('a', { class: `who ${st.cls}`, href: `#/person/${r.person.id}` },
        avatar(r.person), h('span', { class: 'who-name' }, r.person.name), h('small', null, st.label)); })) : h('span'),
      h('div', { class: 'row-actions' },
        sum.total ? null : button('Add people', { kind: 'small', ico: 'plus', onclick: () => occasionDialog(o) }),
        linkButton('Open', `#/occasion/${o.id}`, { kind: 'small' }))));
}

function upcomingRow(item) {
  if (item.kind === 'occasion') {
    const o = item.occasion;
    const sum = occasionSummary(store.state, o);
    return h('li', null, h('a', { class: 'row link-row', href: `#/occasion/${o.id}` },
      occIcon(o.type, 'sm'),
      h('span', { class: 'grow' }, h('strong', null, o.name), h('small', null, when(o.date))),
      sum.total ? h('span', { class: `count-chip ${sum.covered === sum.total ? 'done' : ''}` }, `${sum.covered}/${sum.total}`) : null,
      icon('chevron', 'dim')));
  }
  const p = item.person;
  return h('li', null, h('div', { class: 'row' },
    h('span', { class: 'occ-ico sm' }, icon('cake')),
    h('span', { class: 'grow' }, h('a', { href: `#/person/${p.id}` }, h('strong', null, `${p.name}’s birthday`)), h('small', null, when(item.date))),
    button('Plan it', { kind: 'small', onclick: () => planBirthday(p) })));
}

/** Gifts to order soon, and orders that may not arrive in time. */
function deliveryPanel() {
  const alerts = deliveryAlerts(store.state, now());
  if (!alerts.length) return null;
  return h('section', { class: 'tile panel' },
    h('div', { class: 'panel-head' }, h('h2', null, 'Order and delivery'), alerts.length > 6 ? h('a', { href: '#/gifts', class: 'more' }, `All ${alerts.length}`, icon('chevron')) : null),
    h('ul', { class: 'list' }, alerts.slice(0, 6).map(({ gift: g, info }) => {
      const p = store.person(g.personId);
      return h('li', null, h('div', { class: `row due-row due-${info.level}` },
        p ? avatar(p, 'sm') : null,
        h('button', { type: 'button', class: 'gift-title grow', onclick: () => giftDialog(g), title: 'Edit' },
          h('span', null, g.title), h('small', null, [p?.name, info.occasion?.name].filter(Boolean).join(' · ')),
          h('span', { class: `due-text due-${info.level}` }, deliveryText(info, { long: true }))),
        g.status === 'idea' ? button('Mark ordered', { kind: 'small', ico: 'truck', onclick: () => advanceGift(g) })
          : info.kind === 'overdue' ? button('Arrived', { kind: 'small', ico: 'check', onclick: () => advanceGift(g) })
          : button('Edit', { kind: 'small', ico: 'edit', onclick: () => giftDialog(g) })));
    })));
}

/** Thank-yous to write, money owed on shared gifts, and gifts to wrap. */
function looseEnds() {
  const s = store.state;
  const n = now();
  const thanks = thankYous(s).todo.length;
  const owed = ledgerTotals(s);
  const wrap = toWrap(s, n).length;
  const shop = shoppingList(s, 'upcoming', n).reduce((t, gr) => t + gr.gifts.length, 0);
  const rows = [
    thanks ? ['note', `${plural(thanks, 'thank-you note')} to write`, '#/thanks', 'Thank-yous'] : null,
    owed.owesYou ? ['wallet', `${money(owed.owesYou, { cents: true })} owed to you on shared gifts`, '#/spending', 'Who owes what'] : null,
    owed.youOwe ? ['wallet', `You owe ${money(owed.youOwe, { cents: true })} on shared gifts`, '#/spending', 'Who owes what'] : null,
    wrap ? ['bow', `${plural(wrap, 'gift')} to wrap`, '#/shopping', 'Wrapping list'] : null,
    shop ? ['bag', `${plural(shop, 'idea')} still to buy`, '#/shopping', 'Shopping list'] : null,
  ].filter(Boolean);
  if (!rows.length) return null;
  return h('section', { class: 'tile panel' },
    h('div', { class: 'panel-head' }, h('h2', null, 'Loose ends')),
    h('ul', { class: 'list' }, rows.map(([ico, text, href, label]) => h('li', null, h('a', { class: 'row link-row', href },
      h('span', { class: 'occ-ico sm' }, icon(ico)), h('span', { class: 'grow' }, h('strong', null, text)), h('small', { class: 'muted' }, label), icon('chevron', 'dim'))))));
}

function toGetPanel(o) {
  const sum = occasionSummary(store.state, o);
  if (!sum.total) return null;
  const left = sum.rows.filter(r => !r.covered);
  return h('section', { class: 'tile panel' },
    h('div', { class: 'panel-head' }, h('h2', null, `Still to get for ${o.name}`)),
    left.length ? h('ul', { class: 'list' }, left.map(r => h('li', null, h('div', { class: 'row' },
      avatar(r.person, 'sm'),
      h('span', { class: 'grow' }, h('a', { href: `#/person/${r.person.id}` }, h('strong', null, r.person.name)),
        h('small', null, [r.budget != null ? `Budget ${money(r.budget)}` : 'No budget set', r.gifts.length ? plural(r.gifts.length, 'idea') : null].filter(Boolean).join(' · '))),
      button('Find gifts', { kind: 'small', ico: 'search', onclick: () => go(`/find?person=${r.person.id}&occasion=${o.id}`) })))))
      : h('p', { class: 'muted' }, sum.wrapped === sum.total ? 'Everyone has a gift, and they’re all wrapped.' : `Everyone has a gift. ${sum.total - sum.wrapped} still to wrap.`));
}

function quickIdea() {
  const people = store.state.people;
  if (!people.length) return null;
  if (!store.person(quickPersonId)) quickPersonId = people[0].id;
  const input = h('input', { type: 'text', maxlength: 200, placeholder: 'e.g. the scarf she liked at the market', 'aria-label': 'Gift idea', 'data-key': 'quick-idea' });
  const who = h('select', { 'aria-label': 'For', onchange: e => { quickPersonId = e.target.value; } },
    people.map(p => h('option', { value: p.id, selected: p.id === quickPersonId }, p.name)));
  return h('form', {
    class: 'tile panel quick',
    onsubmit: e => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      const hit = similarPastGifts(store.state, who.value, title, { now: now() })[0];
      const g = store.saveGift({ personId: who.value, title, status: 'idea' });
      const name = store.person(who.value).name;
      toast(hit ? `Saved. Heads up: you gave ${name} “${hit.gift.title}” in ${hit.date.slice(0, 4)}.` : `Saved to ${name}’s ideas`, { action: 'Undo', onAction: () => store.removeGift(g.id) });
    },
  },
  h('div', { class: 'panel-head' }, h('h2', null, 'Heard a good idea?')),
  h('p', { class: 'muted small' }, 'Jot it down now, decide on the occasion later.'),
  h('div', { class: 'quick-row' }, input, who, button('Save', { kind: 'primary', type: 'submit' })));
}

function recentIdeas() {
  const ideas = store.state.gifts.filter(g => g.status === 'idea').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  if (!ideas.length) return null;
  return h('section', { class: 'tile panel' },
    h('div', { class: 'panel-head' }, h('h2', null, 'Latest ideas'), h('a', { href: '#/gifts', class: 'more' }, 'All gifts', icon('chevron'))),
    h('ul', { class: 'list gift-list compact' }, ideas.map(g => giftRow(g, { showPerson: true, showOccasion: false }))));
}

function backupNudge() {
  let last = null;
  try { last = localStorage.getItem('gift-planner:last-backup'); } catch { /* ignore */ }
  const gifts = store.state.gifts.length;
  const since = last ? daysUntil(last, now()) * -1 : Infinity;
  if (gifts < 5 || since < 45) return null;
  return h('div', { class: 'nudge' }, icon('download'),
    h('span', { class: 'grow' }, last ? `Your last backup was ${relativeDays(-since)}.` : 'Your list lives only in this browser.', ' A backup file keeps it safe.'),
    button('Download backup', { kind: 'small', onclick: () => {
      downloadFile(`gift-planner-${todayISO(now())}.json`, store.exportJSON());
      try { localStorage.setItem('gift-planner:last-backup', todayISO(now())); } catch { /* ignore */ }
      toast('Backup downloaded'); rerender();
    } }));
}

// =====================================================================
// People
// =====================================================================

let peopleQuery = '';

export function people() {
  const s = store.state;
  const list = [...s.people].sort((a, b) => a.name.localeCompare(b.name));
  const grid = h('div', { class: 'grid tiles' }, list.map(personTile));
  const noMatch = h('p', { class: 'muted center', hidden: true }, 'No one matches that search.');
  const filter = () => {
    const q = normalize(peopleQuery);
    let shown = 0;
    for (const el of grid.children) { el.hidden = !!q && !el.dataset.search.includes(q); if (!el.hidden) shown++; }
    noMatch.hidden = shown > 0;
  };
  const search = h('input', { type: 'search', placeholder: 'Search people or interests', 'aria-label': 'Search people', value: peopleQuery, 'data-key': 'people-q',
    oninput: e => { peopleQuery = e.target.value; filter(); } });
  const page = h('div', { class: 'stack' },
    pageHead('People', s.people.length ? plural(s.people.length, 'person', 'people') : 'Everyone you buy for',
      s.people.length > 3 ? search : null,
      atlasNew() ? button('Import from Friend Atlas', { ico: 'users', onclick: () => atlasImportDialog() }) : null,
      button('Add person', { kind: 'primary', ico: 'plus', onclick: () => personDialog().then(p => p && go(`/person/${p.id}`)) })),
    s.people.length ? [grid, noMatch]
      : empty('users', 'No one here yet', 'Add the people you buy gifts for. Their interests power the gift suggestions.',
        button('Add a person', { kind: 'primary', ico: 'plus', onclick: () => personDialog() })));
  filter();
  return page;
}

/** How many Friend Atlas friends in this browser aren't on the list yet. */
const atlasNew = () => matchAtlas(store.state.people, readAtlas()).filter(m => !m.linked).length;

function personTile(p) {
  const s = store.state;
  const n = now();
  const c = statusCounts(s.gifts.filter(g => g.personId === p.id));
  const occ = nextOccasionFor(s, p.id, n);
  const row = occ ? occasionSummary(s, occ).rows.find(r => r.person.id === p.id) : null;
  return h('article', { class: 'tile ptile', vars: { '--c': p.color }, 'data-search': normalize(`${p.name} ${p.relationship} ${p.interests.join(' ')}`) },
    h('span', { class: 'ribbon', 'aria-hidden': 'true' }, h('i'), icon('bow')),
    h('a', { class: 'pt-main', href: `#/person/${p.id}` },
      avatar(p, 'lg'),
      h('span', { class: 'pt-name' }, h('h3', null, p.name), p.relationship ? h('span', { class: 'muted small' }, p.relationship) : null)),
    p.birthday ? h('p', { class: 'pt-line' }, icon('cake'), `${formatMonthDay(p.birthday)}`, h('small', null, ` · ${relativeDays(daysUntil(nextBirthday(p.birthday, n), n))}`)) : null,
    p.interests.length
      ? h('div', { class: 'chips' }, p.interests.slice(0, 4).map(i => h('span', { class: 'chip' }, i)), p.interests.length > 4 ? h('span', { class: 'chip more' }, `+${p.interests.length - 4}`) : null)
      : h('p', { class: 'muted small' }, 'No interests yet. Add some for better suggestions.'),
    row ? h('div', { class: 'pt-occ' }, meter(h('span', null, occ.name, h('small', null, ` · ${relativeDays(daysUntil(occ.date, n))}`)),
      row.budget != null ? `${money(row.spent)} / ${money(row.budget)}` : money(row.spent),
      bar(row.spent, row.budget ?? 0, { tone: row.budget == null ? 'muted' : undefined }))) : null,
    h('div', { class: 'pt-foot' },
      h('span', { class: 'pt-counts' }, `${plural(c.idea, 'idea')} · ${c.bought} bought · ${c.wrapped} wrapped`),
      button('Find gifts', { kind: 'small', ico: 'search', onclick: () => go(`/find?person=${p.id}`) })));
}

export function personPage(id) {
  const p = store.person(id);
  if (!p) return notFound('That person isn’t on your list.', '/people', 'People');
  const s = store.state;
  const n = now();
  const gifts = s.gifts.filter(g => g.personId === id);
  const occs = s.occasions.filter(o => o.recipients.some(r => r.personId === id));
  const up = occs.filter(o => daysUntil(o.date, n) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const past = occs.filter(o => daysUntil(o.date, n) < 0).sort((a, b) => b.date.localeCompare(a.date));
  const facts = [
    p.relationship,
    p.birthday ? `Birthday ${formatMonthDay(p.birthday)} (${relativeDays(daysUntil(nextBirthday(p.birthday, n), n)).toLowerCase()})` : null,
    ageText(p, n),
    p.budget != null ? `Usual budget ${money(p.budget)}` : null,
  ].filter(Boolean);
  const interests = chipInput(p.interests, { key: `interests-${id}`, placeholder: 'Add an interest and press Enter', onChange: list => store.savePerson({ ...p, interests: list }) });

  return h('div', { class: 'stack' },
    backLink('People', '/people'),
    h('section', { class: 'tile person-head', vars: { '--c': p.color } },
      h('span', { class: 'ribbon', 'aria-hidden': 'true' }, h('i'), icon('bow')),
      avatar(p, 'xl'),
      h('div', { class: 'grow' },
        h('h1', null, p.name),
        facts.length ? h('p', { class: 'muted' }, facts.join(' · ')) : null,
        p.notes ? h('p', { class: 'notes' }, icon('note'), h('span', null, p.notes)) : null,
        (f => (f && formatAddress(f) ? addressBlock(f, { label: 'Address, from Friend Atlas' }) : null))(atlasFriend(p))),
      h('div', { class: 'row-actions' },
        button('Edit', { ico: 'edit', onclick: () => personDialog(p) }),
        button('Add idea', { ico: 'plus', onclick: () => giftDialog(null, { personId: id, occasionId: planningContext(id).occasion?.id ?? null }) }),
        button('Find gifts', { kind: 'primary', ico: 'search', onclick: () => go(`/find?person=${id}`) }))),
    h('div', { class: 'cols wide-left' },
      h('section', { class: 'tile panel' },
        h('div', { class: 'panel-head' }, h('h2', null, 'Ideas and gifts'),
          button('Add', { kind: 'small', ico: 'plus', onclick: () => giftDialog(null, { personId: id, occasionId: planningContext(id).occasion?.id ?? null }) })),
        gifts.length ? STATUSES.map(st => {
          const list = gifts.filter(g => g.status === st).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          return list.length ? h('div', { class: 'status-group' }, h('h3', null, STATUS_LABEL[st], h('span', { class: 'count' }, list.length)),
            h('ul', { class: 'list gift-list' }, list.map(g => giftRow(g)))) : null;
        }) : h('p', { class: 'muted' }, 'Nothing saved yet. Add ideas whenever they come to you, or use Find gifts.')),
      h('div', { class: 'stack' },
        historyPanel(p),
        h('section', { class: 'tile panel' },
          h('div', { class: 'panel-head' }, h('h2', null, 'Interests')),
          interests.el,
          h('p', { class: 'muted small' }, 'Find gifts turns these into ideas.')),
        h('section', { class: 'tile panel' },
          h('div', { class: 'panel-head' }, h('h2', null, 'Occasions')),
          occs.length ? h('ul', { class: 'list' }, [...up, ...past].map(o => {
            const row = occasionSummary(s, o).rows.find(r => r.person.id === id);
            return h('li', null, h('a', { class: `row link-row ${daysUntil(o.date, n) < 0 ? 'past' : ''}`, href: `#/occasion/${o.id}` },
              occIcon(o.type, 'sm'),
              h('span', { class: 'grow' }, h('strong', null, o.name), h('small', null, when(o.date)),
                bar(row.spent, row.budget ?? 0, { tone: row.budget == null ? 'muted' : undefined })),
              h('span', { class: 'amount' }, row.budget != null ? `${money(row.spent)} / ${money(row.budget)}` : money(row.spent))));
          })) : h('p', { class: 'muted small' }, 'Not on any occasion yet.'),
          button('Add an occasion', { kind: 'small', ico: 'plus', onclick: () => occasionDialog(null, { personIds: [id] }) })))));
}

/** "Age 8, turning 9 on their birthday" for children with a birth year. */
function ageText(p, n) {
  if (!p.birthYear) return null;
  const age = shoppingAge(p, todayISO(n));
  if (age == null) return null;
  if (age >= 18) return null;
  if (p.birthday) return `Age ${age}, turning ${shoppingAge(p, nextBirthday(p.birthday, n))} ${relativeDays(daysUntil(nextBirthday(p.birthday, n), n)).toLowerCase()}`;
  return `Turns ${shoppingAge(p, `${n.getFullYear()}-12-31`)} this year`;
}

/** What you've given this person, by year. */
function historyPanel(p) {
  const years = giftHistory(store.state, p.id, now());
  const addPast = () => giftDialog(null, { personId: p.id, status: 'given' });
  return h('section', { class: 'tile panel' },
    h('div', { class: 'panel-head' }, h('h2', null, 'Gift history'), button('Add past gift', { kind: 'small', ico: 'plus', onclick: addPast })),
    years.length ? h('div', { class: 'history' }, years.map(({ year, gifts }) => h('div', { class: 'hist-year' },
      h('h3', null, year, h('span', { class: 'count' }, gifts.length)),
      h('ul', { class: 'list' }, gifts.map(({ gift: g, occasion }) => h('li', null,
        h('button', { type: 'button', class: 'gift-title hist-row', onclick: () => giftDialog(g), title: 'Edit' },
          h('span', null, g.title), h('small', null, [occasion?.name, g.price != null ? amountText(g) : null].filter(Boolean).join(' · ')))))))))
      : h('p', { class: 'muted small' }, 'Gifts you mark as given show up here, by year. Add what you gave in past years so you get a warning before giving something too similar.'));
}

// =====================================================================
// Occasions
// =====================================================================

export function occasions() {
  const s = store.state;
  const n = now();
  const up = s.occasions.filter(o => daysUntil(o.date, n) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const past = s.occasions.filter(o => daysUntil(o.date, n) < 0).sort((a, b) => b.date.localeCompare(a.date));
  const bdays = upcoming(s, { now: n }).filter(i => i.kind === 'birthday').slice(0, 6);
  return h('div', { class: 'stack' },
    pageHead('Occasions', 'Holidays, birthdays and everything in between',
      button('Add to calendar', { ico: 'calendar', title: 'Download your occasions, birthdays and order-by dates for Google or Apple Calendar', onclick: downloadCalendar }),
      button('Add occasion', { kind: 'primary', ico: 'plus', onclick: () => occasionDialog().then(o => o && go(`/occasion/${o.id}`)) })),
    up.length ? h('div', { class: 'grid tiles' }, up.map(o => occasionTile(o)))
      : empty('calendar', 'Nothing coming up', 'Add Christmas, a birthday or any day you give gifts, then pick who it’s for and set a budget.',
        button('Add an occasion', { kind: 'primary', ico: 'plus', onclick: () => occasionDialog() })),
    bdays.length ? h('section', { class: 'tile panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'Birthdays to plan')),
      h('ul', { class: 'list' }, bdays.map(upcomingRow))) : null,
    past.length ? h('details', { class: 'past' },
      h('summary', null, `Past occasions (${past.length})`),
      h('div', { class: 'grid tiles' }, past.map(o => occasionTile(o, { past: true })))) : null);
}

function occasionTile(o, { past = false } = {}) {
  const sum = occasionSummary(store.state, o);
  const days = daysUntil(o.date, now());
  return h('article', { class: `tile otile${past ? ' is-past' : ''}` },
    h('a', { class: 'ot-main', href: `#/occasion/${o.id}` },
      occIcon(o.type),
      h('span', { class: 'grow' }, h('h3', null, o.name), h('span', { class: 'muted small' }, formatDate(o.date, { now: now() }))),
      h('span', { class: `when${days >= 0 && days <= 14 ? ' soon' : ''}` }, relativeDays(days))),
    sum.total ? h('div', { class: 'avatars' }, sum.rows.slice(0, 7).map(r => { const st = rowState(r); return h('span', { class: `av ${st.cls}`, title: `${r.person.name}: ${st.label.toLowerCase()}` }, avatar(r.person, 'sm')); }),
      sum.total > 7 ? h('span', { class: 'muted small' }, `+${sum.total - 7}`) : null)
      : h('p', { class: 'muted small' }, 'No one added yet.'),
    sum.total ? h('div', { class: 'ot-meters' },
      meter('Have a gift', `${sum.covered} of ${sum.total}`, bar(sum.covered, sum.total, { tone: 'ok' })),
      meter('Spent', sum.budget ? `${money(sum.spent)} of ${money(sum.budget)}` : money(sum.spent), bar(sum.spent, sum.budget, { tone: sum.budget ? undefined : 'muted' }))) : null,
    past ? h('div', { class: 'ot-foot' }, button('Repeat next year', { kind: 'small', ico: 'plus', onclick: () => {
      const c = store.repeatOccasion(o.id);
      if (c) { toast(`Added ${c.name}`); go(`/occasion/${c.id}`); }
    } })) : null);
}

export function occasionPage(id) {
  const o = store.occasion(id);
  if (!o) return notFound('That occasion isn’t on your list.', '/occasions', 'Occasions');
  const s = store.state;
  const sum = occasionSummary(s, o);
  const days = daysUntil(o.date, now());
  const left = sum.budget - sum.spent;
  return h('div', { class: 'stack' },
    backLink('Occasions', '/occasions'),
    h('section', { class: 'tile occ-head' },
      occIcon(o.type, 'xl'),
      h('div', { class: 'grow' },
        h('p', { class: 'eyebrow' }, occasionType(o.type).label),
        h('h1', null, o.name),
        h('p', { class: 'muted' }, formatDate(o.date, { now: now(), year: true }), ' · ', h('span', { class: `when${days >= 0 && days <= 14 ? ' soon' : ''}` }, relativeDays(days))),
        o.notes ? h('p', { class: 'notes' }, icon('note'), h('span', null, o.notes)) : null),
      h('div', { class: 'row-actions' },
        button('Edit', { ico: 'edit', onclick: () => occasionDialog(o) }),
        days < 0 ? button('Repeat next year', { ico: 'plus', onclick: () => { const c = store.repeatOccasion(o.id); if (c) { toast(`Added ${c.name}`); go(`/occasion/${c.id}`); } } }) : null)),
    sum.total ? h('div', { class: 'stats' },
      h('div', { class: 'tile stat' }, h('span', { class: 'stat-ico' }, icon('wallet')), h('span', { class: 'stat-num' }, sum.budget ? money(sum.budget) : '—'), h('span', { class: 'stat-label' }, 'Budget')),
      h('div', { class: 'tile stat' }, h('span', { class: 'stat-ico' }, icon('bag')), h('span', { class: 'stat-num' }, money(sum.spent)), h('span', { class: 'stat-label' }, 'Spent')),
      h('div', { class: 'tile stat' }, h('span', { class: 'stat-ico' }, icon('bookmark')), h('span', { class: 'stat-num' }, money(sum.planned)), h('span', { class: 'stat-label' }, 'Ideas, not bought')),
      h('div', { class: `tile stat${sum.budget && left < 0 ? ' over' : ''}` }, h('span', { class: 'stat-ico' }, icon('gift')), h('span', { class: 'stat-num' }, sum.budget ? money(Math.abs(left)) : '—'), h('span', { class: 'stat-label' }, sum.budget && left < 0 ? 'Over budget' : 'Left to spend'))) : null,
    h('div', { class: 'page-head sub' }, h('h2', null, 'Who it’s for'),
      button(sum.total ? 'Add or remove people' : 'Add people', { kind: sum.total ? '' : 'primary', ico: 'users', onclick: () => occasionDialog(o) })),
    sum.total ? h('div', { class: 'grid recips' }, sum.rows.map(r => recipientCard(o, r)))
      : empty('users', 'No one yet', 'Pick the people you’re giving to and set a budget for each.'));
}

function recipientCard(o, r) {
  const p = r.person;
  const raw = o.recipients.find(x => x.personId === p.id);
  const budgetIn = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: raw?.budget ?? '', placeholder: p.budget != null ? String(p.budget) : '—', 'aria-label': `Budget for ${p.name}`,
    onchange: e => store.saveOccasion({ ...o, recipients: o.recipients.map(x => (x.personId === p.id ? { ...x, budget: e.target.value } : x)) }) });
  const left = r.budget != null ? r.budget - r.spent : null;
  return h('article', { class: 'tile rcard', vars: { '--c': p.color } },
    h('div', { class: 'rc-head' },
      avatar(p),
      h('a', { class: 'grow', href: `#/person/${p.id}` }, h('h3', null, p.name), p.relationship ? h('small', { class: 'muted' }, p.relationship) : null),
      (st => h('span', { class: `state ${st.cls}` }, r.wrapped ? icon('bow') : null, st.label))(rowState(r))),
    h('div', { class: 'rc-budget' },
      h('label', { class: 'inline-field' }, h('span', null, 'Budget'), h('span', { class: 'money-in' }, budgetIn)),
      h('span', { class: `small ${left != null && left < 0 ? 'over-text' : 'muted'}` },
        left == null ? `Spent ${money(r.spent)}` : left < 0 ? `${money(-left)} over` : `Spent ${money(r.spent)} · ${money(left)} left`)),
    bar(r.spent, r.budget ?? 0, { tone: r.budget == null ? 'muted' : undefined }),
    r.gifts.length ? h('ul', { class: 'list gift-list compact' }, r.gifts.map(g => giftRow(g, { showOccasion: false })))
      : h('p', { class: 'muted small' }, 'No gift yet.'),
    h('div', { class: 'row-actions' },
      button('Add gift', { kind: 'small', ico: 'plus', onclick: () => giftDialog(null, { personId: p.id, occasionId: o.id }) }),
      button('Find gifts', { kind: 'small', ico: 'search', onclick: () => go(`/find?person=${p.id}&occasion=${o.id}`) })));
}

// =====================================================================
// Gifts board
// =====================================================================

const board = { person: '', occasion: '', q: '' };

export function giftsBoard() {
  const s = store.state;
  if (!s.people.length) {
    return h('div', { class: 'stack' }, pageHead('Gifts', null),
      empty('gift', 'No gifts yet', 'Add a person first, then save ideas for them here.', button('Add a person', { kind: 'primary', ico: 'plus', onclick: () => personDialog() })));
  }
  if (board.person && !store.person(board.person)) board.person = '';
  if (board.occasion && board.occasion !== 'none' && !store.occasion(board.occasion)) board.occasion = '';
  const list = s.gifts.filter(g => (!board.person || g.personId === board.person)
    && (!board.occasion || (board.occasion === 'none' ? !g.occasionId : g.occasionId === board.occasion)));

  const personSel = h('select', { 'aria-label': 'Person', onchange: e => { board.person = e.target.value; rerender(); } },
    h('option', { value: '' }, 'Everyone'), s.people.map(p => h('option', { value: p.id, selected: p.id === board.person }, p.name)));
  const occSel = h('select', { 'aria-label': 'Occasion', onchange: e => { board.occasion = e.target.value; rerender(); } },
    h('option', { value: '' }, 'All occasions'), h('option', { value: 'none', selected: board.occasion === 'none' }, 'No occasion yet'),
    [...s.occasions].sort((a, b) => b.date.localeCompare(a.date)).map(o => h('option', { value: o.id, selected: o.id === board.occasion }, o.name)));

  const cols = STATUSES.map(st => {
    const items = list.filter(g => g.status === st).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const col = h('section', { class: `col st-${st}`, 'data-status': st, 'aria-label': STATUS_LABEL[st] },
      h('header', null, h('h2', null, STATUS_LABEL[st]), h('span', { class: 'count' }, items.length)),
      h('div', { class: 'col-body' }, items.length ? items.map(giftCard) : h('p', { class: 'col-empty' }, st === 'idea' ? 'Ideas you save show up here.' : `Nothing ${STATUS_LABEL[st].toLowerCase()} yet.`)));
    col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
    col.addEventListener('drop', e => {
      e.preventDefault();
      col.classList.remove('drop');
      const g = store.gift(e.dataTransfer.getData('text/plain'));
      if (g && g.status !== st) advanceGift(g, st);
    });
    return col;
  });
  const search = h('input', { type: 'search', placeholder: 'Search gifts', 'aria-label': 'Search gifts', value: board.q, 'data-key': 'board-q', oninput: e => { board.q = e.target.value; filterCards(); } });
  const page = h('div', { class: 'stack' },
    pageHead('Gifts', 'Every idea and gift, from saved to given. Drag a card, or use its button, to move it along.',
      button('Add idea', { kind: 'primary', ico: 'plus', onclick: () => giftDialog(null, { personId: board.person || s.people[0].id }) })),
    h('div', { class: 'filters' }, personSel, occSel, search),
    h('div', { class: 'board' }, cols));
  function filterCards() {
    const q = normalize(board.q);
    page.querySelectorAll('.gcard').forEach(c => { c.hidden = !!q && !c.dataset.search.includes(q); });
  }
  filterCards();
  return page;
}

function giftCard(g) {
  const p = store.person(g.personId);
  const o = g.occasionId ? store.occasion(g.occasionId) : null;
  const url = safeUrl(g.url);
  const next = nextStatus(g.status);
  const card = h('article', { class: 'gcard', draggable: 'true', vars: { '--c': p?.color || '#888' }, 'data-search': normalize(`${g.title} ${p?.name} ${o?.name || ''} ${g.notes}`) },
    h('button', { type: 'button', class: 'gc-title', onclick: () => giftDialog(g) }, g.title),
    h('div', { class: 'gc-meta' },
      p ? h('span', { class: 'gc-person' }, avatar(p, 'xs'), p.name) : null,
      o ? h('span', { class: 'gc-occ' }, o.name) : null),
    giftTiming(g),
    postChip(g),
    h('div', { class: 'gc-foot' },
      h('span', { class: 'amount' }, amountText(g)),
      url ? h('a', { class: 'icon-btn sm', href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Open the link for ${g.title}`, title: hostLabel(url) }, icon('external')) : null,
      next ? button(advanceLabel(g.status), { kind: 'small ghost', ico: 'check', onclick: () => advanceGift(g) }) : null));
  card.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', g.id); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  return card;
}

// =====================================================================
// Find gifts
// =====================================================================

/** View state for Find gifts; kept while you move around the app. */
const find = { personId: null, occasionId: '', budget: null, q: '', hint: '', live: null, abort: null, expanded: new Set(), routeKey: null };

function selectFindPerson(id, occasionId) {
  const ctx = planningContext(id);
  const occ = occasionId && store.occasion(occasionId);
  find.personId = id;
  find.occasionId = occ ? occ.id : ctx.occasion?.id || '';
  find.budget = occ ? budgetFor(store.state, occ, id) : ctx.budget;
  find.expanded.clear();
  find.hint = '';
}

export function findGifts(params = {}) {
  const s = store.state;
  if (!s.people.length) {
    return h('div', { class: 'stack' }, pageHead('Find gifts', null),
      empty('search', 'Who are you shopping for?', 'Add a person and a few of their interests, and ideas will appear here.',
        button('Add a person', { kind: 'primary', ico: 'plus', onclick: () => personDialog() })));
  }
  // A link like #/find?person=…&occasion=… picks who and what for, once per link.
  const routeKey = `${params.person || ''}|${params.occasion || ''}`;
  if (routeKey !== find.routeKey) {
    find.routeKey = routeKey;
    if (params.person && store.person(params.person)) selectFindPerson(params.person, params.occasion);
  }
  if (!store.person(find.personId)) selectFindPerson([...s.people].sort((a, b) => a.name.localeCompare(b.name))[0].id);
  const p = store.person(find.personId);
  if (find.occasionId && !store.occasion(find.occasionId)) find.occasionId = '';
  const budget = find.budget;
  const region = regionKey();

  const picker = h('div', { class: 'who-picker', role: 'group', 'aria-label': 'Shopping for' },
    [...s.people].sort((a, b) => a.name.localeCompare(b.name)).map(x => h('button', {
      type: 'button', class: x.id === p.id ? 'on' : '', 'aria-pressed': String(x.id === p.id), vars: { '--c': x.color },
      onclick: () => { if (x.id !== p.id) go(`/find?person=${x.id}`); },
    }, avatar(x, 'sm'), x.name)));

  const interests = chipInput(p.interests, { key: `find-int-${p.id}`, placeholder: 'Add an interest and press Enter', onChange: list => store.savePerson({ ...p, interests: list }) });
  const budgetIn = h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: budget ?? '', placeholder: 'Any', 'aria-label': 'Budget',
    onchange: e => { const v = parseFloat(e.target.value); find.budget = v > 0 ? v : null; rerender(); } });
  const myOccasions = s.occasions.filter(o => o.recipients.some(r => r.personId === p.id) && daysUntil(o.date, now()) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const occSel = h('select', { 'aria-label': 'Save ideas to', onchange: e => {
    find.occasionId = e.target.value;
    const occ = store.occasion(find.occasionId);
    find.budget = occ ? budgetFor(s, occ, p.id) : p.budget;
    rerender();
  } }, h('option', { value: '' }, 'No occasion yet'), myOccasions.map(o => h('option', { value: o.id, selected: o.id === find.occasionId }, o.name)));

  // Free search
  const q = h('input', { type: 'search', value: find.q, maxlength: 120, placeholder: `Anything else for ${p.name}? e.g. “green wool scarf”`, 'aria-label': 'Search for anything', 'data-key': 'find-q' });
  const amz = linkButton('Amazon', '#', { kind: 'small', external: true });
  const ggl = linkButton('Google Shopping', '#', { kind: 'small', external: true });
  const syncFree = () => {
    find.q = q.value;
    const text = q.value.trim();
    for (const [a, fn] of [[amz, amazonSearchUrl], [ggl, googleShoppingUrl]]) {
      if (text) { a.href = fn(text, { region, max: budget || undefined }); a.removeAttribute('aria-disabled'); a.tabIndex = 0; }
      else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.tabIndex = -1; }
    }
  };
  q.addEventListener('input', syncFree);
  syncFree();
  const freeForm = h('form', { class: 'free-search', onsubmit: e => { e.preventDefault(); if (q.value.trim()) window.open(amz.href, '_blank', 'noopener'); } },
    icon('search', 'dim'), q, amz, ggl);

  const savedTitles = new Set(s.gifts.filter(g => g.personId === p.id).map(g => normalize(g.title)));
  const occ = find.occasionId ? store.occasion(find.occasionId) : null;
  const age = shoppingAge(p, occ ? occ.date : todayISO(now()));
  const groups = suggestionsFor(p.interests, { budget, region, dismissed: p.dismissed, age });
  const ageLine = age != null && age < 18 ? h('p', { class: 'age-line small' }, icon('cake'),
    occ ? `${age === 0 ? 'Under 1' : `Age ${age}`} at ${occ.name}. Ideas and searches are picked for that age.` : `${age === 0 ? 'Under 1' : `Age ${age}`} now. Ideas and searches are picked for that age.`) : null;
  const hiddenLine = p.dismissed.length ? h('p', { class: 'muted small center' }, `${plural(p.dismissed.length, 'idea')} hidden as “not for them”. `,
    h('button', { type: 'button', class: 'linkish', onclick: () => hiddenDialog(p) }, 'Review hidden ideas')) : null;

  return h('div', { class: 'stack' },
    pageHead('Find gifts', 'Ideas from each person’s interests. Amazon and Google searches open with your budget as the price limit.'),
    picker,
    h('section', { class: 'tile find-head', vars: { '--c': p.color } },
      h('div', { class: 'find-who' }, avatar(p, 'lg'), h('div', null, h('h2', null, p.name), h('p', { class: 'muted small' }, [p.relationship, p.notes].filter(Boolean).join(' · ') || 'Add notes like sizes or favourite colours on their page.'), ageLine)),
      h('div', { class: 'find-grid' },
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Interests'), interests.el),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Budget'), h('span', { class: 'money-in big' }, budgetIn)),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Save ideas to'), occSel)),
      freeForm),
    livePanel(p, budget),
    groups.map(gr => suggestionGroup(p, gr, savedTitles, region)),
    hiddenLine);
}

/** The ideas hidden for a person, each with a button to bring it back. */
function hiddenDialog(p) {
  return openDialog(close => {
    const list = h('ul', { class: 'list' });
    const draw = () => {
      const person = store.person(p.id);
      if (!person?.dismissed.length) { close(); return; }
      list.replaceChildren(...person.dismissed.map(t => h('li', null, h('div', { class: 'row' }, h('span', { class: 'grow' }, t.charAt(0).toUpperCase() + t.slice(1)),
        button('Show again', { kind: 'small', onclick: () => { store.restoreIdea(p.id, t); draw(); } })))));
    };
    draw();
    return h('div', { class: 'dlg-body' },
      dialogHead(`Hidden for ${p.name}`, close, 'x'),
      h('p', { class: 'dlg-text small muted' }, 'These suggestions won’t show for this person. Live search is also told to skip them.'),
      list,
      h('div', { class: 'dlg-actions' },
        button('Show all again', { kind: 'ghost', onclick: () => { store.restoreAllIdeas(p.id); close(); toast('Hidden ideas are back'); } }),
        h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: `Hidden ideas for ${p.name}` });
}

/** "Not for them" on a suggestion, with Undo. */
function dismissButton(p, title) {
  return button('Not for them', { kind: 'small ghost not-for', ico: 'x', title: `Hide this idea for ${p.name}`, onclick: () => {
    store.dismissIdea(p.id, title);
    toast(`Hidden for ${p.name}`, { action: 'Undo', onAction: () => store.restoreIdea(p.id, title) });
  } });
}

/** "You gave something like this in 2025" on an idea card. */
function similarBadge(p, title) {
  const hit = similarPastGifts(store.state, p.id, title, { now: now() })[0];
  return hit ? h('p', { class: 'similar-badge', title: `You gave ${p.name} “${hit.gift.title}” in ${hit.date.slice(0, 4)}` }, icon('note'), `Like ${hit.gift.title} (${hit.date.slice(0, 4)})`) : null;
}

function fitBadge(fit) {
  const text = { fits: 'In budget', partly: 'Some in budget', over: 'Usually over budget' }[fit];
  return text ? h('span', { class: `fit fit-${fit}` }, text) : null;
}

function suggestionGroup(p, gr, savedTitles, region) {
  const key = `${p.id}:${gr.interest}`;
  const open = find.expanded.has(key);
  const shown = open ? gr.ideas : gr.ideas.slice(0, 6);
  const sub = gr.age ? `${gr.category}: picks that suit their age` : gr.generic ? 'Searches built from this interest'
    : normalize(gr.category) !== normalize(gr.interest) ? `From our ${gr.category.toLowerCase()} ideas` : null;
  return h('section', { class: 'sgroup' },
    h('div', { class: 'sgroup-head' }, h('h2', null, gr.interest), sub ? h('span', { class: 'muted small' }, sub) : null),
    h('div', { class: 'grid ideas' }, shown.map(i => ideaCard(p, i, savedTitles.has(normalize(i.title)), region))),
    gr.ideas.length > 6 ? button(open ? 'Fewer ideas' : `Show ${gr.ideas.length - 6} more ${gr.ideas.length - 6 === 1 ? 'idea' : 'ideas'}`, { kind: 'small ghost', onclick: () => { if (open) find.expanded.delete(key); else find.expanded.add(key); rerender(); } }) : null);
}

function ideaCard(p, i, saved, region) {
  const range = { region, min: i.range[0], max: i.range[1] };
  return h('article', { class: `tile idea fit-${i.fit}` },
    h('h3', null, i.title),
    h('p', { class: 'idea-price' }, h('span', null, `Usually ${money(i.min)}–${money(i.max)}`), fitBadge(i.fit)),
    similarBadge(p, i.title),
    h('div', { class: 'idea-actions' },
      linkButton('Amazon', amazonSearchUrl(i.query, range), { kind: 'small', external: true, title: `Search Amazon for “${i.query}”` }),
      linkButton('Google', googleShoppingUrl(i.query, range), { kind: 'small', external: true, title: `Search Google Shopping for “${i.query}”` }),
      saved ? button('Saved', { kind: 'small saved', ico: 'check', disabled: true })
        : button('Save', { kind: 'small soft', ico: 'bookmark', title: `Save to ${p.name}’s ideas`, onclick: () => {
          const g = store.saveGift({ personId: p.id, occasionId: find.occasionId || null, title: i.title, url: amazonSearchUrl(i.query, range), estimate: [i.min, i.max], source: 'suggestion', status: 'idea' });
          toast(`Saved to ${p.name}’s ideas`, { action: 'Undo', onAction: () => store.removeGift(g.id) });
        } }),
      saved ? null : dismissButton(p, i.title)));
}

function livePanel(p, budget) {
  const head = h('div', { class: 'live-head' },
    h('span', { class: 'live-ico' }, icon('sparkle')),
    h('div', { class: 'grow' }, h('h2', null, 'Live search'),
      h('p', { class: 'muted small' }, 'Claude searches the web (Amazon first) for real products that match these interests and fit the budget.')));
  if (!getKey()) {
    return h('section', { class: 'tile live off' }, head,
      h('div', { class: 'live-row' },
        h('p', { class: 'small grow' }, 'Optional: add your own Anthropic API key in Settings to turn this on. Each search is billed to your Anthropic account, usually about 10–30¢.'),
        button('Set up', { kind: 'small', ico: 'key', onclick: () => settingsDialog().then(rerender) })));
  }
  const st = find.live && find.live.personId === p.id ? find.live : null;
  const loading = st?.status === 'loading';
  const hint = h('input', { type: 'text', maxlength: 200, value: find.hint, 'data-key': 'live-hint', 'aria-label': 'Note for the search',
    placeholder: 'Optional note, e.g. “already has a Kindle”, “loves green”', oninput: e => { find.hint = e.target.value; } });
  const savedUrls = new Set(store.state.gifts.filter(g => g.personId === p.id).map(g => g.url));
  return h('section', { class: `tile live${loading ? ' busy' : ''}` }, head,
    h('form', { class: 'live-row', onsubmit: e => { e.preventDefault(); if (!loading) runLive(p, budget); } },
      hint,
      loading ? button('Cancel', { onclick: () => { find.abort?.abort(); } })
        : button(st?.products ? 'Search again' : 'Search the web', { kind: 'primary', ico: 'search', type: 'submit', disabled: !p.interests.length })),
    !p.interests.length ? h('p', { class: 'muted small' }, 'Add an interest above first.') : null,
    loading ? h('p', { class: 'live-status', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), st.progress || 'Searching…', h('span', { class: 'muted' }, ' This can take a minute or two.')) : null,
    st?.status === 'error' ? h('p', { class: 'live-error', role: 'alert' }, st.message) : null,
    st?.products ? [
      h('div', { class: 'grid ideas' }, st.products.map(pr => productCard(p, pr, savedUrls.has(pr.url)))),
      h('p', { class: 'muted small' }, `${plural(st.usage.searches, 'web search', 'web searches')} · about $${Math.max(0.01, estimateCost(st.usage)).toFixed(2)} on your Anthropic account. Prices and stock change, so check the store before you buy.`),
    ] : null,
    h('p', { class: 'privacy small muted' }, 'Sends interests, relationship, budget, a child’s age, ideas you hid and your note to Anthropic. Not their name or notes.'));
}

async function runLive(p, budget) {
  find.abort?.abort();
  const ctrl = new AbortController();
  find.abort = ctrl;
  find.live = { personId: p.id, status: 'loading', progress: 'Starting…' };
  rerender();
  try {
    const res = await liveSearch({
      apiKey: getKey(), interests: p.interests, relationship: p.relationship, budget, regionKey: regionKey(),
      exclude: store.state.gifts.filter(g => g.personId === p.id).map(g => g.title), avoid: store.person(p.id)?.dismissed || [],
      age: shoppingAge(p, (find.occasionId && store.occasion(find.occasionId)?.date) || todayISO(now())), hint: find.hint.trim(), signal: ctrl.signal,
      onProgress: msg => { if (find.abort === ctrl) { find.live.progress = msg; rerender(); } },
    });
    if (find.abort !== ctrl) return;
    find.live = { personId: p.id, status: 'done', products: res.products, usage: res.usage };
  } catch (err) {
    if (find.abort !== ctrl) return;
    find.live = { personId: p.id, status: 'error', message: err instanceof LiveSearchError ? err.message : 'Live search failed. Try again.' };
  }
  find.abort = null;
  rerender();
}

function productCard(p, pr, saved) {
  if (p.dismissed.includes(normalize(pr.title))) return null;
  return h('article', { class: `tile idea product${pr.overBudget ? ' fit-over' : ''}` },
    h('p', { class: 'eyebrow' }, [pr.store || hostLabel(pr.url), pr.interest].filter(Boolean).join(' · ')),
    h('h3', null, pr.title),
    pr.why ? h('p', { class: 'small muted' }, pr.why) : null,
    h('p', { class: 'idea-price' }, h('span', null, pr.price != null ? money(pr.price, { cents: true }) : 'See price on site'), pr.overBudget ? h('span', { class: 'fit fit-over' }, 'Over budget') : null),
    similarBadge(p, pr.title),
    h('div', { class: 'idea-actions' },
      linkButton('View', pr.url, { kind: 'small', external: true, title: hostLabel(pr.url) }),
      saved ? button('Saved', { kind: 'small saved', ico: 'check', disabled: true })
        : button('Save', { kind: 'small soft', ico: 'bookmark', onclick: () => {
          const g = store.saveGift({ personId: p.id, occasionId: find.occasionId || null, title: pr.title, url: pr.url, price: pr.price, notes: pr.why, source: 'live', status: 'idea' });
          toast(`Saved to ${p.name}’s ideas`, { action: 'Undo', onAction: () => store.removeGift(g.id) });
        } }),
      saved ? null : dismissButton(p, pr.title)));
}
