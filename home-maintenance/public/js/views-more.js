// More pages and cards: Appliances, the printable checklist, spending and warranties.
import { store, today, money } from './ctx.js';
import { h, icon, button, plural, downloadFile, toast } from './ui.js';
import { GROUPS, FEATURES, featureOf } from './catalog.js';
import { MONTHS, daysBetween, describeEvery, describeMinutes, shortDate, occurrences, addDays, addMonths, describeDue } from './schedule.js';
import { spending, appliancesFor, costLog } from './store.js';
import { projectCostLog } from './projects.js';
import { applianceDialog, taskDialog } from './forms.js';
import { costCSV } from './files.js';
import { sellLink } from '../../../marketplace-pricer/public/js/prefill.js';

/** Where Marketplace Pricer is, from this page (home-maintenance/public/). */
const MARKET_URL = '../../marketplace-pricer/public/';

/** The details an appliance starts with in Marketplace Pricer when you replace it and sell the old one. */
export function sellDetails(a, now) {
  const model = [a.brand, a.model].filter(Boolean).join(' ');
  const years = a.installed ? Math.max(0, Math.round((daysBetween(a.installed, now) / 365.25) * 10) / 10) : null;
  return {
    name: model && !a.name.toLowerCase().includes(model.toLowerCase()) ? `${model} ${a.name.toLowerCase()}` : a.name,
    category: 'home', condition: 'good', years,
    description: [model ? `Model: ${model}.` : '', a.filter ? `Takes ${a.filter}.` : ''].filter(Boolean).join(' '),
    from: 'Home Maintenance Calendar',
  };
}

const featureEmoji = key => featureOf(key)?.emoji || '🔧';

/** "Under warranty for 8 months" / "Warranty ended 2 months ago". */
export function warrantyText(a, now) {
  if (!a.warrantyUntil) return null;
  const n = daysBetween(now, a.warrantyUntil);
  if (n < 0) return { cls: 'ended', text: `Warranty ended ${describeDue(a.warrantyUntil, now).replace(' late', ' ago')}` };
  return { cls: n <= 90 ? 'soon' : 'ok', text: n === 0 ? 'Warranty ends today' : `Under warranty, ends ${describeDue(a.warrantyUntil, now)}` };
}

/** "8 years old" from the install date. */
function ageText(a, now) {
  if (!a.installed) return null;
  const months = Math.floor(daysBetween(a.installed, now) / 30.44);
  if (months < 0) return null;
  if (months < 12) return months <= 1 ? 'New' : `${months} months old`;
  return `${Math.floor(months / 12)} year${months >= 24 ? 's' : ''} old`;
}

/** One line of what an appliance is: "Carrier 59SC5 · filter 16x25x1". */
export function applianceLine(a) {
  return [[a.brand, a.model].filter(Boolean).join(' '), a.filter ? `filter ${a.filter}` : null].filter(Boolean).join(' · ');
}

// ---------- Appliances ----------

