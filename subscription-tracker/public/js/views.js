// The pages: Overview, Subscriptions and Calendar (Wallet is in wallet.js).
import { store, today, money, go, rerender } from './ctx.js';
import { h, icon, button, linkButton, plural, monogram, toast, downloadFile, segmented } from './ui.js';
import {
  phase, isPaying, nextCharge, lastCharge, monthlyCost, yearlyCost, cycleLabel, cycleShort, isBigCycle,
  totals, upcoming, dueSummary, chargesInRange, trialAlerts, endedTrials,
  myShare, fullYearlyCost, priceTrend, priceRises, cardAlerts, cardEnd,
} from './billing.js';
import { CATEGORIES, STATUS_LABEL, UPCOMING_WINDOWS } from './store.js';
import { fmtDate, fmtMonth, fmtMonthOf, relDays, daysBetween, monthGrid, weekdayNames, parse, toISO, daysInMonth, addMonths } from './dates.js';
import { subDialog, methodDialog } from './forms.js';
import { importDialog } from './import.js';
import { trialReminderICS } from './files.js';

const settings = () => store.state.settings;
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'subscription';
const priceText = s => `${money(s.amount)}${cycleShort(s.every, s.unit)}`;
/** The name of the card or account a subscription is charged to, or ''. */
export const methodName = s => store.method(s.methodId)?.name || '';
const pctText = p => `${Math.round(Math.abs(p) * 100)}%`;
/** "Split 4 ways · you pay the bill" */
export const shareText = s => (s.share ? `Split ${s.share.people} ways · ${s.share.iPay ? 'you pay the bill' : 'someone else pays'}` : '');

/** "Up 16% since March", as a tag, when the price went up in the last year. */
export function riseTag(s, t) {
  const tr = priceTrend(s, t);
  if (!tr?.up) return null;
  return h('span', { class: 'tag up', title: `${money(tr.from)} → ${money(tr.to)} on ${fmtDate(tr.since, t, { weekday: false, year: true })}` },
    icon('up'), `Up ${pctText(tr.pct)} since ${fmtMonthOf(tr.since, t)}`);
}

// ---------- Actions shared by the pages ----------

export function editSub(id) { subDialog(store.sub(id)); }
export function addSub() { subDialog(); }

export function cancelSub(sub) {
  const before = structuredClone(sub);
  store.cancel(sub.id, today());
  toast(`${sub.name} marked as cancelled`, { action: 'Undo', onAction: () => store.saveSub(before) });
}
export function keepTrial(sub) {
  const before = structuredClone(sub);
  store.keepTrial(sub.id, today());
  toast(`Kept ${sub.name}: ${priceText(sub)}`, { action: 'Undo', onAction: () => store.saveSub(before) });
}
export function downloadReminder(sub) {
  downloadFile(`cancel-${slug(sub.name)}-trial.ics`, trialReminderICS(sub, { currency: settings().currency, today: today(), methods: store.state.methods }), 'text/calendar');
  toast('Reminder downloaded. Open it to add it to your calendar.');
}

// ---------- Small pieces ----------

/** A status pill for anything that isn't a plain active plan. */
export function statusPill(sub, t) {
  const p = phase(sub, t);
  if (p === 'active') return null;
  if (p === 'trial') {
    const left = daysBetween(t, sub.trialEnd);
    const level = left <= 1 ? 'urgent' : left <= 3 ? 'soon' : 'trial';
    return h('span', { class: `pill st-${level}` }, icon('clock'), left === 0 ? 'Trial ends today' : `Trial · ${plural(left, 'day')} left`);
  }
  if (p === 'trial-ended') return h('span', { class: 'pill st-ended' }, icon('alert'), 'Trial ended');
  return h('span', { class: `pill st-${p}` }, icon(p === 'paused' ? 'pause' : 'ban'), STATUS_LABEL[p]);
}

const dayLabel = (date, t) => {
  const n = daysBetween(t, date);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : fmtDate(date, t);
};

