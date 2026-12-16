// The pages: Up next, Calendar, All tasks and My home.
import { store, today, go } from './ctx.js';
import { h, icon, button, linkButton, plural, toast } from './ui.js';
import { HOME_TYPES, GROUPS, FEATURES, defaultFeatures, templatesFor, featureOf } from './catalog.js';
import { MONTHS, DAYS, daysBetween, describeEvery, describeDue, describeMinutes, shortDate, occurrences, addMonths, firstOfMonth, daysInMonth, weekday, addDays } from './schedule.js';
import { lastDone } from './store.js';
import { taskDialog, exportDialog, doneNow, skipNow } from './forms.js';
import { spendingCard, warrantyCard } from './views-more.js';
import { projectsCard } from './views-projects.js';

const emojiOf = t => (t.feature ? featureOf(t.feature)?.emoji : null) || GROUPS[t.group]?.emoji || '📝';

function dueTag(t, now) {
  const n = daysBetween(now, t.nextDue);
  const cls = n < 0 ? 'late' : n <= 7 ? 'soon' : '';
  return h('span', { class: `due ${cls}`.trim(), title: shortDate(t.nextDue, now) },
    n < 0 ? icon('alert') : null, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : describeDue(t.nextDue, now).replace(/^in /, 'In '));
}

function meta(t) {
  return h('span', { class: 'task-meta muted small' },
    h('span', null, describeEvery(t)),
    t.minutes ? h('span', null, `~${describeMinutes(t.minutes)}`) : null,
    t.pro ? h('span', { class: 'tag pro' }, 'Pro job') : null,
    t.paused ? h('span', { class: 'tag' }, 'Paused') : null);
}