export function appliances() {
  const s = store.state;
  const now = today();
  const list = [...s.appliances].sort((a, b) => (featureOf(a.feature)?.group || 'z').localeCompare(featureOf(b.feature)?.group || 'z') || a.name.localeCompare(b.name));
  const missing = FEATURES.filter(f => s.home.features.includes(f.key) && f.group !== 'general' && !s.appliances.some(a => a.feature === f.key));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Appliances'), h('p', { class: 'muted' }, 'Model numbers, filter sizes and warranties, so they’re at hand when you shop or call for service.')),
      h('div', { class: 'row-actions' }, button('Add an appliance', { kind: 'primary', ico: 'plus', onclick: () => applianceDialog(null) }))),
    list.length ? h('div', { class: 'app-grid' }, list.map(a => {
      const w = warrantyText(a, now);
      const tasks = s.tasks.filter(t => t.feature && t.feature === a.feature);
      return h('article', { class: 'card app-card' },
        h('div', { class: 'app-head' },
          h('span', { class: 'app-emoji', 'aria-hidden': 'true' }, featureEmoji(a.feature)),
          h('div', { class: 'grow' }, h('h2', null, a.name), h('p', { class: 'muted small' }, [[a.brand, a.model].filter(Boolean).join(' '), ageText(a, now)].filter(Boolean).join(' · ') || 'No model saved yet')),
          h('a', { class: 'icon-btn sm', href: sellLink(MARKET_URL, sellDetails(a, now)), target: '_blank', rel: 'noopener', title: 'Replacing it? Sell the old one in Marketplace Pricer', 'aria-label': `Sell ${a.name} in Marketplace Pricer` }, icon('tag')),
          h('button', { type: 'button', class: 'icon-btn sm', title: 'Edit', 'aria-label': `Edit ${a.name}`, onclick: () => applianceDialog(a) }, icon('edit'))),
        h('dl', { class: 'facts' },
          a.filter ? [h('dt', null, 'Filter or part'), h('dd', null, a.filter)] : null,
          a.serial ? [h('dt', null, 'Serial'), h('dd', { class: 'num' }, a.serial)] : null,
          a.installed ? [h('dt', null, 'Installed'), h('dd', null, shortDate(a.installed, now))] : null),
        w ? h('p', { class: `warranty ${w.cls}` }, icon(w.cls === 'ended' ? 'ban' : 'check'), w.text, h('span', { class: 'muted' }, ` (${shortDate(a.warrantyUntil, now)})`)) : null,
        a.notes ? h('p', { class: 'muted small notes' }, a.notes) : null,
        tasks.length ? h('p', { class: 'small app-tasks' }, icon('repeat'), tasks.map((t, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'name-link', onclick: () => taskDialog(t) }, t.title)])) : null);
    })) : h('div', { class: 'card empty' }, h('h2', null, 'No appliances yet'), h('p', null, 'Save the model and filter size once and they show up on the tasks that need them.')),
    missing.length ? h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('plus'), 'From your home')),
      h('p', { class: 'muted small pad-x' }, 'Things you ticked on My home that don’t have details yet.'),
      h('div', { class: 'chips' }, missing.map(f => h('button', { type: 'button', class: 'chip', onclick: () => applianceDialog(null, { feature: f.key, name: f.label }) },
        h('span', { 'aria-hidden': 'true' }, f.emoji), f.label)))) : null);
}

// ---------- Up next cards ----------

export function spendingCard() {
  const s = store.state;
  const now = today();
  const year = Number(now.slice(0, 4));
  const sp = spending(s, year);
  const last = sp.byYear[String(year - 1)] || 0;
  const groups = Object.entries(sp.byGroup).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const any = costLog(s).length > 0 || projectCostLog(s).length > 0;
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('wallet'), 'Spent on upkeep')),
    any ? [
      h('div', { class: 'spend-top' },
        h('div', null, h('span', { class: 'label' }, String(year)), h('span', { class: 'stat-val num' }, money(sp.year))),
        h('div', null, h('span', { class: 'label' }, String(year - 1)), h('span', { class: 'stat-val num muted' }, money(last)))),
      groups.length ? h('ul', { class: 'mini-rows' }, groups.map(([g, v]) => h('li', null,
        h('span', { 'aria-hidden': 'true' }, GROUPS[g]?.emoji || '📝'), h('span', { class: 'grow' }, GROUPS[g]?.label || 'Other'), h('span', { class: 'num strong' }, money(v))))) : null,
      h('div', { class: 'row-actions pad' }, button('Cost log (CSV)', { kind: 'small', ico: 'table', onclick: () => { downloadFile(`home-maintenance-costs-${now}.csv`, costCSV(s), 'text/csv'); toast('Cost log downloaded'); } })),
    ] : h('p', { class: 'muted small' }, 'Add what a job cost when you mark it done (a filter, a service call) and the yearly totals show here.'));
}

export function warrantyCard() {
  const now = today();
  const soon = store.state.appliances.filter(a => a.warrantyUntil && daysBetween(now, a.warrantyUntil) <= 120 && daysBetween(now, a.warrantyUntil) >= -30)
    .sort((a, b) => a.warrantyUntil.localeCompare(b.warrantyUntil));
  if (!soon.length) return null;
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('alert'), 'Warranties ending')),
    h('ul', { class: 'mini-rows' }, soon.map(a => {
      const w = warrantyText(a, now);
      return h('li', null, h('span', { 'aria-hidden': 'true' }, featureEmoji(a.feature)),
        h('span', { class: 'grow' }, h('button', { type: 'button', class: 'name-link', onclick: () => applianceDialog(a) }, a.name), h('span', { class: `block small warranty-text ${w.cls}` }, w.text)),
        h('span', { class: 'muted small num' }, shortDate(a.warrantyUntil, now)));
    })),
    h('p', { class: 'muted small' }, 'Get anything that isn’t working right looked at while it’s still covered.'));
}