/** Charges grouped under date headings. */
function chargeList(items, t, { showRel = true } = {}) {
  const groups = [];
  for (const it of items) {
    const g = groups.at(-1);
    if (g && g.date === it.date) g.items.push(it); else groups.push({ date: it.date, items: [it] });
  }
  return h('div', { class: 'charges' }, groups.map(g => {
    const n = daysBetween(t, g.date);
    return h('section', { class: `day-group${n < 0 ? ' past' : ''}` },
      h('h4', { class: 'day-head' }, h('span', null, dayLabel(g.date, t)),
        showRel && n > 1 ? h('span', { class: 'muted' }, relDays(n)) : null,
        n < 0 ? h('span', { class: 'muted' }, 'paid') : null),
      h('ul', { class: 'charge-rows' }, g.items.map(it => chargeRow(it))));
  }));
}

function chargeRow({ sub, amount, price, kind, date }) {
  const sub2 = kind === 'trial'
    ? (date === sub.trialEnd ? 'First charge if you keep the free trial' : 'If you keep the free trial')
    : [cycleLabel(sub.every, sub.unit), methodName(sub)].filter(Boolean).join(' · ');
  const m = store.method(sub.methodId);
  const end = m && cardEnd(m);
  const afterExpiry = end && date > end;
  // Shared: what you're charged, and your share of it.
  const share = sub.share ? (sub.share.iPay ? `your share ${money(myShare(sub, price))}` : `your share of ${money(price)}`) : '';
  return h('li', { class: `charge ${kind}` },
    monogram(sub, 'sm'),
    h('span', { class: 'charge-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => editSub(sub.id) }, sub.name),
      h('span', { class: 'muted small' }, sub2)),
    h('span', { class: 'charge-tags' },
      afterExpiry ? h('span', { class: 'tag warn', title: `${m.name} ${end < today() ? 'has expired' : `expires at the end of ${fmtMonthOf(end, today())}`}. Update it or move this subscription to another card.` }, icon('alert'), 'Card expired') : null,
      sub.share ? h('span', { class: 'tag share', title: shareText(sub) }, icon('users'), share) : null,
      kind === 'renewal' && isBigCycle(sub) ? h('span', { class: 'tag big', title: 'A large charge that only comes round once or twice a year' }, cycleLabel(sub.every, sub.unit)) : null,
      kind === 'trial' ? h('span', { class: 'tag trial' }, 'Trial') : null),
    h('span', { class: 'charge-amt' }, money(amount)));
}

function cardHead(title, ico, ...extra) {
  return h('div', { class: 'card-head' }, h('h2', null, ico ? icon(ico) : null, title), h('span', { class: 'spacer' }), extra);
}

// ---------- Overview ----------

let breakdownBy = 'category';
let showAllUpcoming = false;
const UPCOMING_PREVIEW = 8;

export function overview() {
  const t = today();
  const subs = store.state.subs;
  if (!subs.length) return welcome();
  const set = settings();
  const tot = totals(subs, t);
  const alerts = trialAlerts(subs, t, set.alertDays);
  const ended = endedTrials(subs, t);
  const items = upcoming(subs, t, set.upcomingDays);
  const due = dueSummary(items);
  const laterTrials = subs.filter(s => phase(s, t) === 'trial' && !alerts.some(a => a.sub === s)).sort((a, b) => a.trialEnd.localeCompare(b.trialEnd));
  const cards = cardAlerts(store.state.methods, subs, t, set.cardAlertDays);
  const rises = priceRises(subs, t);
  const sharedSubs = subs.filter(s => s.share && isPaying(phase(s, t)));

  return h('div', { class: 'stack' },
    alerts.length ? trialAlertsBlock(alerts, t) : null,
    ended.length ? endedBlock(ended, t) : null,
    cards.length ? cardAlertsBlock(cards, t) : null,

    h('section', { class: 'card hero', 'aria-label': 'Totals' },
      h('div', { class: 'hero-main' },
        h('span', { class: 'label' }, 'You spend'),
        h('div', { class: 'hero-fig' }, h('span', { class: 'hero-num' }, money(tot.monthly)), h('span', { class: 'hero-unit' }, 'a month')),
        h('div', { class: 'hero-year' }, h('strong', null, money(tot.yearly)), ' a year'),
        h('p', { class: 'muted small' }, tot.paying
          ? `Across ${plural(tot.paying, 'paid subscription')}. Weekly, yearly and other plans are converted to their monthly share.${tot.shared ? ` Shared plans count only your part.` : ''}`
          : 'Nothing is charging right now.')),
      h('div', { class: 'perf', 'aria-hidden': 'true' }),
      h('div', { class: 'stats' },
        stat(`Due in the next ${set.upcomingDays} days`, money(due.amount),
          due.count ? plural(due.count, 'payment') : 'Nothing due'),
        stat('Free trials', String(tot.trials),
          tot.trials ? `${money(tot.trialMonthly)}/mo more if you keep ${tot.trials === 1 ? 'it' : 'them all'}` : 'None running', tot.trials ? 'trial' : ''),
        tot.cancelled
          ? stat('Saved by cancelling', money(tot.savedYearly), `a year, from ${plural(tot.cancelled, 'cancelled plan')}`, 'saved')
          : stat('Paused', String(tot.paused), tot.paused ? 'Not counted in your totals' : 'None paused'))),

    laterTrials.length ? h('p', { class: 'later-trials' }, icon('clock'),
      h('span', null, `Also on a free trial: `, laterTrials.map((s, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'name-link', onclick: () => editSub(s.id) }, s.name), ` (ends ${fmtDate(s.trialEnd, t)})`]))) : null,

    h('div', { class: 'cols' },
      h('section', { class: 'card' },
        cardHead('Upcoming payments', 'calendar',
          h('label', { class: 'inline-select' }, h('span', { class: 'sr' }, 'Show the next'),
            h('select', { onchange: e => store.setSettings({ upcomingDays: Number(e.target.value) }) },
              UPCOMING_WINDOWS.map(n => h('option', { value: n, selected: n === set.upcomingDays }, `Next ${n} days`))))),
        items.length ? chargeList(showAllUpcoming ? items : items.slice(0, UPCOMING_PREVIEW), t) : h('p', { class: 'muted pad' }, `No payments in the next ${set.upcomingDays} days.`),
        items.length > UPCOMING_PREVIEW ? h('button', { type: 'button', class: 'show-more', onclick: () => { showAllUpcoming = !showAllUpcoming; rerender(); } },
          showAllUpcoming ? 'Show fewer' : `Show all ${items.length} payments`) : null,
        items.length ? h('div', { class: 'card-foot' },
          h('span', null, due.trialCount ? 'Total due, not counting trials' : 'Total due'), h('strong', { class: 'num' }, money(due.amount))) : null,
        h('a', { class: 'more-link', href: '#/calendar' }, 'Open the calendar', icon('right'))),
      breakdownCard(subs, t, tot)),
    rises.length || sharedSubs.length ? h('div', { class: 'cols2' },
      rises.length ? risesCard(rises, t) : null,
      sharedSubs.length ? sharedCard(sharedSubs, t, tot) : null) : null);
}

