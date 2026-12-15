// The pages: the list of trips, one trip (itinerary, packing, costs and
// friends nearby) and a trip opened from a shared link.
import { store, today, money, go, rerender } from './ctx.js';
import { KINDS, PLAN_KINDS } from './store.js';
import { groupByCategory, progress, CATEGORIES } from './packing.js';
import { balances, settleUp, totalSpent, byCategory, settleText } from './split.js';
import { readFriends, friendsNear, nearestFriend, friendPlace, milesLabel, RADIUS_OPTIONS, FRIEND_ATLAS_URL } from './nearby.js';
import { eachDay, nightsOf, tripPhase, rangeLabel, dayLabel, timeLabel, daysBetween } from './dates.js';
import { decodeTrip } from './sharecode.js';
import { h, button, linkButton, icon, toast, plural, confirmDialog, segmented } from './ui.js';
import * as F from './forms.js';

const SECTIONS = [['itinerary', 'Itinerary', 'calendar'], ['packing', 'Packing', 'bag'], ['costs', 'Costs', 'wallet'], ['friends', 'Friends nearby', 'users']];
const PLAN_ICONS = { travel: 'plane', stay: 'bed', activity: 'flag', food: 'food', other: 'pin' };

function phaseTag(trip) {
  const p = tripPhase(trip, today());
  if (p === 'now') return h('span', { class: 'tag ok' }, 'Happening now');
  if (p === 'past') return h('span', { class: 'tag muted' }, 'Done');
  if (p === 'undated') return h('span', { class: 'tag muted' }, 'No dates yet');
  const d = daysBetween(today(), trip.start);
  return h('span', { class: `tag${d <= 7 ? ' soon' : ''}` }, d === 1 ? 'Tomorrow' : `In ${d} days`);
}

function meter(done, total) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return h('span', { class: 'meter', role: 'img', 'aria-label': `${pct}%` }, h('span', { vars: { '--w': `${pct}%` } }));
}

// ---------- Trips ----------
export function overview() {
  const trips = store.state.trips;
  if (!trips.length) {
    return h('section', { class: 'welcome' },
      h('div', { class: 'welcome-art' }, icon('bag')),
      h('h1', null, 'Plan your next trip'),
      h('p', { class: 'lead' }, 'Everything for a trip in one place, saved in this browser.'),
      h('ul', { class: 'welcome-list' },
        h('li', null, icon('list'), 'A packing list from templates: beach, ski or a work trip'),
        h('li', null, icon('calendar'), 'A day-by-day itinerary with times, places and booking references'),
        h('li', null, icon('wallet'), 'A shared cost split that works out who pays whom'),
        h('li', null, icon('users'), 'Which friends from Friend Atlas live near where you’re going')),
      button('Plan a trip', { kind: 'primary', ico: 'plus', onclick: () => F.tripDialog() }));
  }
  const t = today();
  const order = (a, b) => (a.start || '9999').localeCompare(b.start || '9999') || a.name.localeCompare(b.name);
  const current = trips.filter(x => tripPhase(x, t) !== 'past').sort(order);
  const past = trips.filter(x => tripPhase(x, t) === 'past').sort((a, b) => b.start.localeCompare(a.start));
  const friends = readFriends();
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Trips'),
      h('p', { class: 'muted' }, current.length ? `${plural(current.length, 'trip')} coming up` : 'Nothing coming up. Plan the next one?')),
      button('Plan a trip', { kind: 'primary', ico: 'plus', onclick: () => F.tripDialog() })),
    current.length ? h('div', { class: 'trip-grid' }, current.map(x => tripCard(x, friends))) : null,
    past.length ? h('div', { class: 'stack-sm' }, h('h2', { class: 'section-title' }, 'Past trips'),
      h('div', { class: 'trip-grid' }, past.map(x => tripCard(x, friends)))) : null);
}

