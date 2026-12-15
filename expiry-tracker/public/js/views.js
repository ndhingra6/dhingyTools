// The pages: Overview, Timeline and Archived.
import { store, today } from './ctx.js';
import { h, icon, button, linkButton, plural, segmented } from './ui.js';
import { kindOf } from './kinds.js';
import { MONTHS, daysBetween, relative, longDate, span, describeLead } from './dates.js';
import { status, renewFrom, byExpiry, people, nameOf, counts, nextToExpire } from './store.js';
import { itemDialog, renewDialog, exportDialog } from './forms.js';

const emojiOf = i => kindOf(i.kind).emoji;
let personFilter = '';

const visible = list => (personFilter ? list.filter(i => i.person === personFilter) : list);

function whenTag(i, now) {
  const st = status(i, now);
  if (st === 'nodate') return h('span', { class: 'due' }, 'No date');
  const n = daysBetween(now, i.expires);
  const cls = st === 'expired' ? 'late' : st === 'due' || n <= 30 ? 'soon' : '';
  const text = st === 'expired' ? `Expired ${relative(i.expires, now)}` : n === 0 ? 'Expires today' : n === 1 ? 'Expires tomorrow' : `Expires ${relative(i.expires, now)}`;
  return h('span', { class: `due ${cls}`.trim() }, st === 'expired' ? icon('alert') : null, text);
}

function meta(i, now) {
  const st = status(i, now);
  const k = kindOf(i.kind);
  return h('span', { class: 'task-meta muted small' },
    i.person ? h('span', { class: 'tag person' }, i.person) : null,
    i.label !== k.label ? h('span', null, k.label) : null,
    st === 'renewing' ? h('span', { class: 'tag pro' }, 'Renewal sent') : null,
    st === 'due' ? h('span', null, 'Time to renew') : null,
    st === 'ok' && i.lead ? h('span', null, `Renew from ${longDate(renewFrom(i))}`) : null);
}