/** Cards that run out soon, with the subscriptions still charged to them. */
function cardAlertsBlock(cards, t) {
  return h('section', { class: 'card card-alerts', 'aria-label': 'Cards about to expire' },
    cardHead(cards.some(c => c.expired) ? 'Update your payment details' : 'A card is about to expire', 'card'),
    h('ul', { class: 'card-alert-rows' }, cards.map(c => {
      const when = c.expired ? `expired at the end of ${fmtMonthOf(c.end, t)}` : `expires in ${fmtMonthOf(c.end, t)}`;
      const names = c.subs.map(s => s.name);
      return h('li', null,
        h('span', { class: `method-ico${c.expired ? ' expired' : ' expiring'}` }, icon('card')),
        h('div', { class: 'grow' },
          h('p', null, h('strong', null, c.method.name), ` ${when}; `, h('strong', null, plural(c.subs.length, 'subscription')), ` ${c.subs.length === 1 ? 'uses' : 'use'} it.`),
          h('p', { class: 'muted small' }, `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''} · ${money(c.monthly)} a month.`,
            c.expired ? ' Payments to it may fail: give each service your new card, or move them.' : ' Give each service your new card before then.')),
        h('div', { class: 'row-actions' },
          button('New expiry date', { kind: 'small', ico: 'edit', onclick: () => methodDialog(c.method) }),
          h('a', { class: 'btn small ghost', href: '#/wallet' }, 'Move them…')));
    })));
}