/** One task row with its Done button. */
function taskRow(t, now, { showDate = true } = {}) {
  return h('li', { class: `task-row${t.paused ? ' paused' : ''}` },
    h('button', { type: 'button', class: 'done-btn', title: `Mark “${t.title}” done today`, 'aria-label': `Mark ${t.title} done today`, onclick: () => doneNow(t) }, icon('check')),
    h('span', { class: 'task-emoji', 'aria-hidden': 'true' }, emojiOf(t)),
    h('div', { class: 'task-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => taskDialog(t) }, t.title),
      meta(t)),
    h('div', { class: 'task-when' },
      t.paused ? null : dueTag(t, now),
      showDate ? h('span', { class: 'muted small num' }, shortDate(t.nextDue, now)) : null),
    h('div', { class: 'task-acts' },
      t.paused ? null : h('button', { type: 'button', class: 'icon-btn sm', title: 'Skip this time', 'aria-label': `Skip ${t.title} this time`, onclick: () => skipNow(t) }, icon('skip')),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${t.title}`, onclick: () => taskDialog(t) }, icon('edit'))));
}

// ---------- Welcome ----------

function welcome() {
  return h('section', { class: 'welcome card' },
    h('div', { class: 'welcome-art' }, icon('home')),
    h('h1', null, 'Keep your home in good shape'),
    h('p', { class: 'lead' }, 'Tell it what kind of home you have and what’s in it. It builds a checklist of the upkeep it needs, reminds you when each job is due, and puts it all in your calendar.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('home'), 'Pick your home type and appliances'),
      h('li', null, icon('repeat'), 'Get a repeating checklist: filters, alarms, gutters, water heater'),
      h('li', null, icon('calendarPlus'), 'Add it to Google or Apple Calendar with one file')),
    linkButton('Set up my home', '#/home', { kind: 'primary', ico: 'right' }));
}

// ---------- Up next ----------

export function upcoming() {
  const s = store.state;
  if (!s.home.setUp && !s.tasks.length) return welcome();
  const now = today();
  const active = s.tasks.filter(t => !t.paused).sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.title.localeCompare(b.title));
  const bands = [
    ['late', 'Late', t => daysBetween(now, t.nextDue) < 0],
    ['week', 'This week', t => daysBetween(now, t.nextDue) <= 7],
    ['month', 'Next 30 days', t => daysBetween(now, t.nextDue) <= 30],
    ['quarter', 'Next 3 months', t => daysBetween(now, t.nextDue) <= 92],
  ];
  const left = new Set(active);
  const sections = bands.map(([key, label, test]) => {
    const list = [...left].filter(test);
    list.forEach(t => left.delete(t));
    return { key, label, list };
  }).filter(b => b.list.length);

  const year = now.slice(0, 4);
  const doneThisYear = s.tasks.reduce((n, t) => n + t.history.filter(x => x.date.startsWith(year)).length, 0);
  const late = active.filter(t => t.nextDue < now).length;
  const month = active.filter(t => daysBetween(now, t.nextDue) <= 30);
  const minutes = month.reduce((n, t) => n + t.minutes, 0);

  const recent = s.tasks.flatMap(t => t.history.map(x => ({ t, ...x }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Up next'), h('p', { class: 'muted' }, `${HOME_TYPES[s.home.type].label} · ${plural(s.tasks.length, 'task')} on your list`)),
      h('div', { class: 'row-actions' },
        linkButton('Print', '#/print', { ico: 'file' }),
        button('Add a task', { ico: 'plus', onclick: () => taskDialog(null) }),
        button('Add to calendar', { kind: 'primary', ico: 'calendarPlus', onclick: () => exportDialog() }))),
    h('div', { class: 'card stats' },
      stat(late ? 'Late' : 'Nothing late', late ? String(late) : '✓', late ? 'warn' : 'good'),
      stat('Due in 30 days', String(month.length)),
      stat('Time in 30 days', minutes ? describeMinutes(minutes) : '–'),
      stat(`Done in ${year}`, String(doneThisYear))),
    h('div', { class: 'cols' },
      h('div', { class: 'stack' },
        sections.length ? sections.map(b => h('section', { class: `card band band-${b.key}` },
          h('div', { class: 'card-head' }, h('h2', null, b.key === 'late' ? icon('alert') : icon('calendar'), b.label), h('span', { class: 'count' }, String(b.list.length))),
          h('ul', { class: 'task-rows' }, b.list.map(t => taskRow(t, now)))))
          : h('div', { class: 'card empty' }, h('h2', null, 'All caught up'), h('p', null, 'Nothing is due in the next three months.')),
        left.size ? h('p', { class: 'muted small center' }, `${plural(left.size, 'more task')} later in the year. `, h('a', { href: '#/tasks' }, 'See all tasks')) : null),
      h('div', { class: 'stack' },
        h('section', { class: 'card cal-card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('calendarPlus'), 'In your calendar')),
          h('p', { class: 'muted small' }, 'Subscribe to a link that updates itself, or download a file with every task as a repeating event, for Google Calendar, Apple Calendar or Outlook.'),
          h('div', { class: 'row-actions pad' }, button('Get the calendar link or file', { kind: 'soft', ico: 'calendarPlus', onclick: () => exportDialog() }))),
        warrantyCard(),
        projectsCard(),
        spendingCard(),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('history'), 'Recently done')),
          recent.length
            ? h('ul', { class: 'mini-rows' }, recent.map(r => h('li', null,
              h('span', { 'aria-hidden': 'true' }, emojiOf(r.t)),
              h('span', { class: 'grow' }, h('button', { type: 'button', class: 'name-link', onclick: () => taskDialog(r.t) }, r.t.title), r.note ? h('span', { class: 'muted small block' }, r.note) : null),
              h('span', { class: 'muted small num' }, shortDate(r.date, now)))))
            : h('p', { class: 'muted small' }, 'Tick a task when you’ve done it and it shows up here. The next date counts on from the day you did it.')))));
}

function stat(label, value, tone = '') {
  return h('div', { class: `stat ${tone}`.trim() }, h('span', { class: 'label' }, label), h('span', { class: 'stat-val num' }, value));
}

// ---------- Calendar ----------

export function calendar(arg) {
  const now = today();
  const ym = /^\d{4}-\d{2}$/.test(arg || '') ? arg : now.slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const first = firstOfMonth(y, m);
  const last = `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const choreDay = store.state.settings.choreDay;
  const startDow = 1; // weeks start on Monday
  const lead = (weekday(first) - startDow + 7) % 7;
  const gridStart = addDays(first, -lead);
  const cells = Math.ceil((lead + daysInMonth(y, m)) / 7) * 7;

  const byDay = new Map();
  for (const t of store.state.tasks) {
    if (t.paused) continue;
    // Late tasks show on today in this month's view.
    const dates = t.nextDue < now ? [now, ...occurrences({ ...t, nextDue: t.nextDue }, last).filter(d => d > now)] : occurrences(t, last);
    for (const d of dates) {
      if (d < first || d > last) continue;
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push({ t, late: t.nextDue < now && d === now, next: d === t.nextDue || (t.nextDue < now && d === now) });
    }
  }
  const prev = addMonths(first, -1).slice(0, 7), next = addMonths(first, 1).slice(0, 7);
  const monthTotal = [...byDay.values()].reduce((n, l) => n + l.length, 0);

  const head = Array.from({ length: 7 }, (_, i) => DAYS[(i + startDow) % 7]);
  const grid = h('div', { class: 'cal-grid', role: 'grid', 'aria-label': `${MONTHS[m - 1]} ${y}` },
    head.map((d, i) => h('div', { class: `cal-dow${(i + startDow) % 7 === choreDay ? ' chore' : ''}`, role: 'columnheader' }, h('span', { class: 'long' }, d), h('span', { class: 'short', 'aria-hidden': 'true' }, d.slice(0, 3)))),
    Array.from({ length: cells }, (_, i) => {
      const d = addDays(gridStart, i);
      const items = byDay.get(d) || [];
      const out = d < first || d > last;
      return h('div', { class: `cal-day${out ? ' out' : ''}${d === now ? ' today' : ''}${weekday(d) === choreDay ? ' chore' : ''}`, role: 'gridcell' },
        h('span', { class: 'cal-num num' }, String(Number(d.slice(8)))),
        items.length ? h('ul', { class: 'cal-items' }, items.map(({ t, late }) => h('li', null,
          h('button', { type: 'button', class: `cal-chip${late ? ' late' : ''}`, title: `${t.title} · ${describeEvery(t)}`, onclick: () => taskDialog(t) },
            h('span', { 'aria-hidden': 'true' }, emojiOf(t)), h('span', { class: 'cal-chip-text' }, t.title))))) : null);
    }));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, `${MONTHS[m - 1]} ${y}`), h('p', { class: 'muted' }, monthTotal ? `${plural(monthTotal, 'task')} this month` : 'Nothing due this month')),
      h('div', { class: 'row-actions' },
        h('a', { class: 'icon-btn', href: `#/calendar/${prev}`, 'aria-label': 'Previous month', title: 'Previous month' }, icon('left')),
        linkButton('Today', `#/calendar/${now.slice(0, 7)}`, { kind: 'small' }),
        h('a', { class: 'icon-btn', href: `#/calendar/${next}`, 'aria-label': 'Next month', title: 'Next month' }, icon('right')),
        button('Add to calendar', { kind: 'primary', ico: 'calendarPlus', onclick: () => exportDialog() }))),
    h('div', { class: 'card cal-card-wrap' }, grid),
    byDay.size ? h('section', { class: 'card cal-agenda' },
      h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'This month')),
      [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, items]) => h('div', { class: 'agenda-day' },
        h('span', { class: `num strong${d === now ? ' accent' : ''}` }, `${DAYS[weekday(d)].slice(0, 3)} ${Number(d.slice(8))}`),
        h('ul', null, items.map(({ t, late }) => h('li', null, h('span', { 'aria-hidden': 'true' }, emojiOf(t)),
          h('button', { type: 'button', class: `name-link${late ? ' late-text' : ''}`, onclick: () => taskDialog(t) }, t.title))))))) : null,
    h('p', { class: 'muted small center' }, 'Repeats are worked out from each task’s next date, so they move when you tick one off early or late.'));
}