/** One row with its Renewed button. */
function itemRow(i, now) {
  const st = status(i, now);
  return h('li', { class: 'task-row' },
    h('button', { type: 'button', class: 'done-btn', title: `Mark ${nameOf(i)} renewed`, 'aria-label': `Mark ${nameOf(i)} renewed`, onclick: () => renewDialog(i) }, icon('check')),
    h('span', { class: 'task-emoji', 'aria-hidden': 'true' }, emojiOf(i)),
    h('div', { class: 'task-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => itemDialog(i) }, i.label),
      meta(i, now)),
    h('div', { class: 'task-when' },
      whenTag(i, now),
      i.expires ? h('span', { class: 'muted small num' }, longDate(i.expires)) : null),
    h('div', { class: 'task-acts' },
      i.link && st !== 'ok' ? h('a', { class: 'icon-btn sm', href: i.link, target: '_blank', rel: 'noopener noreferrer', title: 'Open the renewal page', 'aria-label': `Open the renewal page for ${nameOf(i)}` }, icon('external')) : null,
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${nameOf(i)}`, onclick: () => itemDialog(i) }, icon('edit'))));
}

function stat(label, value, tone = '', sub) {
  return h('div', { class: `stat ${tone}`.trim() }, h('span', { class: 'label' }, label), h('span', { class: 'stat-val num' }, value), sub ? h('span', { class: 'muted small' }, sub) : null);
}

const QUICK = ['passport', 'license', 'registration', 'car-insurance', 'home-insurance', 'costco', 'sams', 'global-entry'];

function quickAdd() {
  return h('div', { class: 'chips' }, QUICK.map(key => {
    const k = kindOf(key);
    return h('button', { type: 'button', class: 'chip', onclick: () => itemDialog(null, { kind: key }) }, `${k.emoji} ${k.label}`);
  }), h('button', { type: 'button', class: 'chip', onclick: () => itemDialog(null) }, '➕ Something else'));
}

function welcome() {
  return h('section', { class: 'welcome card' },
    h('div', { class: 'welcome-art' }, icon('calendar')),
    h('h1', null, 'Never get caught with an expired ID'),
    h('p', { class: 'lead' }, 'Add the expiry dates for passports, driver’s licenses, car registration, insurance and memberships like Costco or Sam’s Club. It tells you when to start renewing each one and puts the dates in your calendar.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('alarm'), 'A nudge when it’s time to renew, with a sensible lead time for each'),
      h('li', null, icon('users'), 'Everyone in the family in one list'),
      h('li', null, icon('ban'), 'Dates only: no ID, licence or policy numbers are kept')),
    h('p', { class: 'muted small' }, 'Start with one:'),
    quickAdd());
}

function personBar(names) {
  if (names.length < 2) { personFilter = ''; return null; }
  if (personFilter && !names.includes(personFilter)) personFilter = '';
  return segmented([['', 'Everyone'], ...names.map(n => [n, n])], personFilter, v => { personFilter = v; document.dispatchEvent(new Event('et-render')); }, { label: 'Whose', small: true });
}

// ---------- Overview ----------

export function overview() {
  const s = store.state;
  const active = s.items.filter(i => !i.archived);
  if (!active.length) return welcome();
  const now = today();
  const names = people(s);
  const bar = personBar(names);
  const list = visible(active).sort(byExpiry);
  const groups = [
    ['attention', 'Needs attention', 'alert', list.filter(i => ['expired', 'due'].includes(status(i, now)))],
    ['renewing', 'Renewal sent', 'clock', list.filter(i => status(i, now) === 'renewing')],
    ['ok', 'Coming up', 'calendar', list.filter(i => status(i, now) === 'ok')],
    ['nodate', 'No date yet', 'edit', list.filter(i => status(i, now) === 'nodate')],
  ].filter(g => g[3].length);
  const c = counts({ items: visible(active) }, now);
  const next = nextToExpire({ items: visible(active) }, now);
  const archived = s.items.filter(i => i.archived).length;
  const recent = visible(s.items).flatMap(i => i.history.map(x => ({ i, ...x }))).sort((a, b) => b.on.localeCompare(a.on)).slice(0, 5);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Renewals'), h('p', { class: 'muted' }, `${plural(active.length, 'thing')} tracked${names.length ? ` for ${plural(names.length, 'person', 'people')}` : ''}`)),
      h('div', { class: 'row-actions' },
        button('Add', { ico: 'plus', onclick: () => itemDialog(null) }),
        button('Add to calendar', { kind: 'primary', ico: 'calendarPlus', onclick: () => exportDialog() }))),
    bar,
    h('div', { class: 'card stats' },
      stat(c.expired ? 'Expired' : 'Nothing expired', c.expired ? String(c.expired) : '✓', c.expired ? 'warn' : 'good'),
      stat('Time to renew', String(c.due), c.due ? 'warn' : ''),
      stat('Renewal sent', String(c.renewing)),
      stat('Next to expire', next ? span(daysBetween(now, next.expires)) : '–', '', next ? nameOf(next) : null)),
    h('div', { class: 'cols' },
      h('div', { class: 'stack' },
        groups.length ? groups.map(([key, label, ico, items]) => h('section', { class: `card band band-${key === 'attention' ? 'late' : key}` },
          h('div', { class: 'card-head' }, h('h2', null, icon(ico), label), h('span', { class: 'count' }, String(items.length))),
          h('ul', { class: 'task-rows' }, items.map(i => itemRow(i, now)))))
          : h('div', { class: 'card empty' }, h('p', null, 'Nothing for this person yet.')),
        archived ? h('p', { class: 'muted small center' }, h('a', { href: '#/archived' }, `${plural(archived, 'archived item')}`)) : null),
      h('div', { class: 'stack' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('plus'), 'Add another')),
          quickAdd()),
        h('section', { class: 'card cal-card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('calendarPlus'), 'In your calendar')),
          h('p', { class: 'muted small' }, 'Download a file with each expiry date and the day to start renewing, for Google Calendar, Apple Calendar or Outlook. The dates also show in Coming up on the dhingyTools home page.'),
          h('div', { class: 'row-actions pad' }, button('Get the calendar file', { kind: 'soft', ico: 'calendarPlus', onclick: () => exportDialog() }))),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('ban'), 'Dates only')),
          h('p', { class: 'muted small' }, 'This list keeps names and dates, never ID, licence, plate, policy or member numbers. If one is typed into a name, it’s taken out before saving.')),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('history'), 'Recently renewed')),
          recent.length
            ? h('ul', { class: 'mini-rows' }, recent.map(r => h('li', null,
              h('span', { 'aria-hidden': 'true' }, emojiOf(r.i)),
              h('span', { class: 'grow' }, h('button', { type: 'button', class: 'name-link', onclick: () => itemDialog(r.i) }, nameOf(r.i)),
                r.to ? h('span', { class: 'muted small block' }, `Now good until ${longDate(r.to)}`) : null),
              h('span', { class: 'muted small num' }, longDate(r.on)))))
            : h('p', { class: 'muted small' }, 'Press the tick when you’ve renewed something and enter its new expiry date. It shows up here.')))));
}

// ---------- Timeline ----------

export function timeline() {
  const s = store.state;
  const now = today();
  const names = people(s);
  const bar = personBar(names);
  const list = visible(s.items.filter(i => !i.archived && i.expires)).sort(byExpiry);
  const years = new Map();
  for (const i of list) {
    const key = i.expires < now ? 'Expired' : i.expires.slice(0, 4);
    if (!years.has(key)) years.set(key, []);
    years.get(key).push(i);
  }
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Timeline'), h('p', { class: 'muted' }, 'Every expiry date, year by year.')),
      h('div', { class: 'row-actions' }, button('Add', { ico: 'plus', onclick: () => itemDialog(null) }))),
    bar,
    years.size ? [...years].map(([year, items]) => h('section', { class: `card${year === 'Expired' ? ' band-late' : ''}` },
      h('div', { class: 'card-head' }, h('h2', null, year === 'Expired' ? icon('alert') : icon('calendar'), year), h('span', { class: 'count' }, String(items.length))),
      h('ul', { class: 'tl-rows' }, items.map(i => h('li', { class: `tl-row ${status(i, now)}` },
        h('span', { class: 'tl-date num' }, h('strong', null, MONTHS[Number(i.expires.slice(5, 7)) - 1].slice(0, 3)), ` ${Number(i.expires.slice(8, 10))}`),
        h('span', { 'aria-hidden': 'true' }, emojiOf(i)),
        h('span', { class: 'grow' }, h('button', { type: 'button', class: 'name-link', onclick: () => itemDialog(i) }, nameOf(i)),
          i.lead && status(i, now) === 'ok' ? h('span', { class: 'muted small block' }, `Start renewing ${longDate(renewFrom(i))} (${describeLead(i.lead)} ahead)`) : null),
        whenTag(i, now))))))
      : h('div', { class: 'card empty' }, h('p', null, 'No dates yet.'), linkButton('Back to the overview', '#/')));
}

// ---------- Archived ----------

export function archivedView() {
  const list = store.state.items.filter(i => i.archived).sort(byExpiry);
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Archived'), h('p', { class: 'muted' }, 'Things you no longer need reminders for, like a membership you let go. They’re left out of Coming up and the calendar.'))),
    list.length
      ? h('section', { class: 'card' }, h('ul', { class: 'task-rows' }, list.map(i => h('li', { class: 'task-row paused' },
        h('span'),
        h('span', { class: 'task-emoji', 'aria-hidden': 'true' }, emojiOf(i)),
        h('div', { class: 'task-main' }, h('button', { type: 'button', class: 'name-link', onclick: () => itemDialog(i) }, nameOf(i))),
        h('div', { class: 'task-when' }, i.expires ? h('span', { class: 'muted small num' }, longDate(i.expires)) : null),
        h('div', { class: 'task-acts' }, button('Bring back', { kind: 'small', onclick: () => store.saveItem({ id: i.id, archived: false }) }))))))
      : h('div', { class: 'card empty' }, h('p', null, 'Nothing archived.'), linkButton('Back to the overview', '#/')));
}