/** Plans that cost more than they did a year ago. */
function risesCard(rises, t) {
  const extra = rises.reduce((n, r) => n + r.trend.yearlyExtra, 0);
  return h('section', { class: 'card' },
    cardHead('Price rises', 'up'),
    h('p', { class: 'muted small pad-x' }, 'Plans that cost more than they did a year ago. Worth checking for a cheaper plan.'),
    h('ul', { class: 'rise-rows' }, rises.slice(0, 6).map(({ sub, trend }) => h('li', null,
      monogram(sub, 'sm'),
      h('span', { class: 'grow rise-main' },
        h('button', { type: 'button', class: 'name-link', onclick: () => editSub(sub.id) }, sub.name),
        h('span', { class: 'muted small' }, `${money(trend.from)} → ${money(trend.to)}${cycleShort(sub.every, sub.unit)}`)),
      h('span', { class: 'tag up' }, icon('up'), `Up ${pctText(trend.pct)} since ${fmtMonthOf(trend.since, t)}`),
      h('span', { class: 'num rise-extra' }, `+${money(trend.yearlyExtra)}/yr`)))),
    h('div', { class: 'card-foot' }, h('span', null, 'Extra a year, from these rises'), h('strong', { class: 'num' }, money(extra))));
}

/** Shared plans: what you pay and what the others cover. */
function sharedCard(list, t, tot) {
  const rows = [...list].sort((a, b) => fullYearlyCost(b) - fullYearlyCost(a));
  return h('section', { class: 'card' },
    cardHead('Shared plans', 'users'),
    h('p', { class: 'muted small pad-x' }, tot.owedMonthly
      ? `You pay ${rows.filter(s => s.share.iPay).length === 1 ? 'one of these' : 'some of these'} in full: the others owe you ${money(tot.owedMonthly)} a month.`
      : 'Your totals count only your share of these.'),
    h('ul', { class: 'rise-rows' }, rows.map(s => h('li', null,
      monogram(s, 'sm'),
      h('span', { class: 'grow rise-main' },
        h('button', { type: 'button', class: 'name-link', onclick: () => editSub(s.id) }, s.name),
        h('span', { class: 'muted small' }, shareText(s))),
      h('span', { class: 'share-fig' },
        h('strong', { class: 'num' }, `${money(monthlyCost(s))}/mo`),
        h('span', { class: 'muted small num' }, `of ${money(fullYearlyCost(s) / 12)}`))))),
    h('div', { class: 'card-foot' }, h('span', null, 'The others cover'), h('strong', { class: 'num' }, `${money(tot.sharedSavedMonthly)}/mo`)));
}

function stat(label, value, sub, tone = '') {
  return h('div', { class: `stat ${tone}`.trim() },
    h('span', { class: 'label' }, label),
    h('span', { class: 'stat-val' }, value),
    sub ? h('span', { class: 'muted small' }, sub) : null);
}

function welcome() {
  return h('section', { class: 'card welcome' },
    h('div', { class: 'welcome-art', 'aria-hidden': 'true' }, icon('repeat')),
    h('h1', null, 'Know exactly what you pay for'),
    h('p', { class: 'lead' }, 'Add your subscriptions once. See every renewal date, what they cost a month and a year, and get a warning before a free trial turns into a charge.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('calendar'), 'Renewal dates that roll forward on their own'),
      h('li', null, icon('repeat'), 'Monthly and yearly totals, by category'),
      h('li', null, icon('bell'), 'A cancel-before-the-trial-ends alert, with calendar reminders'),
      h('li', null, icon('file'), 'Forgotten plans found in a bank or card statement')),
    h('div', { class: 'row-actions center' },
      button('Add your first subscription', { kind: 'primary', ico: 'plus', onclick: addSub }),
      button('Find them in a bank statement', { kind: 'soft', ico: 'file', onclick: () => importDialog() })),
    h('p', { class: 'small' }, h('button', { type: 'button', class: 'linkish', onclick: () => { store.loadSample(today()); toast('Sample subscriptions loaded. Delete them any time in Settings.'); } }, 'Or try it with sample data')),
    h('p', { class: 'muted small' }, 'Everything stays in this browser. Nothing is sent anywhere.'));
}