// ---------- All tasks ----------

let query = '';
export function tasks() {
  const now = today();
  const q = query.trim().toLowerCase();
  const list = store.state.tasks.filter(t => !q || t.title.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q));
  const groups = Object.entries(GROUPS).map(([key, g]) => ({ key, g, list: list.filter(t => t.group === key).sort((a, b) => a.nextDue.localeCompare(b.nextDue)) })).filter(x => x.list.length);
  const yearMinutes = store.state.tasks.filter(t => !t.paused).reduce((n, t) => n + t.minutes * occurrences(t, addDays(now, 364)).length, 0);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'All tasks'), h('p', { class: 'muted' }, `${plural(store.state.tasks.length, 'task')}${yearMinutes ? ` · about ${Math.round(yearMinutes / 60)} hours of upkeep in the next year` : ''}`)),
      h('div', { class: 'row-actions' },
        h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr' }, 'Search tasks'),
          h('input', { type: 'search', placeholder: 'Search tasks', value: query, 'data-key': 'search', oninput: e => { query = e.target.value; document.dispatchEvent(new Event('hm-render')); } })),
        linkButton('Print', '#/print/all', { ico: 'file' }),
        button('Add a task', { kind: 'primary', ico: 'plus', onclick: () => taskDialog(null) }))),
    groups.length ? groups.map(({ g, list: items }) => h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, h('span', { 'aria-hidden': 'true' }, g.emoji), g.label), h('span', { class: 'count' }, String(items.length))),
      h('ul', { class: 'task-rows' }, items.map(t => {
        const row = taskRow(t, now);
        const ld = lastDone(t);
        row.querySelector('.task-meta').append(h('span', null, ld ? `Last done ${shortDate(ld, now)}` : 'Not done yet'));
        return row;
      })),
))
      : h('div', { class: 'card empty' }, q ? h('p', null, 'No tasks match that search.') : [h('p', null, 'No tasks yet.'), linkButton('Set up my home', '#/home', { kind: 'primary' })]));
}

