// The page part of the tool widgets (Money this month, Who owes whom,
// Running low, Next trip, Party RSVPs, Quick add). widgets-ui.js puts each
// one in its card; the sums are in tool-widgets.js. Links open the tool in
// a new tab, like the tiles and Coming up.
import {
  moneyThisMonth, whoOwesWhom, runningLow, addLowToList, nextTrip, partyRsvps,
  QUICK_TARGETS, quickAddPantry, quickAddExpiry, quickAddShopping,
} from './tool-widgets.js';
import { placeOf } from '../../pantry/public/js/store.js';
import { rangeLabel } from '../../trip-planner/public/js/dates.js';
import { dateText as partyDate } from '../../party-planner/public/js/plan.js';
import { longDate } from '../../expiry-tracker/public/js/dates.js';
import { todayISO } from './upnext.js';

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
};
/** Replaces what's in a node, skipping the parts left out (null or false). */
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
const msg = (text, cls = '') => el('p', { class: `w-msg ${cls}` }, text);
const open = (href, text) => el('a', { class: 'tw-open', href, target: '_blank', rel: 'noopener' }, text);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ls = () => globalThis.localStorage;

/** Tells the rest of the page (Coming up, the other widgets) that this page changed a tool's data. */
const changed = () => document.dispatchEvent(new Event('dt-data-changed'));