function trialAlertsBlock(alerts, t) {
  const worst = alerts[0].level;
  return h('section', { class: `alerts ${worst}`, 'aria-labelledby': 'alerts-h' },
    h('div', { class: 'alerts-head' },
      h('span', { class: 'alerts-ico' }, icon('bell')),
      h('div', null,
        h('h2', { id: 'alerts-h' }, 'Cancel before the trial ends'),
        h('p', null, `${alerts.length === 1 ? 'A free trial ends' : `${alerts.length} free trials end`} in the next ${plural(settings().alertDays, 'day')}. Cancel the ones you don't want, or you'll be charged.`))),
    h('div', { class: 'alert-cards' }, alerts.map(a => trialAlertCard(a, t))));
}

function trialAlertCard({ sub, daysLeft, level }, t) {
  const when = daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : fmtDate(sub.trialEnd, t);
  return h('article', { class: `alert-card ${level}` },
    h('div', { class: 'countdown', 'aria-hidden': 'true' },
      daysLeft === 0 ? h('b', { class: 'word' }, 'Today') : [h('b', null, String(daysLeft)), h('span', null, daysLeft === 1 ? 'day left' : 'days left')]),
    h('div', { class: 'alert-main' },
      h('div', { class: 'alert-title' }, monogram(sub, 'sm'), h('h3', null, sub.name)),
      h('p', null, `Free trial ends ${when}, then `, h('strong', null, priceText(sub)), '.'),
      methodName(sub) ? h('p', { class: 'muted small' }, icon('card'), ` Will be charged to ${methodName(sub)}`) : null,
      h('div', { class: 'row-actions' },
        sub.url ? linkButton('Cancel it', sub.url, { kind: 'primary small', external: true, title: 'Opens the page where you manage this subscription' }) : null,
        button('I cancelled it', { kind: 'small', ico: 'check', onclick: () => cancelSub(sub) }),
        button('Keep it', { kind: 'small ghost', onclick: () => keepTrial(sub) }),
        button('Remind me', { kind: 'small ghost', ico: 'calendarPlus', title: 'Download a calendar reminder for the day before the trial ends', onclick: () => downloadReminder(sub) }))));
}

function endedBlock(ended, t) {
  return h('section', { class: 'card ended', 'aria-labelledby': 'ended-h' },
    cardHead('Did you cancel these?', 'alert'),
    h('p', { class: 'muted small pad-x' }, 'These free trials have ended. If you didn’t cancel in time they’re charging now, so they count in your totals until you say otherwise.'),
    h('ul', { class: 'ended-rows' }, ended.map(({ sub, daysAgo }) => h('li', null,
      monogram(sub, 'sm'),
      h('span', { class: 'grow' },
        h('button', { type: 'button', class: 'name-link', onclick: () => editSub(sub.id) }, sub.name),
        h('span', { class: 'muted small' }, ` Trial ended ${daysAgo === 1 ? 'yesterday' : fmtDate(sub.trialEnd, t)} · ${priceText(sub)}`)),
      h('span', { class: 'row-actions' },
        sub.url ? linkButton('Cancel it', sub.url, { kind: 'small', external: true }) : null,
        button('I cancelled it', { kind: 'small', ico: 'check', onclick: () => cancelSub(sub) }),
        button('I’m keeping it', { kind: 'small ghost', onclick: () => keepTrial(sub) }))))));
}

