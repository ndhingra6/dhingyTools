// Pages: the overview (what's due, every vehicle), one vehicle, and the history.
import { store, today, money, go, vehicleInfo } from './ctx.js';
import { h, icon, button, toast, plural, confirmDialog, segmented } from './ui.js';
import { FUELS, KINDS } from './store.js';
import { distLabel, volLabel, economyLabel, economy, fuelStretches, averageEconomy, spending, costPerDist, byUrgency, daysBetween } from './calc.js';
import { vehicleDialog, reminderDialog, entryDialog } from './forms.js';
import { economyChart } from './chart.js';
import { alertRows, recallsCard, gloveboxDialog, openRecalls } from './extras.js';
import { modsCard } from './modsview.js';
import { billLink } from '../../../subscription-tracker/public/js/prefill.js';

/** Where Subscription Tracker is, from this page (vehicle-log/public/). */
const SUBS_URL = '../../subscription-tracker/public/';

/** A car's insurance and registration, ready to track as bills in Subscription Tracker. */
export function carBills(v, reminders) {
  const reg = reminders.find(r => /registration|tags?\b/i.test(r.reminder.name));
  const months = reg?.reminder.everyMonths || 12;
  return [
    { label: 'Insurance', bill: { name: `${v.name} insurance`, every: 6, unit: 'month', category: 'insurance', notes: [v.glovebox.insurer, v.glovebox.policy ? `Policy ${v.glovebox.policy}` : ''].filter(Boolean).join(' · '), from: 'Vehicle Log' } },
    { label: 'Registration', bill: { name: `${v.name} registration`, every: months % 12 ? months : months / 12, unit: months % 12 ? 'month' : 'year', next: reg?.status.dueDate || '', category: 'other', notes: v.plate ? `Plate ${v.plate}` : '', from: 'Vehicle Log' } },
  ];
}

const S = () => store.state.settings;
const fmtNum = (n, d = 0) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d });
const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: iso.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
const dot = colour => h('span', { class: 'car-dot', vars: { '--c': colour }, 'aria-hidden': 'true' });
const subtitle = v => [v.year, v.make, v.model].filter(Boolean).join(' ');
const yearStart = () => `${today().slice(0, 4)}-01-01`;

/** "in 3 days", "today", "2 weeks ago"… */
function relDays(n) {
  const a = Math.abs(n);
  const unit = a < 14 ? plural(a, 'day') : a < 60 ? plural(Math.round(a / 7), 'week') : plural(Math.round(a / 30.4), 'month');
  if (n === 0) return 'today';
  return n > 0 ? `in ${unit}` : `${unit} ago`;
}

/** Words for a reminder's status, e.g. "Due in 420 mi or by 3 Mar, whichever comes first". */
export function statusText(st, reminder) {
  const d = distLabel(S());
  if (st.state === 'unknown') return 'Not logged yet. Add when it was last done.';
  const parts = [];
  if (st.state === 'overdue') {
    if (st.distLeft != null && st.distLeft <= 0) parts.push(`${fmtNum(-st.distLeft)} ${d} over`);
    if (st.daysLeft != null && st.daysLeft <= 0) parts.push(st.daysLeft === 0 ? 'due today' : `${relDays(st.daysLeft).replace(' ago', '')} late`);
    return `Overdue: ${parts.join(', ')}`;
  }
  if (st.distLeft != null) parts.push(`in ${fmtNum(st.distLeft)} ${d}`);
  if (st.dueDate) parts.push(`by ${fmtDate(st.dueDate)}`);
  const both = st.distLeft != null && st.dueDate;
  let text = `Due ${parts.join(' or ')}${both ? ', whichever comes first' : ''}`;
  if (st.first === 'dist' && st.estDate && reminder.everyDist) text += ` (about ${fmtDate(st.estDate)} at your pace)`;
  return text;
}

const STATE_TAG = {
  overdue: ['Overdue', 'alert', 'warn'],
  soon: ['Due soon', 'clock', 'soon'],
  ok: ['OK', 'check', 'ok'],
  unknown: ['Needs a date', 'flag', 'muted'],
};
const stateTag = state => {
  const [label, ico, cls] = STATE_TAG[state];
  return h('span', { class: `tag ${cls}` }, icon(ico), label);
};

function quickActions(vehicleId) {
  return h('div', { class: 'row-actions' },
    button('Fill-up', { kind: 'primary', ico: 'fuel', onclick: () => entryDialog('fuel', { vehicleId }) }),
    button('Service', { ico: 'wrench', onclick: () => entryDialog('service', { vehicleId }) }),
    button('Odometer', { ico: 'gauge', onclick: () => entryDialog('odometer', { vehicleId }) }));
}