function tripCard(trip, friends) {
  const pack = progress(trip.packing);
  const near = friendsNear(friends, trip.destination || {}, store.state.settings.radius).length;
  const nights = nightsOf(trip);
  return h('a', { class: `trip-card kind-${trip.kind}`, href: `#/trip/${encodeURIComponent(trip.id)}` },
    h('div', { class: 'trip-card-head' },
      h('span', { class: 'trip-badge' }, icon(F.kindIcon(trip.kind))),
      h('div', { class: 'grow' }, h('h3', null, trip.name),
        h('span', { class: 'muted small' }, [trip.destination?.label, rangeLabel(trip.start, trip.end)].filter(Boolean).join(' · ') || KINDS[trip.kind])),
      phaseTag(trip)),
    h('dl', { class: 'trip-facts' },
      h('div', null, h('dt', null, 'Nights'), h('dd', { class: 'num' }, nights == null ? '–' : nights)),
      h('div', null, h('dt', null, 'Packed'), h('dd', { class: 'num' }, pack.total ? `${pack.packed}/${pack.total}` : '–')),
      h('div', null, h('dt', null, 'Spent'), h('dd', { class: 'num' }, money(totalSpent(trip), { round: true }))),
      h('div', null, h('dt', null, 'Friends near'), h('dd', { class: 'num' }, trip.destination?.lat != null ? near : '–'))),
    pack.total ? meter(pack.packed, pack.total) : null);
}

// ---------- One trip ----------
export function trip(id, section = 'itinerary') {
  const t = store.trip(id);
  if (!t) {
    return h('div', { class: 'card empty' }, h('h2', null, 'Trip not found'), h('p', null, 'It may have been deleted.'), h('a', { class: 'btn', href: '#/' }, 'All trips'));
  }
  if (!SECTIONS.some(([k]) => k === section)) section = 'itinerary';
  const nights = nightsOf(t);
  const sub = [t.destination?.label, rangeLabel(t.start, t.end), nights != null ? plural(nights, 'night') : null].filter(Boolean).join(' · ');
  const body = { itinerary: itinerary, packing: packing, costs: costs, friends: nearby }[section](t);
  return h('div', { class: 'stack' },
    h('div', null,
      h('a', { class: 'back', href: '#/' }, icon('left'), 'All trips'),
      h('div', { class: 'page-head' },
        h('div', { class: 'trip-title' },
          h('h1', null, h('span', { class: 'trip-badge big' }, icon(F.kindIcon(t.kind))), t.name, phaseTag(t)),
          h('p', { class: 'muted' }, sub || 'Add where you’re going and when to get the most out of the planner.'),
          h('div', { class: 'people-line' }, icon('users'), t.travellers.map(p => p.name).join(', '),
            h('button', { type: 'button', class: 'linkish small', onclick: () => F.travellerDialog(t) }, 'Add people'))),
        h('div', { class: 'row-actions' },
          button('Share', { ico: 'share', onclick: () => F.shareDialog(t) }),
          button('Edit', { ico: 'edit', onclick: () => F.tripDialog(t) }),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Delete trip', title: 'Delete trip', onclick: async () => {
            if (!(await confirmDialog(`Delete “${t.name}” with its itinerary, packing list and costs?`, { title: 'Delete this trip?' }))) return;
            const undo = store.removeTrip(t.id);
            go('/');
            toast('Trip deleted', { action: 'Undo', onAction: () => store.restoreTrip(undo) });
          } }, icon('trash'))))),
    h('nav', { class: 'section-tabs', 'aria-label': 'Trip sections' }, SECTIONS.map(([k, label, ico]) => h('a', {
      href: `#/trip/${encodeURIComponent(t.id)}/${k}`, 'aria-current': k === section ? 'page' : null,
    }, icon(ico), label, k === 'packing' && t.packing.length ? h('small', { class: 'num' }, `${progress(t.packing).packed}/${t.packing.length}`) : null))),
    body,
    t.notes ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, icon('file'), 'Notes')), h('p', { class: 'pre' }, t.notes)) : null);
}