/** Where the money goes: ranked bars, one hue, by category or by subscription. */
function breakdownCard(subs, t, tot) {
  let rows;
  if (breakdownBy === 'category') {
    rows = tot.byCategory.map(c => ({ name: CATEGORIES[c.key], sub: plural(c.count, 'subscription'), monthly: c.monthly, yearly: c.yearly }));
  } else {
    rows = subs.filter(s => isPaying(phase(s, t)))
      .map(s => ({ name: s.name, sub: cycleLabel(s.every, s.unit), monthly: monthlyCost(s), yearly: yearlyCost(s), dot: s.color, id: s.id }))
      .sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));
  }
  const MAX = 8;
  if (rows.length > MAX) {
    const rest = rows.slice(MAX - 1);
    rows = [...rows.slice(0, MAX - 1), { name: `${rest.length} others`, sub: '', monthly: rest.reduce((n, r) => n + r.monthly, 0), yearly: rest.reduce((n, r) => n + r.yearly, 0), other: true }];
  }
  const max = Math.max(...rows.map(r => r.monthly), 0);
  return h('section', { class: 'card' },
    cardHead('Where it goes', 'tag',
      segmented([['category', 'Category'], ['sub', 'Subscription']], breakdownBy, v => { breakdownBy = v; rerender(); }, { label: 'Group by', small: true })),
    rows.length ? h('ul', { class: 'bars', 'aria-label': 'Monthly cost, largest first' }, rows.map(r => {
      const share = tot.monthly ? Math.round((r.monthly / tot.monthly) * 100) : 0;
      const tip = `${r.name}: ${money(r.monthly)} a month, ${money(r.yearly)} a year (${share}% of your total)`;
      return h('li', { class: `bar-row${r.other ? ' other' : ''}`, title: tip },
        h('span', { class: 'bar-name' },
          r.dot ? h('i', { class: 'dot', vars: { '--c': r.dot }, 'aria-hidden': 'true' }) : null,
          h('span', { class: 'bar-label' },
            r.id ? h('button', { type: 'button', class: 'name-link', onclick: () => editSub(r.id) }, r.name) : h('span', null, r.name),
            r.sub ? h('small', null, r.sub) : null)),
        h('span', { class: 'bar-track', 'aria-hidden': 'true' }, h('span', { class: 'bar-fill', style: { width: `${max ? Math.max(1.5, (r.monthly / max) * 100) : 0}%` } })),
        h('span', { class: 'bar-val' }, h('span', { class: 'sr' }, tip), h('span', { 'aria-hidden': 'true' }, `${money(r.monthly)}/mo`)));
    })) : h('p', { class: 'muted pad' }, 'Nothing is charging right now.'),
    rows.length ? h('div', { class: 'card-foot' }, h('span', null, 'Per year'), h('strong', { class: 'num' }, money(tot.yearly))) : null);
}

// ---------- Subscriptions ----------

const list = { filter: 'current', sort: 'next', q: '' };
const FILTERS = [
  ['current', 'Current', p => isPaying(p) || p === 'trial'],
  ['trial', 'Free trials', p => p === 'trial' || p === 'trial-ended'],
  ['paused', 'Paused', p => p === 'paused'],
  ['cancelled', 'Cancelled', p => p === 'cancelled'],
  ['all', 'All', () => true],
];
const SORTS = [['next', 'Next payment'], ['cost', 'Cost, highest first'], ['name', 'Name'], ['category', 'Category']];

export function subscriptions() {
  const t = today();
  const subs = store.state.subs;
  if (!subs.length) return welcome();
  const test = FILTERS.find(f => f[0] === list.filter)[2];
  const q = list.q.trim().toLowerCase();
  let rows = subs.filter(s => test(phase(s, t)));
  if (q) rows = rows.filter(s => [s.name, CATEGORIES[s.category], methodName(s), s.notes, s.share ? 'shared' : ''].some(v => v.toLowerCase().includes(q)));
  const nextOf = s => nextCharge(s, t) || '9999';
  const by = {
    next: (a, b) => nextOf(a).localeCompare(nextOf(b)) || a.name.localeCompare(b.name),
    cost: (a, b) => monthlyCost(b) - monthlyCost(a) || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name),
    category: (a, b) => CATEGORIES[a.category].localeCompare(CATEGORIES[b.category]) || monthlyCost(b) - monthlyCost(a),
  }[list.sort];
  rows.sort(by);

  const tot = totals(rows, t);
  const counts = Object.fromEntries(FILTERS.map(([k, , f]) => [k, subs.filter(s => f(phase(s, t))).length]));
  const summary = list.filter === 'cancelled'
    ? (rows.length ? `You’re saving ${money(tot.savedYearly)} a year by cancelling ${rows.length === 1 ? 'this' : 'these'}.` : '')
    : tot.paying || tot.trials
      ? [tot.paying ? `${money(tot.monthly)} a month · ${money(tot.yearly)} a year` : '', tot.trials ? `${plural(tot.trials, 'trial')} worth ${money(tot.trialMonthly)}/mo` : ''].filter(Boolean).join(' · ')
      : '';

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Subscriptions'), summary ? h('p', { class: 'muted' }, summary) : null),
      h('div', { class: 'row-actions' },
        button('Import statement', { kind: 'small ghost', ico: 'file', title: 'Find recurring charges in a CSV statement from your bank or card', onclick: () => importDialog() }),
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr' }, 'Search'),
          h('input', { type: 'search', placeholder: 'Search', value: list.q, 'data-key': 'search', oninput: e => { list.q = e.target.value; rerender(); } })))),
    h('div', { class: 'toolbar' },
      segmented(FILTERS.map(([k, label]) => [k, `${label} ${counts[k]}`]), list.filter, v => { list.filter = v; rerender(); }, { label: 'Show' }),
      h('label', { class: 'inline-select' }, h('span', { class: 'muted small' }, 'Sort'),
        h('select', { onchange: e => { list.sort = e.target.value; rerender(); } }, SORTS.map(([k, label]) => h('option', { value: k, selected: k === list.sort }, label))))),
    rows.length
      ? h('ul', { class: 'sub-list' }, rows.map(s => subRow(s, t)))
      : h('div', { class: 'card empty' }, h('p', null, q ? `Nothing matches “${list.q}”.` : 'Nothing here.'),
        q ? button('Clear search', { kind: 'small', onclick: () => { list.q = ''; rerender(); } }) : button('Add a subscription', { kind: 'primary small', ico: 'plus', onclick: addSub })));
}