/** One reminder row, with its progress bar and a Done button. */
function reminderRow({ vehicle, reminder, status }, { showVehicle = false } = {}) {
  const pct = Math.max(0, Math.min(1, status.progress));
  return h('li', { class: `rem-row ${status.state}` },
    showVehicle ? dot(vehicle.colour) : h('span', { class: `rem-ico ${status.state}` }, icon(STATE_TAG[status.state][1])),
    h('div', { class: 'rem-main' },
      h('div', { class: 'rem-title' },
        showVehicle ? h('a', { href: `#/car/${vehicle.id}`, class: 'rem-car' }, vehicle.name) : null,
        h('button', { type: 'button', class: 'name-link', onclick: () => reminderDialog(vehicle, reminder) }, reminder.name),
        showVehicle ? stateTag(status.state) : null),
      h('span', { class: 'muted small' }, statusText(status, reminder)),
      status.state === 'unknown' ? null : h('span', { class: 'meter', role: 'img', 'aria-label': `${Math.round(pct * 100)}% of the way to due` },
        h('span', { vars: { '--w': `${pct * 100}%` } }))),
    h('div', { class: 'rem-acts' },
      status.state === 'unknown'
        ? button('Add date', { kind: 'small', onclick: () => reminderDialog(vehicle, reminder) })
        : button('Done', { kind: `small ${status.state === 'ok' ? '' : 'soft'}`.trim(), ico: 'check', title: `Log ${reminder.name} as done`, onclick: () => entryDialog('service', { vehicleId: vehicle.id, reminderIds: [reminder.id] }) })));
}

// ---------- Overview ----------

function welcome() {
  return h('section', { class: 'welcome card' },
    h('span', { class: 'welcome-art' }, icon('car')),
    h('h1', null, 'Keep every car in the family on schedule'),
    h('p', { class: 'lead' }, 'Log fill-ups, services and odometer readings. Vehicle Log works out your fuel economy and what you spend, and tells you when the next oil change or tire rotation is due, by miles or months, whichever comes first.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('bell'), 'Reminders by distance or time, with a calendar file for your phone'),
      h('li', null, icon('fuel'), 'Fuel economy from full tank to full tank, and cost per mile'),
      h('li', null, icon('users'), 'As many vehicles as you like, each with its own driver and schedule')),
    button('Add your first vehicle', { kind: 'primary', ico: 'plus', onclick: () => vehicleDialog() }),
    h('p', { class: 'muted small' }, 'Everything stays in this browser. Nothing is sent anywhere.'));
}

export function overview() {
  const st = store.state;
  if (!st.vehicles.length) return welcome();
  const live = st.vehicles.filter(v => !v.archived);
  const infos = new Map(st.vehicles.map(v => [v.id, vehicleInfo(v)]));
  const all = live.flatMap(v => infos.get(v.id).reminders).sort(byUrgency);
  const due = all.filter(r => r.status.state === 'overdue' || r.status.state === 'soon');
  const alerts = alertRows(live);
  const unknown = all.filter(r => r.status.state === 'unknown');
  const nextUp = all.find(r => r.status.state === 'ok');
  const spent = spending(st.entries.filter(e => live.some(v => v.id === e.vehicleId)), yearStart());

  const dueCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('bell'), 'Coming up'),
      due.length + alerts.length ? h('span', { class: 'count' }, due.length + alerts.length) : null),
    due.length + alerts.length
      ? h('ul', { class: 'rem-rows' }, alerts, due.map(r => reminderRow(r, { showVehicle: true })))
      : h('p', { class: 'all-good' }, icon('check'), h('span', null, `Nothing due in the next ${plural(S().soonDays, 'day')} or ${fmtNum(S().soonDist)} ${distLabel(S())}.`,
        nextUp ? h('span', { class: 'muted' }, ` Next: ${nextUp.reminder.name} for ${nextUp.vehicle.name}, ${statusText(nextUp.status, nextUp.reminder).replace(/^Due /, '')}.`) : null)),
    unknown.length ? h('p', { class: 'muted small unknown-note' }, icon('flag'),
      `${plural(unknown.length, 'reminder')} ${unknown.length === 1 ? 'needs' : 'need'} a last-done date or a logged service before ${unknown.length === 1 ? 'it' : 'they'} can count down. `,
      h('a', { href: `#/car/${unknown[0].vehicle.id}` }, 'Fill them in')) : null);

  const cards = live.map(v => vehicleCard(v, infos.get(v.id)));
  const archived = st.vehicles.filter(v => v.archived);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Your vehicles'),
        h('p', { class: 'muted' }, `${plural(live.length, 'vehicle')} · ${money(spent.total, { round: true })} spent this year`)),
      quickActions()),
    dueCard,
    h('div', { class: 'car-grid' }, cards,
      h('button', { type: 'button', class: 'car-card add', onclick: () => vehicleDialog() }, icon('plus'), h('span', null, 'Add a vehicle'))),
    archived.length ? h('details', { class: 'more' }, h('summary', null, `Sold or stored (${archived.length})`),
      h('div', { class: 'car-grid' }, archived.map(v => vehicleCard(v, infos.get(v.id))))) : null);
}