// ---------- Printable checklist ----------

const RANGES = { '3': '3 months', '12': '12 months', all: 'Every task' };

export function printView(arg) {
  const s = store.state;
  const now = today();
  const range = RANGES[arg] ? arg : '3';
  const active = s.tasks.filter(t => !t.paused);
  const detail = t => appliancesFor(s, t).map(applianceLine).filter(Boolean).join('; ');

  let body;
  if (range === 'all') {
    const groups = Object.entries(GROUPS).map(([k, g]) => ({ g, list: active.filter(t => t.group === k).sort((a, b) => a.title.localeCompare(b.title)) })).filter(x => x.list.length);
    body = groups.map(({ g, list }) => h('section', { class: 'print-sec' },
      h('h2', null, h('span', { 'aria-hidden': 'true' }, g.emoji), g.label),
      printTable(list.map(t => ({ t, when: describeEvery(t), extra: detail(t) })), 'How often')));
  } else {
    const end = addDays(addMonths(now, Number(range)), -1);
    const items = active.flatMap(t => {
      const dates = t.nextDue < now ? [now, ...occurrences(t, end).filter(d => d > now)] : occurrences(t, end);
      return dates.map(d => ({ t, d, late: t.nextDue < now && d === now }));
    }).sort((a, b) => a.d.localeCompare(b.d) || a.t.title.localeCompare(b.t.title));
    const months = new Map();
    for (const it of items) {
      const k = it.d.slice(0, 7);
      if (!months.has(k)) months.set(k, []);
      months.get(k).push(it);
    }
    body = [...months.entries()].map(([k, list]) => h('section', { class: 'print-sec' },
      h('h2', null, `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`, h('span', { class: 'muted small' }, ` · ${plural(list.length, 'job')}, about ${describeMinutes(list.reduce((n, x) => n + x.t.minutes, 0)) || '–'}`)),
      printTable(list.map(x => ({ t: x.t, when: `${shortDate(x.d, now)}${x.late ? ' (late)' : ''}`, extra: detail(x.t) })), 'When')));
  }

  return h('div', { class: 'stack print-page' },
    h('div', { class: 'page-head no-print' },
      h('div', null, h('h1', null, 'Printable checklist'), h('p', { class: 'muted' }, 'Tick jobs off on paper and write in the date and cost. Your filter sizes and models are on it too.')),
      h('div', { class: 'row-actions' },
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'What to print' }, Object.entries(RANGES).map(([k, label]) => h('a', {
          href: `#/print/${k}`, role: 'radio', 'aria-checked': String(k === range), class: k === range ? 'on' : '',
        }, label))),
        button('Print', { kind: 'primary', ico: 'file', onclick: () => print() }))),
    h('div', { class: 'card print-sheet' },
      h('header', { class: 'print-title' },
        h('h1', null, 'Home maintenance checklist'),
        h('p', { class: 'muted' }, range === 'all' ? `Every task · printed ${shortDate(now, '')}` : `${RANGES[range]} from ${shortDate(now, '')}`)),
      body.length ? body : h('p', { class: 'muted' }, 'Nothing to print yet. Set up your home first.')));
}

function printTable(rows, whenLabel) {
  return h('table', { class: 'print-table' },
    h('thead', null, h('tr', null, h('th', { class: 'c-box' }, h('span', { class: 'sr' }, 'Done')), h('th', null, 'Job'), h('th', { class: 'c-when' }, whenLabel), h('th', { class: 'c-fill' }, 'Done on'), h('th', { class: 'c-fill' }, 'Cost'))),
    h('tbody', null, rows.map(({ t, when, extra }) => h('tr', null,
      h('td', { class: 'c-box' }, h('span', { class: 'box', 'aria-hidden': 'true' })),
      h('td', null, h('strong', null, t.title), t.pro ? h('span', { class: 'tag pro' }, 'Pro') : null,
        h('span', { class: 'block small muted' }, [t.minutes ? `~${describeMinutes(t.minutes)}` : null, extra || null].filter(Boolean).join(' · '))),
      h('td', { class: 'c-when small' }, when),
      h('td', { class: 'c-fill' }), h('td', { class: 'c-fill' })))));
}