// ---------- My home ----------

let draft = null;
export function home() {
  const s = store.state;
  if (!draft) draft = s.home.setUp ? { ...s.home, features: [...s.home.features] } : { type: 'house', coldWinters: true, features: defaultFeatures('house') };
  const on = new Set(draft.features);
  const redraw = () => document.dispatchEvent(new Event('hm-render'));
  const count = templatesFor(draft).length;
  const have = new Set(s.tasks.map(t => t.templateId).filter(Boolean));
  const willAdd = templatesFor(draft).filter(t => !have.has(t.id)).length;

  const typeCards = h('div', { class: 'home-types', role: 'radiogroup', 'aria-label': 'Home type' },
    Object.entries(HOME_TYPES).map(([key, ht]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(draft.type === key), class: `home-type${draft.type === key ? ' on' : ''}`,
      onclick: () => {
        if (draft.type === key) return;
        draft.type = key;
        // Only re-tick the defaults on the first set-up; later, keep what you picked.
        if (!s.home.setUp) draft.features = defaultFeatures(key);
        redraw();
      },
    }, h('span', { class: 'home-emoji', 'aria-hidden': 'true' }, ht.emoji), h('strong', null, ht.label), h('span', { class: 'muted small' }, ht.blurb))));

  const groups = Object.entries(GROUPS).filter(([k]) => k !== 'custom').map(([gk, g]) => h('section', { class: 'feat-group' },
    h('h3', null, h('span', { 'aria-hidden': 'true' }, g.emoji), g.label),
    gk === 'outside' && draft.type === 'condo' ? h('p', { class: 'muted small' }, 'Usually the building’s job. Tick anything that’s yours, like a balcony or patio.') : null,
    h('div', { class: 'chips' }, FEATURES.filter(f => f.group === gk).map(f => h('button', {
      type: 'button', class: `chip${on.has(f.key) ? ' on' : ''}`, 'aria-pressed': String(on.has(f.key)),
      onclick: () => { draft.features = on.has(f.key) ? draft.features.filter(k => k !== f.key) : [...draft.features, f.key]; redraw(); },
    }, h('span', { 'aria-hidden': 'true' }, on.has(f.key) ? '✓' : f.emoji), f.label)))));

  const apply = () => {
    const res = store.setHome(draft);
    draft = null;
    const bits = [res.added ? `added ${plural(res.added, 'task')}` : null, res.removed ? `removed ${res.removed}` : null].filter(Boolean);
    toast(bits.length ? `Checklist updated: ${bits.join(', ')}` : 'Saved. Your checklist already matches.', { action: 'Undo', onAction: () => store.undoHome(res.undo) });
    go('/');
  };

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'My home'), h('p', { class: 'muted' }, 'Pick what you have. Each one adds the upkeep it needs to your checklist.'))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('home'), 'Type of home')),
      typeCards,
      h('label', { class: 'check pad' },
        h('input', { type: 'checkbox', checked: draft.coldWinters, onchange: e => { draft.coldWinters = e.target.checked; redraw(); } }),
        h('span', null, h('strong', null, 'Winters get below freezing'), h('span', { class: 'muted small block' }, 'Adds jobs like draining outdoor taps and winterizing sprinklers.')))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('wrench'), 'What’s in it'), h('span', { class: 'spacer' }),
        h('span', { class: 'muted small' }, `${plural(draft.features.length, 'thing')} picked`)),
      h('div', { class: 'feat-groups' }, groups)),
    h('div', { class: 'apply-bar' },
      h('p', null, h('strong', null, plural(count, 'task')), h('span', { class: 'muted' }, s.home.setUp ? (willAdd ? ` · ${willAdd} new` : ' · no new ones') : ' to start with. You can change any of them.')),
      button(s.home.setUp ? 'Update my checklist' : 'Build my checklist', { kind: 'primary', ico: 'check', onclick: apply })),
    s.home.setUp ? h('p', { class: 'muted small center' }, 'Un-ticking something removes its tasks unless you’ve already done them. Tasks you added yourself are never removed.') : null);
}

/** Forget unsaved My home changes when leaving the page. */
export function resetHomeDraft() { draft = null; }