function vehicleCard(v, info) {
  const s = S();
  const avg = averageEconomy(fuelStretches(info.entries), s);
  const next = [...info.reminders].sort(byUrgency)[0];
  const yr = spending(info.entries, yearStart()).total;
  return h('a', { class: 'car-card', href: `#/car/${v.id}`, vars: { '--c': v.colour } },
    h('div', { class: 'car-card-head' },
      h('span', { class: 'car-badge' }, icon('car')),
      h('div', { class: 'grow' }, h('h3', null, v.name), h('span', { class: 'muted small' }, [subtitle(v), v.driver].filter(Boolean).join(' · ') || FUELS[v.fuel])),
      openRecalls(v).length ? h('span', { class: 'tag warn' }, icon('alert'), 'Recall') : next && next.status.state !== 'ok' ? stateTag(next.status.state) : null),
    h('dl', { class: 'car-facts' },
      h('div', null, h('dt', null, 'Odometer'), h('dd', { class: 'num' }, info.odometer ? `${fmtNum(info.odometer)} ${distLabel(s)}` : '—')),
      h('div', null, h('dt', null, 'Economy'), h('dd', { class: 'num' }, avg ? `${fmtNum(avg, 1)} ${economyLabel(s, v)}` : '—')),
      h('div', null, h('dt', null, 'This year'), h('dd', { class: 'num' }, money(yr, { round: true })))),
    next ? h('p', { class: 'car-next small' }, h('strong', null, next.reminder.name), ' ', h('span', { class: 'muted' }, statusText(next.status, next.reminder).replace(/^Due /, 'due '))) : null);
}

// ---------- One vehicle ----------

let historyFilter = 'all';

export function car(id) {
  const v = store.vehicle(id);
  if (!v) {
    return h('div', { class: 'card empty' }, h('h2', null, 'That vehicle isn’t here'), h('p', null, 'It may have been deleted, or saved in another browser.'),
      h('a', { class: 'btn', href: '#/' }, 'All vehicles'));
  }
  const s = S();
  const info = vehicleInfo(v);
  const stretches = fuelStretches(info.entries);
  const avg = averageEconomy(stretches, s);
  const last = stretches.length ? economy(stretches.at(-1).dist, stretches.at(-1).volume, s) : null;
  const cpd = costPerDist(v, info.entries);
  const yr = spending(info.entries, yearStart());
  const eco = economyLabel(s, v);
  const reminders = [...info.reminders].sort(byUrgency);

  const stats = h('section', { class: 'card stats' },
    stat('Odometer', info.odometer ? `${fmtNum(info.odometer)}` : '—', info.rate ? `about ${fmtNum(info.rate * 30.4)} ${distLabel(s)} a month` : distLabel(s)),
    stat('Fuel economy', avg ? fmtNum(avg, 1) : '—', avg ? `${eco} average${last ? ` · last ${fmtNum(last, 1)}` : ''}` : `${eco} · needs two full tanks`),
    stat(`Cost per ${distLabel(s) === 'mi' ? 'mile' : 'km'}`, cpd != null ? money(cpd) : '—', 'fuel and service'),
    stat('Spent this year', money(yr.total, { round: true }), `${money(yr.fuel, { round: true })} fuel · ${money(yr.service, { round: true })} service`));

  const remCard = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('bell'), 'Reminders'), h('span', { class: 'spacer' }),
      button('Add', { kind: 'small ghost', ico: 'plus', onclick: () => reminderDialog(v) })),
    reminders.length
      ? h('ul', { class: 'rem-rows' }, reminders.map(r => reminderRow(r)))
      : h('p', { class: 'muted' }, 'No reminders yet. Add one for oil changes, tire rotations, inspections…'));

  const chartCard = stretches.length >= 2 ? h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('fuel'), 'Fuel economy'), h('span', { class: 'muted small' }, `${eco}, each full tank`)),
    economyChart(stretches.slice(-24).map(x => ({ date: x.date, value: economy(x.dist, x.volume, s), dist: x.dist, volume: x.volume })), { avg, unit: eco, lowerIsBetter: s.economy === 'per100', fmtDate, dUnit: distLabel(s), vUnit: volLabel(s, v) }))
    : null;

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', { class: 'car-title', vars: { '--c': v.colour } },
        h('a', { href: '#/', class: 'back' }, icon('left'), 'All vehicles'),
        h('h1', null, dot(v.colour), v.name, v.archived ? h('span', { class: 'tag muted' }, 'Sold or stored') : null),
        h('p', { class: 'muted' }, [subtitle(v), FUELS[v.fuel], v.plate, v.driver ? `Driven by ${v.driver}` : ''].filter(Boolean).join(' · '))),
      quickActions(v.id)),
    stats,
    h('div', { class: 'cols' },
      h('div', { class: 'stack' }, remCard, chartCard),
      h('div', { class: 'stack' }, historyCard(info.entries, { vehicle: v }), modsCard(v), recallsCard(v), aboutCard(v))));
}