// ---------- Money this month ----------
function budget(inst) {
  const url = 'budget-sleuth/public/';
  function refresh() {
    const d = moneyThisMonth(ls(), todayISO());
    if (!d || d.state === 'empty') {
      fill(inst.body, msg('Set monthly budgets in Budget Sleuth and this shows how much of them you’ve spent.'), open(url, 'Open Budget Sleuth'));
      return;
    }
    if (d.state === 'nobudget') {
      fill(inst.body, 
        el('p', { class: 'tw-big' }, d.fmt(d.spent, { round: d.spent >= 1000 }), el('small', {}, ' spent this month')),
        msg('Set a budget for a category or two in Budget Sleuth to see this against a limit.'),
        open(`${url}#/budgets`, 'Set budgets'));
      return;
    }
    const pct = n => (d.budgeted > 0 ? Math.min(100, n / d.budgeted * 100) : 0);
    const spentPct = pct(d.spent), comingPct = Math.min(100 - spentPct, pct(d.upcoming));
    const label = `${d.fmt(d.spent)} spent of ${d.fmt(d.budgeted)} budgeted${d.upcoming ? `, plus ${d.fmt(d.upcoming)} in bills still to come` : ''}`;
    fill(inst.body, 
      el('p', { class: `tw-big ${d.level}` }, d.fmt(d.left, { round: d.left >= 1000 }), el('small', {}, ` left of ${d.fmt(d.budgeted, { round: d.budgeted >= 1000 })}`)),
      el('div', { class: `tw-bar ${d.level}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(d.budgeted), 'aria-valuenow': String(Math.min(d.spent, d.budgeted)), 'aria-label': label },
        el('span', { class: 'tw-fill', style: `width:${spentPct}%` }),
        comingPct > 0 ? el('span', { class: 'tw-fill coming', style: `width:${comingPct}%` }) : null),
      el('p', { class: 'tw-sub' }, `${d.fmt(d.spent)} spent`,
        d.upcoming ? ` · ${d.fmt(d.upcoming)} set aside for bills` : '',
        d.perDay > 0 ? ` · ${d.fmt(d.perDay)} a day for ${plural(d.days, 'day')}` : ''),
      d.over ? el('p', { class: 'tw-sub tw-warn' }, `Over by ${d.fmt(d.over)} across categories`) : null,
      d.unbudgeted ? el('p', { class: 'tw-sub' }, `${d.fmt(d.unbudgeted)} more spent with no budget`) : null,
      open(url, 'Open Budget Sleuth'));
  }
  return { refresh };
}

// ---------- Who owes whom ----------
function owe(inst) {
  const SHOW = 5;
  const url = 'bill-splitter/public/';
  function refresh() {
    const d = whoOwesWhom(ls());
    if (!d || (!d.friends && !d.people.length)) {
      fill(inst.body, msg('Add a friend and split a bill in Bill Splitter to see who owes whom here.'), open(url, 'Open Bill Splitter'));
      return;
    }
    if (!d.people.length) {
      fill(inst.body, el('p', { class: 'tw-big ok' }, 'All square'), msg('Nobody owes anybody right now.'), open(url, 'Open Bill Splitter'));
      return;
    }
    const rows = d.people.slice(0, SHOW).map(p => el('li', {},
      el('a', { class: `tw-row ${p.cents > 0 ? 'in' : 'out'}`, href: p.url, target: '_blank', rel: 'noopener' }, p.text)));
    fill(inst.body, 
      el('ul', { class: 'tw-list' }, rows),
      d.people.length > SHOW ? el('p', { class: 'tw-sub' }, `and ${plural(d.people.length - SHOW, 'more person', 'more people')}`) : null,
      el('p', { class: 'tw-sub' }, [d.owedToMe ? `You’re owed ${d.fmt(d.owedToMe)}` : '', d.iOwe ? `you owe ${d.fmt(d.iOwe)}` : ''].filter(Boolean).join(' · ').replace(/^y/, 'Y')),
      open(url, 'Open Bill Splitter'));
  }
  return { refresh };
}

// ---------- Running low ----------
function low(inst) {
  const SHOW = 6;
  let showAll = false;
  const url = 'pantry/public/#/low';
  function refresh() {
    const d = runningLow(ls());
    if (!d || !d.total) {
      fill(inst.body, msg('Add what you keep at home in Pantry & Freezer and set “Running low at” on things you keep stocked. They show up here when they run low.'), open('pantry/public/', 'Open Pantry & Freezer'));
      return;
    }
    if (!d.items.length) {
      fill(inst.body, el('p', { class: 'tw-big ok' }, 'All stocked'), msg('Nothing is under its minimum.'), open(url, 'Open Pantry & Freezer'));
      return;
    }
    const shown = showAll ? d.items : d.items.slice(0, SHOW);
    const rows = shown.map(it => el('li', { class: 'tw-low' },
      el('span', { class: 'tw-emoji', 'aria-hidden': 'true' }, it.emoji),
      el('span', { class: 'tw-main' }, el('strong', {}, it.name), el('small', {}, `${it.left} · ${it.place}`)),
      it.onList
        ? el('span', { class: 'tw-done' }, 'On the list')
        : el('button', { class: 'tw-add', 'aria-label': `Add ${it.name} to the Shopping List`, onclick: () => { addLowToList(ls(), it.id); changed(); refresh(); } }, '+ List')));
    fill(inst.body, 
      el('ul', { class: 'tw-list' }, rows),
      d.items.length > SHOW ? el('button', { class: 'linkbtn', onclick: () => { showAll = !showAll; refresh(); } }, showAll ? 'Show less' : `Show ${d.items.length - SHOW} more`) : null,
      el('div', { class: 'tw-links' }, open('hub/shopping.html', 'Shopping List'), open(url, 'Pantry & Freezer')));
  }
  return { refresh };
}

// ---------- Next trip ----------
function trip(inst) {
  const url = 'trip-planner/public/';
  const list = (names, max = 4) => names.slice(0, max).join(', ') + (names.length > max ? `, and ${names.length - max} more` : '');
  function refresh() {
    const d = nextTrip(ls(), todayISO());
    if (!d || !d.trip) {
      fill(inst.body, msg(d?.count ? 'No trips coming up. Add dates to a trip in Trip Planner to count down to it.' : 'Plan a trip in Trip Planner and the countdown shows here.'), open(url, 'Open Trip Planner'));
      return;
    }
    const t = d.trip;
    const when = d.phase === 'now' ? 'Happening now' : d.days === 1 ? 'Tomorrow' : `${d.days} days`;
    const parts = [
      el('p', { class: 'tw-big' }, when, d.phase === 'now' ? null : el('small', {}, ' to go')),
      el('p', { class: 'tw-title' }, el('strong', {}, t.name), t.destination?.label && t.destination.label !== t.name ? ` · ${t.destination.label}` : ''),
      el('p', { class: 'tw-sub' }, rangeLabel(t.start, t.end), d.nights ? ` · ${plural(d.nights, 'night')}` : ''),
    ];
    if (!d.total) parts.push(el('p', { class: 'tw-sub' }, 'No packing list yet.'));
    else if (!d.unpacked.length) parts.push(el('p', { class: 'tw-sub tw-good' }, `All ${d.total} things packed.`));
    else parts.push(el('p', { class: 'tw-line' }, el('strong', {}, `To pack (${d.unpacked.length} of ${d.total}): `), list(d.unpacked)));
    if (d.unbooked.length) parts.push(el('p', { class: 'tw-line tw-warn' }, el('strong', {}, 'Not booked yet: '), list(d.unbooked)));
    parts.push(open(d.url, 'Open the trip'));
    fill(inst.body, ...parts);
  }
  return { refresh };
}

// ---------- Party RSVPs ----------
function rsvp(inst) {
  const url = 'party-planner/public/';
  function refresh() {
    const d = partyRsvps(ls(), todayISO());
    if (!d || !d.party) {
      fill(inst.body, msg(d?.count ? 'No parties coming up.' : 'Plan a party in Party Planner and guests’ replies add up here.'), open(url, 'Open Party Planner'));
      return;
    }
    const p = d.party;
    const when = d.days == null ? '' : d.days === 0 ? 'Today' : d.days === 1 ? 'Tomorrow' : `In ${d.days} days`;
    const tile = (n, label, cls) => el('div', { class: `tw-count ${cls}` }, el('strong', {}, String(n)), el('span', {}, label));
    fill(inst.body, 
      el('p', { class: 'tw-title' }, el('strong', {}, p.name)),
      el('p', { class: 'tw-sub' }, [partyDate(p), when].filter(Boolean).join(' · ') || 'No date yet'),
      el('div', { class: 'tw-counts', role: 'group', 'aria-label': 'Replies' }, tile(d.yes, 'Yes', 'yes'), tile(d.maybe, 'Maybe', 'maybe'), tile(d.no, 'No', 'no')),
      el('p', { class: 'tw-sub' }, `${plural(d.people, 'person', 'people')} coming, counting you.`),
      open(d.url, 'Open the party'));
  }
  return { refresh };
}

// ---------- Quick add ----------
// cfg and save come from widgets-ui.js, so the last place you added to is remembered.
function quick(inst, { cfg, save }) {
  const status = el('p', { class: 'w-msg tw-status', role: 'status' });
  const text = el('input', { type: 'text', maxlength: '200', autocomplete: 'off', 'aria-label': 'What to add' });
  const date = el('input', { type: 'date', 'aria-label': 'Expiry date' });
  const dateRow = el('label', { class: 'tw-date' }, 'Expires ', date);
  const seg = el('div', { class: 'w-seg tw-seg', role: 'group', 'aria-label': 'Add to' });
  function setTarget(t) {
    cfg().quick.target = t; save();
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.t === t));
    text.placeholder = QUICK_TARGETS[t].hint;
    dateRow.hidden = t !== 'expiry';
    status.replaceChildren();
  }
  seg.append(...Object.entries(QUICK_TARGETS).map(([t, x]) => el('button', { type: 'button', 'data-t': t, onclick: () => { setTarget(t); text.focus(); } }, x.name)));
  const say = (words, href, cls = '') => { status.className = `w-msg tw-status ${cls}`; status.replaceChildren(words, href ? ' ' : '', href ? open(href, 'Open') : ''); };

  function submit(e) {
    e.preventDefault();
    const t = cfg().quick.target;
    const value = text.value.trim();
    if (!value) { text.focus(); return; }
    try {
      if (t === 'pantry') {
        const added = quickAddPantry(ls(), value, todayISO());
        if (!added.length) { say('Type what to add, like “2 cans black beans”.', '', 'err'); return; }
        say(added.length === 1 ? `Added ${added[0].name} to the ${placeOf(added[0].place).name.toLowerCase()}.` : `Added ${plural(added.length, 'thing')} to Pantry & Freezer.`, 'pantry/public/');
      } else if (t === 'expiry') {
        if (!date.value) { say('Pick the expiry date.', '', 'err'); date.focus(); return; }
        const { item, numbersRemoved } = quickAddExpiry(ls(), value, date.value);
        say(`Added ${item.label}${item.person ? ` (${item.person})` : ''}, expiring ${longDate(item.expires)}.${numbersRemoved ? ' Numbers that looked like an ID were left out.' : ''}`, 'expiry-tracker/public/');
        date.value = '';
      } else {
        const n = quickAddShopping(ls(), value);
        say(n === 1 ? `Added ${value} to the Shopping List.` : `Added ${plural(n, 'thing')} to the Shopping List.`, 'hub/shopping.html');
      }
      text.value = '';
      changed();
    } catch {
      say('Couldn’t save: this browser’s storage is full or blocked.', '', 'err');
    }
  }
  fill(inst.body, el('form', { class: 'tw-q', onsubmit: submit },
    seg,
    el('div', { class: 'w-row' }, text, el('button', { class: 'btn primary', type: 'submit' }, 'Add')),
    dateRow, status));
  setTarget(cfg().quick.target);
  status.replaceChildren();
  // Nothing to redraw: the box is the whole widget, and redrawing would lose what you're typing.
  return { refresh() {} };
}

/** The tool widgets by type, for widgets-ui.js. */
export const LOCAL = { budget, owe, low, trip, rsvp, quick };