function subRow(s, t) {
  const p = phase(s, t);
  const next = nextCharge(s, t);
  const last = lastCharge(s, t);
  let when;
  if (p === 'trial') when = [h('span', { class: 'when-date' }, `Trial ends ${dayLabel(s.trialEnd, t).replace(/^(Today|Tomorrow)$/, w => w.toLowerCase())}`), h('span', { class: 'muted small' }, 'then first charge')];
  else if (p === 'paused') when = [h('span', { class: 'when-date muted' }, 'Paused'), last ? h('span', { class: 'muted small' }, `Last paid ${fmtDate(last, t)}`) : null];
  else if (p === 'cancelled') when = [h('span', { class: 'when-date muted' }, `Cancelled ${fmtDate(s.cancelledOn, t)}`), h('span', { class: 'muted small' }, `Saving ${money(yearlyCost(s))}/yr`)];
  else {
    const n = daysBetween(t, next);
    when = [h('span', { class: `when-date${n <= 3 ? ' soon' : ''}` }, dayLabel(next, t)), h('span', { class: 'muted small' }, n > 1 ? relDays(n) : last ? `Last paid ${fmtDate(last, t)}` : '')];
  }
  const showMonthly = !(s.every === 1 && s.unit === 'month');
  const live = p !== 'cancelled' && p !== 'paused';
  // Shared plans show your part, with the full price underneath.
  const priceLine = s.share
    ? [h('span', { class: 'strong num' }, money(myShare(s)), h('span', { class: 'muted per' }, cycleShort(s.every, s.unit))),
      h('span', { class: 'muted small', title: shareText(s) }, icon('users'), ` your share of ${money(s.amount)}`)]
    : [h('span', { class: 'strong num' }, money(s.amount), h('span', { class: 'muted per' }, cycleShort(s.every, s.unit))),
      h('span', { class: 'muted small' }, showMonthly ? `≈ ${money(monthlyCost(s))}/mo` : `${money(yearlyCost(s))}/yr`)];
  return h('li', null, h('button', { type: 'button', class: `sub-row ph-${p}`, onclick: () => editSub(s.id), 'aria-label': `${s.name}, ${priceText(s)}. Edit` },
    monogram(s),
    h('span', { class: 'sub-name' },
      h('span', { class: 'strong' }, s.name),
      h('span', { class: 'muted small' }, [CATEGORIES[s.category], methodName(s)].filter(Boolean).join(' · '))),
    h('span', { class: 'sub-price' }, priceLine),
    h('span', { class: 'sub-when' }, when),
    h('span', { class: 'sub-status' }, live ? riseTag(s, t) : null, statusPill(s, t), s.url ? h('span', { class: 'has-link', title: 'Has a manage or cancel link' }, icon('external')) : null)));
}

// ---------- Calendar ----------