function stat(label, value, sub) {
  return h('div', { class: 'stat' }, h('span', { class: 'label' }, label), h('span', { class: 'stat-val num' }, value), h('span', { class: 'muted small' }, sub));
}

function aboutCard(v) {
  const bills = carBills(v, vehicleInfo(v).reminders);
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('car'), 'About this vehicle')),
    v.note ? h('p', { class: 'pre' }, v.note) : null,
    h('p', { class: 'muted small' }, Object.values(v.glovebox).some(Boolean) ? 'Insurance, roadside and tire details are on the glovebox page.' : 'Add insurance, roadside help, tire pressure and oil type for a printable glovebox page.'),
    h('p', { class: 'muted small' }, 'Track its bills with your subscriptions: ',
      bills.map((b, i) => [i ? ' or ' : '', h('a', { href: billLink(SUBS_URL, b.bill), target: '_blank', rel: 'noopener' }, b.label.toLowerCase())]),
      ' in Subscription Tracker.'),
    h('div', { class: 'row-actions pad' },
      h('a', { class: 'btn small soft', href: `#/car/${v.id}/glovebox` }, icon('file'), h('span', null, 'Glovebox page')),
      button('Glovebox details', { kind: 'small', ico: 'edit', onclick: () => gloveboxDialog(v) }),
      button('Edit vehicle', { kind: 'small', ico: 'car', onclick: () => vehicleDialog(v) }),
      button(v.archived ? 'Back in use' : 'Sold or stored', { kind: 'small ghost', title: v.archived ? 'Show it with the others again' : 'Hide it from the overview and calendar, keeping its history', onclick: () => {
        store.saveVehicle({ id: v.id, archived: !v.archived });
        toast(v.archived ? `${v.name} is back in use` : `${v.name} moved to Sold or stored`);
      } }),
      button('Delete', { kind: 'small ghost danger-text', ico: 'trash', onclick: async () => {
        const n = store.entriesOf(v.id).length;
        if (!(await confirmDialog(`This deletes ${v.name}${n ? ` and its ${plural(n, 'log entry', 'log entries')}` : ''}.`, { title: `Delete ${v.name}?` }))) return;
        const undo = store.removeVehicle(v.id);
        go('/');
        toast(`Deleted ${v.name}`, { action: 'Undo', onAction: () => store.restoreVehicle(undo) });
      } })));
}

// ---------- History ----------

