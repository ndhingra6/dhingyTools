// Wallet: the cards and accounts subscriptions are charged to, when each
// card expires, and which subscriptions need moving when it does.
import { store, today, money } from './ctx.js';
import { h, icon, button, plural, monogram, toast } from './ui.js';
import { byMethod, cardState, cardEnd, nextCharge, phase, monthlyCharged, cycleShort } from './billing.js';
import { METHOD_TYPES } from './store.js';
import { fmtDate, fmtMonthOf, daysBetween, relDays } from './dates.js';
import { methodDialog } from './forms.js';
import { editSub } from './views.js';

const ICON = { card: 'card', bank: 'bank', other: 'wallet' };

export function wallet() {
  const t = today();
  const { methods, subs } = store.state;
  const win = store.state.settings.cardAlertDays;
  const { rows, none } = byMethod(methods, subs, t);
  const linked = rows.reduce((n, r) => n + r.subs.length, 0);
  const order = { expired: 0, expiring: 1 };
  rows.sort((a, b) => (order[cardState(a.method, t, win)] ?? 2) - (order[cardState(b.method, t, win)] ?? 2) || b.monthly - a.monthly);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Wallet'),
        h('p', { class: 'muted' }, methods.length
          ? `${plural(methods.length, 'payment method')} · ${plural(linked, 'subscription')} linked`
          : 'The cards and accounts your subscriptions are charged to.')),
      button('Add a payment method', { kind: 'primary small', ico: 'plus', onclick: () => methodDialog() })),
    !methods.length ? h('section', { class: 'card empty' },
      h('span', { class: 'empty-ico' }, icon('card')),
      h('h2', null, 'Know which card pays for what'),
      h('p', null, 'Add the cards and accounts you pay with, and when each card expires. You’ll be told which subscriptions to update before a card runs out.'),
      button('Add a payment method', { kind: 'primary small', ico: 'plus', onclick: () => methodDialog() })) : null,
    methods.length ? h('div', { class: 'wallet' }, rows.map(r => methodCard(r, t, win))) : null,
    none.subs.length ? unassigned(none, t) : null);
}

function expiryPill(m, t, win) {
  const st = cardState(m, t, win);
  if (!st) return m.type === 'card' ? h('span', { class: 'muted small' }, 'No expiry date') : null;
  const end = cardEnd(m);
  const mmyy = `${m.expires.slice(5)}/${m.expires.slice(2, 4)}`;
  if (st === 'expired') return h('span', { class: 'pill st-urgent' }, icon('alert'), `Expired ${mmyy}`);
  if (st === 'expiring') return h('span', { class: 'pill st-soon' }, icon('clock'), `Expires ${relDays(daysBetween(t, end))}`);
  return h('span', { class: 'muted small' }, `Expires ${mmyy}`);
}

function methodCard({ method: m, subs, monthly }, t, win) {
  const st = cardState(m, t, win);
  const end = cardEnd(m);
  const others = store.state.methods.filter(x => x.id !== m.id);
  const sorted = [...subs].sort((a, b) => (nextCharge(a, t) || '9').localeCompare(nextCharge(b, t) || '9'));
  const move = others.length && subs.length ? h('label', { class: 'inline-select' }, h('span', { class: 'muted small' }, 'Move all to'),
    h('select', { onchange: e => {
      const to = e.target.value;
      if (to === '__') return;
      const ids = subs.map(s => s.id);
      const n = store.moveSubs(ids, to);
      const dest = store.method(to)?.name || 'no payment method';
      toast(`Moved ${plural(n, 'subscription')} to ${dest}`, { action: 'Undo', onAction: () => store.moveSubs(ids, m.id) });
    } },
    h('option', { value: '__' }, 'Choose…'),
    others.map(o => h('option', { value: o.id }, o.name)),
    h('option', { value: '' }, 'Not set'))) : null;

  return h('article', { class: `card method-card${st ? ` ${st}` : ''}` },
    h('div', { class: 'method-head' },
      h('span', { class: `method-ico ${st || ''}`.trim() }, icon(ICON[m.type])),
      h('div', { class: 'grow' },
        h('h2', null, m.name),
        h('div', { class: 'method-sub' }, h('span', { class: 'muted small' }, METHOD_TYPES[m.type]), expiryPill(m, t, win))),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Edit ${m.name}`, title: 'Edit', onclick: () => methodDialog(m) }, icon('edit'))),
    (st === 'expired' || st === 'expiring') && subs.length
      ? h('p', { class: `method-warn ${st}` }, icon('alert'),
        h('span', null, st === 'expired'
          ? `This card expired at the end of ${fmtMonthOf(end, t)}. Give each of these services your new card, then update the expiry here, or move them.`
          : `Expires at the end of ${fmtMonthOf(end, t)}. Give each of these services your new card before then.`))
      : null,
    h('div', { class: 'method-total' },
      h('span', null, subs.length ? plural(subs.length, 'subscription') : 'No subscriptions'),
      subs.length ? h('strong', { class: 'num' }, `${money(monthly)}/mo`) : null),
    subs.length ? h('ul', { class: 'method-subs' }, sorted.map(s => subLine(s, t, end))) : h('p', { class: 'muted small' }, 'Nothing is charged to this at the moment.'),
    move ? h('div', { class: 'method-foot' }, move) : null);
}

function subLine(s, t, end) {
  const next = nextCharge(s, t);
  const p = phase(s, t);
  const late = end && next && next > end;
  const when = p === 'trial' ? `Trial ends ${fmtDate(s.trialEnd, t)}`
    : p === 'trial-ended' ? 'Trial ended: charging now?'
    : next ? `Next ${fmtDate(next, t)}` : '';
  return h('li', null,
    monogram(s, 'sm'),
    h('span', { class: 'grow method-sub-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => editSub(s.id) }, s.name),
      h('span', { class: 'muted small when' }, when,
        late ? h('span', { class: 'tag warn', title: 'The next payment is after this card expires' }, icon('alert'), 'After expiry') : null)),
    h('span', { class: 'num method-amt' }, money(monthlyCharged(s)), h('span', { class: 'muted per' }, '/mo')));
}

/** Subscriptions with no payment method: pick one for each. */
function unassigned(none, t) {
  const methods = store.state.methods;
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('alert'), 'No payment method set'), h('span', { class: 'spacer' }),
      h('span', { class: 'muted small' }, `${plural(none.subs.length, 'subscription')} · ${money(none.monthly)}/mo`)),
    h('ul', { class: 'method-subs' }, none.subs.map(s => h('li', null,
      monogram(s, 'sm'),
      h('span', { class: 'grow method-sub-main' },
        h('button', { type: 'button', class: 'name-link', onclick: () => editSub(s.id) }, s.name),
        h('span', { class: 'muted small' }, `${money(s.amount)}${cycleShort(s.every, s.unit)}`)),
      methods.length ? h('select', { class: 'mini-select', 'aria-label': `Payment method for ${s.name}`, onchange: e => {
        if (!e.target.value) return;
        store.moveSubs([s.id], e.target.value);
        toast(`${s.name} is paid with ${store.method(e.target.value)?.name}`, { action: 'Undo', onAction: () => store.moveSubs([s.id], '') });
      } }, h('option', { value: '' }, 'Choose…'), methods.map(m => h('option', { value: m.id }, m.name))) : null))));
}