// ---------- Itinerary ----------
function itinerary(t) {
  const days = eachDay(t.start, t.end);
  const byDate = new Map();
  for (const p of t.itinerary) {
    const k = p.date || '';
    if (!byDate.has(k)) byDate.set(k, []);
    byDate.get(k).push(p);
  }
  for (const list of byDate.values()) list.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const dates = [...new Set([...days, ...[...byDate.keys()].filter(Boolean)])].sort();
  const anyday = byDate.get('') || [];
  const head = h('div', { class: 'card-head' }, h('h2', null, icon('calendar'), 'Itinerary'), h('span', { class: 'spacer' }),
    button('Add a plan', { kind: 'small primary', ico: 'plus', onclick: () => F.planDialog(t) }));
  if (!dates.length && !anyday.length) {
    return h('div', { class: 'card' }, head, h('div', { class: 'empty' },
      h('p', null, t.start ? 'Nothing planned yet.' : 'Set the trip’s dates to get a day-by-day plan, or add plans without a day.'),
      h('div', { class: 'row-actions center' }, !t.start ? button('Set dates', { onclick: () => F.tripDialog(t) }) : null,
        button('Add a plan', { kind: 'primary', ico: 'plus', onclick: () => F.planDialog(t) }))));
  }
  const dayBlock = (d, list, i) => h('section', { class: 'day' },
    h('div', { class: 'day-head' },
      h('h3', null, d ? dayLabel(d) : 'Any day', d && days.length > 1 && days.includes(d) ? h('small', { class: 'muted' }, ` Day ${days.indexOf(d) + 1}`) : null,
        d && !days.includes(d) ? h('span', { class: 'tag soon' }, 'Outside the trip dates') : null),
      h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Add a plan${d ? ` on ${dayLabel(d)}` : ''}`, title: 'Add a plan', onclick: () => F.planDialog(t, null, d) }, icon('plus'))),
    list.length ? h('ul', { class: 'plans' }, list.map(p => planRow(t, p))) : h('p', { class: 'muted small free' }, i === 0 && !t.itinerary.length ? 'Nothing planned yet.' : 'Free day'));
  return h('div', { class: 'card' }, head,
    h('div', { class: 'days' }, dates.map((d, i) => dayBlock(d, byDate.get(d) || [], i)), anyday.length ? dayBlock('', anyday, 1) : null));
}

function planRow(t, p) {
  const maps = p.place ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.place)}` : null;
  return h('li', { class: `plan kind-${p.kind}` },
    h('span', { class: 'plan-time num' }, timeLabel(p.time) || ''),
    h('span', { class: 'plan-ico', title: PLAN_KINDS[p.kind] }, icon(PLAN_ICONS[p.kind])),
    h('div', { class: 'plan-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => F.planDialog(t, p) }, p.title),
      p.place || p.ref ? h('span', { class: 'muted small' },
        p.place ? h('a', { href: maps, target: '_blank', rel: 'noopener noreferrer' }, p.place) : null,
        p.place && p.ref ? ' · ' : null, p.ref ? `Ref ${p.ref}` : null) : null,
      p.note ? h('span', { class: 'small pre' }, p.note) : null),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Delete ${p.title}`, title: 'Delete', onclick: () => {
      const undo = store.removeItem(t.id, 'itinerary', p.id);
      toast('Plan deleted', { action: 'Undo', onAction: () => store.restoreItem(undo) });
    } }, icon('trash')));
}

// ---------- Packing ----------
let packFilter = 'all';
function packing(t) {
  const { packed, total } = progress(t.packing);
  const quickAdd = h('form', { class: 'add-row', onsubmit: e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const name = f.get('name').trim();
    if (!name) return;
    store.addPacking(t.id, [{ name, cat: f.get('cat'), qty: 1 }]);
    setTimeout(() => document.querySelector('.add-row input[name="name"]')?.focus(), 0);
  } },
  h('input', { type: 'text', name: 'name', placeholder: 'Add an item', maxlength: 80, 'aria-label': 'Item' }),
  h('select', { name: 'cat', class: 'inline', 'aria-label': 'Category' }, CATEGORIES.map(c => h('option', { value: c, selected: c === 'Other' }, c))),
  button('Add', { type: 'submit' }));
  if (!total) {
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('bag'), 'Packing list')),
      h('div', { class: 'empty' }, h('p', null, 'Start from a template and change it to suit, or add things one by one.'),
        button('Add from a template', { kind: 'primary', ico: 'list', onclick: () => F.templatesDialog(t) })),
      quickAdd);
  }
  const shown = packFilter === 'left' ? t.packing.filter(i => !i.packed) : t.packing;
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('bag'), 'Packing list'), h('span', { class: 'spacer' }),
      segmented([['all', 'All'], ['left', 'Still to pack']], packFilter, v => { packFilter = v; rerender(); }, { small: true, label: 'Show' })),
    h('div', { class: 'pack-progress' },
      h('span', null, h('strong', { class: 'num' }, `${packed} of ${total}`), ' packed', packed === total ? h('span', { class: 'tag ok' }, icon('check'), 'All packed') : null),
      meter(packed, total)),
    h('div', { class: 'pack-groups' }, groupByCategory(shown).map(([cat, list]) => h('section', { class: 'pack-group' },
      h('h3', { class: 'label' }, cat),
      h('ul', { class: 'pack-list' }, list.map(i => h('li', { class: i.packed ? 'done' : '' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: i.packed, onchange: e => store.setPacked(t.id, i.id, e.target.checked) }),
          h('span', null, i.name, i.qty > 1 ? h('span', { class: 'qty num' }, `×${i.qty}`) : null)),
        h('span', { class: 'pack-acts' },
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Edit ${i.name}`, title: 'Edit', onclick: () => F.packingItemDialog(t, i) }, icon('edit')),
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove ${i.name}`, title: 'Remove', onclick: () => {
            const undo = store.removeItem(t.id, 'packing', i.id);
            toast(`Removed ${i.name}`, { action: 'Undo', onAction: () => store.restoreItem(undo) });
          } }, icon('x'))))))))),
    packFilter === 'left' && !shown.length ? h('p', { class: 'muted pad' }, 'Everything is packed.') : null,
    quickAdd,
    h('div', { class: 'row-actions top-gap' },
      button('Add from a template', { kind: 'small', ico: 'list', onclick: () => F.templatesDialog(t) }),
      button('Save as a template', { kind: 'small ghost', ico: 'save', onclick: () => F.saveTemplateDialog(t) }),
      packed ? button('Untick all', { kind: 'small ghost', ico: 'undo', onclick: () => store.unpackAll(t.id) }) : null,
      h('span', { class: 'spacer' }),
      button('Clear list', { kind: 'small ghost danger-text', ico: 'trash', onclick: () => {
        const old = store.clearPacking(t.id);
        toast('Packing list cleared', { action: 'Undo', onAction: () => store.restorePacking(t.id, old) });
      } })));
}

// ---------- Costs ----------
function costs(t) {
  const name = id => t.travellers.find(p => p.id === id)?.name || 'Someone';
  const rows = balances(t);
  const pay = settleUp(rows);
  const spent = totalSpent(t);
  const list = [...t.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const people = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('users'), 'Who’s going'), h('span', { class: 'spacer' }),
      button('Add people', { kind: 'small', ico: 'plus', onclick: () => F.travellerDialog(t) })),
    h('ul', { class: 'balances' }, rows.map(r => {
      const p = t.travellers.find(x => x.id === r.id);
      const net = Math.round(r.net * 100) / 100;
      return h('li', null,
        h('span', { class: 'grow' }, h('strong', null, p.name), p.friendId ? h('span', { class: 'muted small' }, ' · Friend Atlas') : null,
          h('span', { class: 'block muted small' }, `Paid ${money(r.paid)} · share ${money(r.share)}`)),
        h('span', { class: `net num ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}` }, net > 0 ? `gets back ${money(net)}` : net < 0 ? `owes ${money(-net)}` : 'settled'),
        t.travellers.length > 1 ? h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Remove ${p.name}`, title: 'Remove from the trip', onclick: () => {
          if (store.travellerInUse(t, p.id)) { toast(`${p.name} is on an expense. Change or delete it first.`); return; }
          const undo = store.removeItem(t.id, 'travellers', p.id);
          toast(`${p.name} removed`, { action: 'Undo', onAction: () => store.restoreItem(undo) });
        } }, icon('x')) : null);
    })));
  const settle = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('repeat'), 'Settle up'), h('span', { class: 'spacer' }),
      t.expenses.length ? button('Copy', { kind: 'small ghost', ico: 'copy', onclick: () => F.copyText(settleText(t, n => money(n)), 'Settle-up copied') }) : null),
    pay.length ? h('ul', { class: 'settle' }, pay.map(p => h('li', null,
      h('span', { class: 'grow' }, h('strong', null, name(p.from)), ' pays ', h('strong', null, name(p.to))),
      h('span', { class: 'num strong' }, money(p.amount)),
      button('Mark paid', { kind: 'small', ico: 'check', onclick: () => {
        const e = store.saveItem(t.id, 'expenses', { kind: 'payment', title: `${name(p.from)} paid ${name(p.to)}`, amount: p.amount, paidBy: p.from, among: [p.to], date: today() });
        toast('Payment recorded', { action: 'Undo', onAction: () => store.removeItem(t.id, 'expenses', e.id) });
      } }))))
      : h('p', { class: 'all-good' }, icon('check'), t.expenses.length ? 'Everyone is settled up.' : 'Add what people pay for and this shows who owes whom.'));
  const cats = byCategory(t);
  const ledger = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('wallet'), 'Expenses'), h('span', { class: 'spacer' }),
      button('Add an expense', { kind: 'small primary', ico: 'plus', onclick: () => F.expenseDialog(t) })),
    spent ? h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Spent'), h('span', { class: 'stat-val num' }, money(spent))),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Per person'), h('span', { class: 'stat-val num' }, money(spent / t.travellers.length))),
      nightsOf(t) ? h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Per night'), h('span', { class: 'stat-val num' }, money(spent / nightsOf(t)))) : null,
      cats[0] ? h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Most on'), h('span', { class: 'stat-val small-val' }, cats[0][0])) : null) : null,
    list.length ? h('ul', { class: 'ledger' }, list.map(e => h('li', { class: e.kind },
      h('span', { class: 'log-ico' }, icon(e.kind === 'payment' ? 'repeat' : 'tag')),
      h('div', { class: 'grow' },
        e.kind === 'payment' ? h('span', { class: 'strong' }, e.title)
          : h('button', { type: 'button', class: 'name-link', onclick: () => F.expenseDialog(t, e) }, e.title),
        h('span', { class: 'block muted small' }, [e.kind === 'payment' ? 'Payment' : `${name(e.paidBy)} paid`,
          e.kind === 'payment' ? null : (e.among.length ? `split with ${e.among.map(name).join(', ')}` : 'split with everyone'),
          e.kind === 'payment' ? null : e.cat, e.date ? dayLabel(e.date) : null].filter(Boolean).join(' · '))),
      h('span', { class: 'num strong' }, money(e.amount)),
      h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Delete ${e.title}`, title: 'Delete', onclick: () => {
        const undo = store.removeItem(t.id, 'expenses', e.id);
        toast('Deleted', { action: 'Undo', onAction: () => store.restoreItem(undo) });
      } }, icon('trash')))))
      : h('p', { class: 'muted pad' }, 'No expenses yet. Add the cabin, the gas, the groceries: anything one person paid for the group.'));
  return h('div', { class: 'cols' }, h('div', { class: 'stack' }, ledger), h('div', { class: 'stack' }, settle, people,
    h('p', { class: 'muted small' }, 'To share the split, use Share at the top: the link carries the expenses, and the others can add theirs and send a link back.')));
}

// ---------- Friends nearby ----------
function nearby(t) {
  const friends = readFriends();
  const radius = store.state.settings.radius;
  const head = h('div', { class: 'card-head' }, h('h2', null, icon('users'), 'Friends near ', t.destination?.label || 'your destination'));
  if (!t.destination || t.destination.lat == null) {
    return h('div', { class: 'card' }, head, h('div', { class: 'empty' },
      h('p', null, t.destination ? `“${t.destination.label}” isn’t on the map yet. Edit the trip and pick it from the search so friends nearby can be found.` : 'Add where you’re going to see which friends live nearby.'),
      button('Edit trip', { kind: 'primary', ico: 'edit', onclick: () => F.tripDialog(t) })));
  }
  if (!friends.length) {
    return h('div', { class: 'card' }, head, h('div', { class: 'empty' },
      h('p', null, 'No friends saved in Friend Atlas on this browser yet. Add them there and they show up here.'),
      h('p', { class: 'small' }, 'If you use the downloaded Friend Atlas with sign-in, its friends live on that server, so use Export there and Import in the browser version.'),
      h('a', { class: 'btn primary', href: FRIEND_ATLAS_URL, target: '_blank', rel: 'noopener' }, icon('map'), h('span', null, 'Open Friend Atlas'))));
  }
  const near = friendsNear(friends, t.destination, radius);
  const nearest = near.length ? null : nearestFriend(friends, t.destination);
  const onTrip = new Set(t.travellers.map(p => p.friendId).filter(Boolean));
  return h('div', { class: 'card' }, head,
    h('div', { class: 'row-actions pad-x' }, h('span', { class: 'muted small' }, 'Within'),
      segmented(RADIUS_OPTIONS.map(r => [r, `${r} mi`]), radius, v => store.setSettings({ radius: v }), { small: true, label: 'Distance' })),
    near.length ? h('ul', { class: 'friends' }, near.map(({ friend, miles }) => h('li', null,
      h('span', { class: 'friend-dist num' }, milesLabel(miles)),
      h('div', { class: 'grow' }, h('strong', null, friend.name), h('span', { class: 'block muted small' }, [friendPlace(friend), friend.occupation].filter(Boolean).join(' · '))),
      friend.phone ? h('a', { class: 'icon-btn sm', href: `tel:${friend.phone.replace(/[^\d+]/g, '')}`, 'aria-label': `Call ${friend.name}`, title: friend.phone }, icon('phone')) : null,
      onTrip.has(friend.id) ? h('span', { class: 'tag ok' }, 'Going')
        : button('Add to trip', { kind: 'small ghost', ico: 'plus', onclick: () => { store.saveItem(t.id, 'travellers', { name: friend.name, friendId: friend.id }); toast(`${friend.name} added to the trip`); } }))))
      : h('p', { class: 'muted pad' }, `No friends within ${radius} miles.`, nearest ? ` The nearest is ${nearest.friend.name}${friendPlace(nearest.friend) ? ` in ${friendPlace(nearest.friend)}` : ''}, ${milesLabel(nearest.miles)} away.` : ''),
    h('p', { class: 'muted small top-gap' }, `From the ${plural(friends.filter(f => f.lat != null).length, 'friend')} on the map in `,
      h('a', { href: FRIEND_ATLAS_URL, target: '_blank', rel: 'noopener' }, 'Friend Atlas'), ' in this browser. Distances are as the crow flies.'));
}

// ---------- A shared link ----------
export function importView(code) {
  const host = h('div', { class: 'card empty' }, h('p', null, 'Opening the shared trip…'));
  decodeTrip(code).then(t => {
    const mine = store.trip(t.id);
    const spent = totalSpent(t);
    host.className = 'card import';
    host.replaceChildren(
      h('div', { class: 'card-head' }, h('h2', null, icon('share'), 'A trip was shared with you')),
      h('h1', null, h('span', { class: 'trip-badge big' }, icon(F.kindIcon(t.kind))), t.name),
      h('p', { class: 'muted' }, [t.destination?.label, rangeLabel(t.start, t.end)].filter(Boolean).join(' · ')),
      h('ul', { class: 'welcome-list' },
        h('li', null, icon('users'), t.travellers.map(p => p.name).join(', ')),
        h('li', null, icon('calendar'), plural(t.itinerary.length, 'plan')),
        h('li', null, icon('bag'), `${plural(t.packing.length, 'packing item')}`),
        h('li', null, icon('wallet'), `${plural(t.expenses.length, 'expense')}${spent ? `, ${money(spent)} spent` : ''}`)),
      mine ? h('p', { class: 'callout-lite' }, icon('alert'), `You already have this trip. Saving replaces your copy (last changed ${new Date(mine.updatedAt).toLocaleString()}) with this one (changed ${new Date(t.updatedAt).toLocaleString()}).`) : null,
      h('div', { class: 'row-actions' },
        button(mine ? 'Replace my copy' : 'Save to my trips', { kind: 'primary', ico: 'save', onclick: () => {
          store.importTrip(t);
          toast(mine ? 'Trip updated' : 'Trip saved');
          go(`/trip/${encodeURIComponent(t.id)}`);
        } }),
        linkButton('Not now', '#/', { kind: 'ghost' })));
  }).catch(err => {
    host.replaceChildren(h('h2', null, 'This link didn’t open'), h('p', null, err.message), h('a', { class: 'btn', href: '#/' }, 'All trips'));
  });
  return host;
}