export function calendar(params) {
  const t = today();
  const m = /^\d{4}-\d{2}$/.test(params.m || '') ? params.m : t.slice(0, 7);
  const { y, m: mo } = parse(`${m}-01`);
  const start = toISO(y, mo, 1);
  const end = toISO(y, mo, daysInMonth(y, mo));
  const weekStart = settings().weekStart;
  const grid = monthGrid(y, mo, weekStart);
  const items = chargesInRange(store.state.subs, grid[0][0], grid.at(-1)[6], t);
  const inMonth = items.filter(i => i.date >= start && i.date <= end);
  const sum = dueSummary(inMonth);
  const byDay = new Map();
  for (const it of items) { if (!byDay.has(it.date)) byDay.set(it.date, []); byDay.get(it.date).push(it); }
  const trialEnds = new Map();
  for (const s of store.state.subs) if (phase(s, t) === 'trial') trialEnds.set(s.trialEnd, [...(trialEnds.get(s.trialEnd) || []), s]);
  const prev = addMonths(start, -1).slice(0, 7);
  const next = addMonths(start, 1).slice(0, 7);
  const isPast = end < t;
  // A trial's first charge sits on its end date, where the flag already shows it.
  const shown = (list, day) => list.filter(i => !(i.kind === 'trial' && i.sub.trialEnd === day));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, fmtMonth(y, mo)),
        h('p', { class: 'muted' }, sum.count
          ? `${money(sum.amount)} in ${plural(sum.count, 'payment')}${isPast ? ' (as your plans are set up now)' : ''}${sum.trialCount ? `, plus ${money(sum.trialAmount)} if you keep your ${sum.trialCount === 1 ? 'trial' : 'trials'}` : ''}`
          : sum.trialCount ? `No payments, unless you keep your trials (${money(sum.trialAmount)})` : 'No payments this month')),
      h('div', { class: 'row-actions' },
        h('a', { class: 'icon-btn bordered', href: `#/calendar?m=${prev}`, 'aria-label': 'Previous month' }, icon('left')),
        m !== t.slice(0, 7) ? h('a', { class: 'btn small', href: '#/calendar' }, 'This month') : null,
        h('a', { class: 'icon-btn bordered', href: `#/calendar?m=${next}`, 'aria-label': 'Next month' }, icon('right')))),
    h('div', { class: 'card cal', role: 'table', 'aria-label': `Payments in ${fmtMonth(y, mo)}` },
      h('div', { class: 'cal-row cal-names', role: 'row' }, weekdayNames(weekStart).map(n => h('span', { role: 'columnheader' }, n))),
      grid.map(week => h('div', { class: 'cal-row', role: 'row' }, week.map(day => {
        const list = byDay.get(day) || [];
        const ends = trialEnds.get(day) || [];
        const out = day < start || day > end;
        const total = list.filter(i => i.kind === 'renewal').reduce((n, i) => n + i.amount, 0);
        return h('div', { class: `cal-day${out ? ' out' : ''}${day === t ? ' today' : ''}${day < t ? ' past' : ''}`, role: 'cell', 'aria-label': `${fmtDate(day, t)}: ${list.length ? list.map(i => `${i.sub.name} ${money(i.amount)}`).join(', ') : 'no payments'}` },
          h('div', { class: 'cal-top' }, h('span', { class: 'cal-num' }, String(parse(day).d)), total ? h('span', { class: 'cal-total' }, money(total, { round: total >= 100 })) : null),
          ends.map(s => h('button', { type: 'button', class: 'cal-chip trial-end', title: `Free trial ends: ${s.name}. First charge ${priceText(s)} if you keep it.`, onclick: () => editSub(s.id) }, icon('flag'), h('span', null, s.name))),
          shown(list, day).slice(0, 3).map(i => h('button', { type: 'button', class: `cal-chip ${i.kind}`, title: `${i.sub.name}: ${money(i.amount)}${i.kind === 'trial' ? ' (first charge if you keep the trial)' : ''}`, onclick: () => editSub(i.sub.id) },
            h('i', { class: 'dot', vars: { '--c': i.sub.color } }), h('span', null, i.sub.name))),
          shown(list, day).length > 3 ? h('span', { class: 'cal-more' }, `+${shown(list, day).length - 3} more`) : null);
      })))),
    h('section', { class: 'card' },
      cardHead(`Payments in ${fmtMonth(y, mo)}`, 'list'),
      inMonth.length ? chargeList(inMonth, t, { showRel: false }) : h('p', { class: 'muted pad' }, 'None.'),
      inMonth.length ? h('div', { class: 'card-foot' }, h('span', null, 'Month total'), h('strong', { class: 'num' }, money(sum.amount))) : null));
}

export { go };