function entryRow(e, { showVehicle }) {
  const s = S();
  const v = store.vehicle(e.vehicleId);
  const d = distLabel(s);
  let title, detail;
  if (e.kind === 'fuel') {
    title = `${fmtNum(e.volume, 2)} ${volLabel(s, v)}${e.full ? '' : ' top-up'}`;
    detail = [e.volume > 0 && e.cost > 0 ? `${money(e.cost / e.volume)}/${volLabel(s, v)}` : '', e.station, e.missed ? 'after a missed fill-up' : ''].filter(Boolean).join(' · ');
  } else if (e.kind === 'service') {
    title = [...(e.reminderIds || []).map(id => v?.reminders.find(r => r.id === id)?.name).filter(Boolean), e.title].filter(Boolean).join(', ') || 'Service';
    detail = e.shop;
  } else {
    title = 'Odometer reading';
    detail = '';
  }
  const ico = { fuel: 'fuel', service: 'wrench', odometer: 'gauge' }[e.kind];
  return h('li', { class: 'log-row' },
    h('span', { class: `log-ico ${e.kind}` }, icon(ico)),
    h('div', { class: 'log-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => entryDialog(e.kind, { entry: e }) }, title),
      h('span', { class: 'muted small' }, [showVehicle ? v?.name : '', fmtDate(e.date), e.odometer != null ? `${fmtNum(e.odometer)} ${d}` : '', detail, e.note].filter(Boolean).join(' · '))),
    h('span', { class: 'log-amt num' }, e.kind === 'odometer' ? '' : money(e.cost || 0)),
    h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Delete ${title}`, title: 'Delete', onclick: () => {
      const undo = store.removeEntry(e.id);
      toast('Deleted', { action: 'Undo', onAction: () => store.restoreEntry(undo) });
    } }, icon('trash')));
}

function historyCard(entries, { vehicle = null, limit = 12 } = {}) {
  const list = entries.filter(e => historyFilter === 'all' || e.kind === historyFilter)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.odometer ?? 0) - (a.odometer ?? 0) || b.createdAt.localeCompare(a.createdAt));
  const rows = h('ul', { class: 'log-rows' });
  let shown = 0;
  const more = h('button', { type: 'button', class: 'show-more' });
  const draw = () => {
    shown = Math.min(list.length, shown + (shown ? 50 : limit));
    rows.replaceChildren(...list.slice(0, shown).map(e => entryRow(e, { showVehicle: !vehicle })));
    more.hidden = shown >= list.length;
    more.textContent = `Show more (${list.length - shown} left)`;
  };
  more.onclick = draw;
  draw();
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('list'), vehicle ? 'Log' : 'Everything logged'), h('span', { class: 'spacer' }),
      segmented([['all', 'All'], ['fuel', 'Fuel'], ['service', 'Service'], ['odometer', 'Odometer']], historyFilter, val => { historyFilter = val; document.dispatchEvent(new Event('vl-render')); }, { label: 'Show', small: true })),
    list.length ? [rows, more] : h('p', { class: 'muted' }, entries.length ? `No ${KINDS[historyFilter].toLowerCase()} entries yet.` : 'Nothing logged yet. Use Fill-up, Service or Odometer above.'));
}

let historyCar = '';
let historyYear = '';

export function history() {
  const st = store.state;
  if (!st.vehicles.length) return welcome();
  if (historyCar && !store.vehicle(historyCar)) historyCar = '';
  const years = [...new Set(st.entries.map(e => e.date.slice(0, 4)))].sort().reverse();
  if (historyYear && !years.includes(historyYear)) historyYear = '';
  const entries = st.entries.filter(e => (!historyCar || e.vehicleId === historyCar) && (!historyYear || e.date.startsWith(historyYear)));
  const sp = spending(entries);
  const fuelVol = entries.filter(e => e.kind === 'fuel' && store.vehicle(e.vehicleId)?.fuel !== 'electric').reduce((t, e) => t + e.volume, 0);
  const services = entries.filter(e => e.kind === 'service').length;
  const rerender = () => document.dispatchEvent(new Event('vl-render'));
  const span = entries.length ? daysBetween(entries.reduce((m, e) => (e.date < m ? e.date : m), today()), today()) : 0;

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'History'), h('p', { class: 'muted' }, 'Every fill-up, service and reading, for one vehicle or all of them.')),
      h('div', { class: 'row-actions' },
        h('select', { 'aria-label': 'Vehicle', class: 'inline', onchange: e => { historyCar = e.target.value; rerender(); } },
          h('option', { value: '' }, 'All vehicles'), st.vehicles.map(v => h('option', { value: v.id, selected: v.id === historyCar }, v.name))),
        h('select', { 'aria-label': 'Year', class: 'inline', onchange: e => { historyYear = e.target.value; rerender(); } },
          h('option', { value: '' }, 'All time'), years.map(y => h('option', { value: y, selected: y === historyYear }, y))))),
    h('section', { class: 'card stats' },
      stat('Spent', money(sp.total, { round: true }), historyYear || (span > 0 ? `over ${relDays(span).replace(' ago', '')}` : 'all time')),
      stat('Fuel', money(sp.fuel, { round: true }), fuelVol ? `${fmtNum(fuelVol, 0)} ${S().volumeUnit === 'L' ? 'litres' : 'gallons'}` : 'nothing yet'),
      stat('Service', money(sp.service, { round: true }), plural(services, 'visit')),
      stat('Entries', fmtNum(entries.length), `${plural(entries.filter(e => e.kind === 'fuel').length, 'fill-up')}`)),
    historyCard(entries, { limit: 30 }));
}
