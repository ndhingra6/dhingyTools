// Pages: the month overview, the transaction list and the budgets page.
import { store, today, money, go, rerender, summary, subscriptions, syncSubscriptions, syncLinks } from './ctx.js';
import { SOURCES, sourceOf, readSource, sourceCurrency, SINCE_CHOICES, sinceChoice } from './links.js';
import { h, icon, button, plural, toast, catBadge } from './ui.js';
import { history, shiftMonth, totalBudget, recurringMonthly, averageSpend, yearSummary, changesVsLastMonth } from './budget.js';
import { forecast } from './goals.js';
import { subsMonthly, SUBS_URL } from './subs.js';
import { readMealPlan, mealPlanMonth, MEALS_URL } from './meals.js';
import { fmtDate, fmtMonth, daysBetween, monthKey } from './dates.js';
import { txnDialog, categoryDialog, recurringDialog, goalDialog, goalMoveDialog } from './forms.js';
import { importDialog } from './import.js';

const settings = () => store.state.settings;
const ymOk = v => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v || '') ? v : null);
const monthName = ym => { const [y, m] = ym.split('-').map(Number); return fmtMonth(y, m); };
const shortMonth = ym => new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1, 1));
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const dayText = day => (day >= 29 ? `on the ${ordinal(day)} (or the month's last day)` : `on the ${ordinal(day)}`);

export function addTxn(defaults) { txnDialog(null, defaults); }

function cardHead(title, ico, ...extra) {
  return h('div', { class: 'card-head' }, h('h2', null, ico ? icon(ico) : null, title), h('span', { class: 'spacer' }), extra);
}

/** ‹ December 2026 › with a "This month" link when looking elsewhere. */
function monthSwitch(ym, path) {
  const cur = monthKey(today());
  const link = m => `#/${path}${m === cur ? '' : `?m=${m}`}`;
  return h('div', { class: 'month-switch' },
    h('a', { class: 'icon-btn bordered', href: link(shiftMonth(ym, -1)), 'aria-label': 'Previous month', title: 'Previous month' }, icon('left')),
    h('h1', { class: 'month-title' }, monthName(ym)),
    h('a', { class: 'icon-btn bordered', href: link(shiftMonth(ym, 1)), 'aria-label': 'Next month', title: 'Next month' }, icon('right')),
    ym !== cur ? h('a', { class: 'btn small ghost', href: link(cur) }, 'This month') : null);
}

function stat(label, value, sub, cls = '') {
  return h('div', { class: `stat ${cls}`.trim() },
    h('span', { class: 'label' }, label), h('span', { class: 'stat-val num' }, value), sub ? h('span', { class: 'muted small' }, sub) : null);
}

// ---------- Welcome ----------

function welcome() {
  const t = today();
  return h('section', { class: 'card welcome' },
    h('span', { class: 'welcome-art' }, icon('piggy')),
    h('h1', null, 'Give every dollar a job'),
    h('p', { class: 'lead' }, 'Set a monthly budget for each kind of spending, note what you spend (or import it from your bank), and always know what’s left.'),
    h('ul', { class: 'welcome-list' },
      h('li', null, icon('target'), 'Budgets by category, with bars that warn you before you go over'),
      h('li', null, icon('clock'), 'What you can spend a day for the rest of the month'),
      h('li', null, icon('repeat'), 'Rent, pay and bills that add themselves each month'),
      h('li', null, icon('file'), 'Import a CSV statement; categories are guessed for you')),
    h('div', { class: 'row-actions center' },
      h('a', { class: 'btn primary', href: '#/budgets' }, icon('target'), h('span', null, 'Set my budgets')),
      button('Import a statement', { ico: 'upload', onclick: () => importDialog() }),
      button('Add spending', { ico: 'plus', onclick: () => addTxn() })),
    h('button', { type: 'button', class: 'linkish small', onclick: () => { store.loadSample(t); toast('Sample budget loaded. Delete it any time in Settings.'); } }, 'Or try it with a sample budget'));
}

// ---------- Overview ----------

let showTable = false;

export function overview(params) {
  const t = today();
  if (store.isEmpty()) return welcome();
  const ym = ymOk(params.m) || monthKey(t);
  const cur = monthKey(t);
  const s = summary(ym);
  const overRows = s.rows.filter(r => r.level === 'over');
  const budgetedRows = s.rows.filter(r => r.available != null);

  let heroSub;
  if (!budgetedRows.length) heroSub = h('p', { class: 'muted small' }, 'Set a budget for a category or two to see what’s left to spend. ', h('a', { href: '#/budgets' }, 'Set budgets'));
  else if (ym === cur) heroSub = h('p', { class: 'per-day' }, s.perDay > 0
    ? [h('strong', { class: 'num' }, money(s.perDay)), ` a day for the next ${plural(s.days, 'day')}`]
    : 'Nothing left in your budgets this month.');
  else if (ym > cur) heroSub = h('p', { class: 'muted small' }, 'Budgets for a month that hasn’t started yet, less the bills that are already set to come.');
  else heroSub = h('p', { class: 'muted small' }, s.over ? `Overspent by ${money(s.over)} in total across categories.` : 'This month stayed within budget.');

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, monthSwitch(ym, ''),
      h('div', { class: 'row-actions' },
        button('Import statement', { kind: 'small ghost', ico: 'upload', onclick: () => importDialog() }),
        button('Add income', { kind: 'small', ico: 'in', onclick: () => addTxn({ kind: 'income', date: ym === cur ? t : `${ym}-01` }) }))),

    h('section', { class: 'card hero', 'aria-label': 'This month' },
      h('div', { class: 'hero-main' },
        h('span', { class: 'label' }, ym < cur ? 'Left in your budgets' : 'Left to spend'),
        h('div', { class: 'hero-fig' }, h('span', { class: `hero-num num${s.left <= 0 && budgetedRows.length ? ' zero' : ''}` }, money(s.left, { round: s.left >= 1000 }))),
        budgetedRows.length ? h('div', { class: 'hero-year' }, 'of ', h('strong', { class: 'num' }, money(s.budgeted)), ' budgeted') : null,
        heroSub,
        s.billsUpcoming ? h('p', { class: 'muted small' }, `Already set aside for ${plural(s.upcoming.filter(u => u.kind === 'expense').length, 'bill')} still to come: ${money(s.billsUpcoming)}.`) : null),
      h('div', { class: 'perf', 'aria-hidden': 'true' }),
      h('div', { class: 'stats' },
        stat('Income', money(s.income), s.incomeUpcoming ? `+ ${money(s.incomeUpcoming)} still to come` : (s.income ? null : 'None yet'), 'in'),
        stat('Spent', money(s.spent), s.unbudgeted ? `${money(s.unbudgeted)} with no budget` : `${plural(s.count, 'transaction')}`, 'out'),
        s.income
          ? stat(s.net >= 0 ? 'Saved' : 'Spent more than earned', money(Math.abs(s.net)), s.net >= 0 ? `${Math.round(s.net / s.income * 100)}% of income${s.goalMoves > 0 ? `; ${money(s.goalMoves)} put into goals` : ''}` : 'Income minus spending', s.net >= 0 ? 'saved' : 'over')
          : stat('Saved', '—', 'Add this month’s income to see it', ''))),

    overRows.length ? h('section', { class: 'card over-block', 'aria-label': 'Over budget' },
      h('div', { class: 'over-head' }, h('span', { class: 'alerts-ico' }, icon('alert')),
        h('div', null,
          h('h2', null, overRows.length === 1 ? `${overRows[0].cat.name} is over budget` : `${overRows.length} categories are over budget`),
          h('p', { class: 'muted small' }, overRows.map(r => `${r.cat.name}: over by ${money(-r.left)}`).join(' · '),
            '. Move money from a category with some left, or raise the budget.')))) : null,

    h('div', { class: 'cols' },
      budgetsCard(s, ym),
      h('div', { class: 'stack' },
        changesCard(ym, t),
        store.state.goals.length ? goalsCard(t) : null,
        trendCard(ym),
        s.upcoming.length ? upcomingCard(s, t) : null,
        recentCard(ym))));
}

/** One bar per category: spent, bills still to come, and what's left. */
function budgetsCard(s, ym) {
  const rows = s.rows;
  return h('section', { class: 'card' },
    cardHead('Budgets', 'target', h('a', { class: 'btn small ghost', href: '#/budgets' }, icon('edit'), h('span', null, 'Edit'))),
    rows.length ? h('ul', { class: 'meters' }, rows.map(r => meter(r, ym))) : h('p', { class: 'muted pad' }, 'No spending yet this month.'),
    s.uncategorised ? h('p', { class: 'loose' }, icon('tag'), h('span', null, `${money(s.uncategorised)} of spending has no category. `,
      h('a', { href: `#/transactions?m=${ym}&cat=none` }, 'Sort it'))) : null,
    rows.some(r => r.upcoming) ? h('p', { class: 'legend small muted' },
      h('span', { class: 'key spent' }), 'Spent', h('span', { class: 'key coming' }), 'Bills still to come') : null);
}

function meter(r, ym) {
  const { cat, spent, upcoming: coming, available, left } = r;
  const has = available != null;
  const scale = has ? Math.max(available, spent + coming, 0.01) : 1;
  const pct = v => `${Math.max(0, Math.min(100, v / scale * 100))}%`;
  let note;
  if (!has) note = h('span', { class: 'muted' }, 'No budget');
  else if (r.level === 'over') note = h('span', { class: 'meter-state over' }, icon('alert'), `Over by ${money(-left)}`);
  else if (left === 0) note = h('span', { class: 'meter-state full' }, icon('check'), 'All used');
  else note = h('span', { class: `meter-state ${r.level}` }, r.level === 'near' ? icon('alert') : null, `${money(left)} left`);
  return h('li', { class: `meter lv-${has && left === 0 ? 'full' : r.level}` },
    h('a', { class: 'meter-top', href: `#/transactions?m=${ym}&cat=${encodeURIComponent(cat.id)}`, title: `See ${cat.name} transactions` },
      catBadge(cat, 'sm'),
      h('span', { class: 'meter-name' }, cat.name,
        r.rollover ? h('span', { class: `tag ${r.rollover < 0 ? 'warn' : 'share'}`, title: 'Carried over from earlier months' }, icon('repeat'), `${r.rollover > 0 ? '+' : '−'}${money(Math.abs(r.rollover))}`) : null),
      h('span', { class: 'meter-amt num' }, money(spent), has ? h('span', { class: 'muted' }, ` of ${money(available)}`) : null)),
    has ? h('div', { class: 'meter-track', role: 'img', 'aria-label': `${cat.name}: ${money(spent)} spent${coming ? `, ${money(coming)} in bills to come` : ''}, of ${money(available)}` },
      h('span', { class: 'meter-fill', style: { width: pct(Math.min(spent, scale)) } }),
      coming ? h('span', { class: 'meter-coming', style: { width: pct(coming) } }) : null) : null,
    h('div', { class: 'meter-foot small' }, note,
      coming ? h('span', { class: 'muted' }, `${money(coming)} to come`) : null));
}

/** Last 6 months: spending and income side by side. */
function trendCard(ym) {
  const data = history(store.state.txns, ym, 6);
  const max = Math.max(1, ...data.flatMap(d => [d.income, d.spent]));
  const avgSpent = data.filter(d => d.spent || d.income);
  const avg = avgSpent.length ? avgSpent.reduce((a, d) => a + d.spent, 0) / avgSpent.length : 0;
  return h('section', { class: 'card' },
    cardHead('Last 6 months', 'chart',
      h('button', { type: 'button', class: 'btn small ghost', 'aria-pressed': String(showTable), onclick: () => { showTable = !showTable; rerender(); } },
        icon(showTable ? 'chart' : 'table'), h('span', null, showTable ? 'Chart' : 'Table'))),
    showTable
      ? h('table', { class: 'trend-table num' },
        h('thead', null, h('tr', null, h('th', null, 'Month'), h('th', null, 'Income'), h('th', null, 'Spent'), h('th', null, 'Saved'))),
        h('tbody', null, data.map(d => h('tr', { class: d.ym === ym ? 'on' : '' },
          h('th', null, monthName(d.ym)), h('td', null, money(d.income)), h('td', null, money(d.spent)), h('td', null, money(d.income - d.spent))))))
      : h('div', { class: 'trend' },
        h('div', { class: 'trend-legend small' }, h('span', null, h('span', { class: 'key s-spent' }), 'Spent'), h('span', null, h('span', { class: 'key s-income' }), 'Income')),
        h('div', { class: 'trend-plot', role: 'img', 'aria-label': `Income and spending for the last 6 months. ${data.map(d => `${monthName(d.ym)}: income ${money(d.income)}, spent ${money(d.spent)}`).join('; ')}.` },
          data.map(d => h('a', { class: `trend-col${d.ym === ym ? ' on' : ''}`, href: `#/${d.ym === monthKey(today()) ? '' : `?m=${d.ym}`}` },
            h('span', { class: 'trend-bars' },
              h('span', { class: 'tbar s-spent', style: { height: `${d.spent / max * 100}%` } }),
              h('span', { class: 'tbar s-income', style: { height: `${d.income / max * 100}%` } })),
            h('span', { class: 'trend-tip', role: 'tooltip' }, h('strong', null, monthName(d.ym)),
              h('span', null, h('span', { class: 'key s-spent' }), `Spent ${money(d.spent)}`),
              h('span', null, h('span', { class: 'key s-income' }), `Income ${money(d.income)}`)),
            h('span', { class: 'trend-label' }, shortMonth(d.ym)))))),
    avg ? h('div', { class: 'card-foot' }, h('span', null, 'Average spent a month'), h('strong', { class: 'num' }, money(avg))) : null);
}

function upcomingCard(s, t) {
  return h('section', { class: 'card' },
    cardHead('Still to come this month', 'calendar'),
    h('ul', { class: 'txn-rows' }, s.upcoming.map(u => h('li', { class: `txn ${u.kind}` },
      catBadge(store.category(u.categoryId), 'sm'),
      h('span', { class: 'txn-main' },
        u.item.subscription
          ? h('a', { class: 'name-link', href: SUBS_URL, title: 'From Subscription Tracker' }, u.item.name)
          : h('button', { type: 'button', class: 'name-link', onclick: () => recurringDialog(u.item) }, u.item.name),
        h('span', { class: 'muted small' }, `${fmtDate(u.date, t)} · in ${plural(daysBetween(t, u.date), 'day')}${u.item.subscription ? ' · Subscription' : ''}`)),
      h('span', { class: 'txn-amt num' }, `${u.kind === 'income' ? '+' : ''}${money(u.amount)}`)))),
    h('a', { class: 'more-link', href: '#/budgets' }, 'Recurring items', icon('right')));
}

function recentCard(ym) {
  const t = today();
  const list = store.state.txns.filter(x => x.date.startsWith(ym)).sort(byNewest).slice(0, 6);
  return h('section', { class: 'card' },
    cardHead('Latest', 'list'),
    list.length ? h('ul', { class: 'txn-rows' }, list.map(x => txnRow(x, t))) : h('p', { class: 'muted pad' }, 'Nothing added this month yet.'),
    h('a', { class: 'more-link', href: `#/transactions${ym === monthKey(t) ? '' : `?m=${ym}`}` }, 'All transactions', icon('right')));
}

const byNewest = (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

function txnRow(x, t, { showDate = true } = {}) {
  const cat = store.category(x.categoryId);
  return h('li', { class: `txn ${x.kind}` },
    catBadge(cat, 'sm'),
    h('span', { class: 'txn-main' },
      h('button', { type: 'button', class: 'name-link', onclick: () => txnDialog(x) }, x.note || x.desc || cat?.name || 'Transaction'),
      h('span', { class: 'muted small' }, [showDate ? fmtDate(x.date, t) : null, cat ? cat.name : 'No category', x.recurringId ? 'Recurring' : null, x.linkSrc ? sourceOf(x.linkSrc)?.name : null].filter(Boolean).join(' · '))),
    h('span', { class: 'txn-amt num' }, `${x.kind === 'income' ? '+' : ''}${money(x.amount)}`));
}

// ---------- Transactions ----------

let query = '';

export function transactions(params) {
  const t = today();
  const ym = ymOk(params.m) || monthKey(t);
  const catFilter = params.cat || '';
  const kindFilter = params.kind || '';
  const q = query.trim().toLowerCase();
  const all = store.state.txns.filter(x => x.date.startsWith(ym));
  const list = all.filter(x => (!catFilter || (catFilter === 'none' ? !store.category(x.categoryId) : x.categoryId === catFilter))
    && (!kindFilter || x.kind === kindFilter)
    && (!q || `${x.note} ${x.desc} ${store.category(x.categoryId)?.name || ''} ${x.amount}`.toLowerCase().includes(q)))
    .sort(byNewest);
  const sum = k => list.filter(x => x.kind === k).reduce((a, x) => a + x.amount, 0);
  const setParam = (k, v) => {
    const p = new URLSearchParams({ ...(ym !== monthKey(t) ? { m: ym } : {}), ...(catFilter ? { cat: catFilter } : {}), ...(kindFilter ? { kind: kindFilter } : {}) });
    if (v) p.set(k, v); else p.delete(k);
    go(`/transactions${p.toString() ? `?${p}` : ''}`);
  };

  const groups = [];
  for (const x of list) {
    const g = groups.at(-1);
    if (g && g.date === x.date) g.items.push(x); else groups.push({ date: x.date, items: [x] });
  }
  const cats = store.state.categories;

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, monthSwitch(ym, 'transactions'),
      h('div', { class: 'row-actions' },
        button('Import statement', { kind: 'small ghost', ico: 'upload', onclick: () => importDialog() }),
        button('Add', { kind: 'small primary', ico: 'plus', onclick: () => addTxn({ date: ym === monthKey(t) ? t : `${ym}-01` }) }))),
    h('div', { class: 'toolbar' },
      h('label', { class: 'search' }, icon('search'), h('span', { class: 'sr' }, 'Search'),
        h('input', { type: 'search', placeholder: 'Search notes and amounts', value: query, 'data-key': 'search', oninput: e => { query = e.target.value; rerender(); } })),
      h('div', { class: 'row-actions' },
        h('label', { class: 'inline-select' }, h('span', { class: 'sr' }, 'Category'),
          h('select', { onchange: e => setParam('cat', e.target.value) },
            h('option', { value: '' }, 'All categories'),
            cats.map(c => h('option', { value: c.id, selected: c.id === catFilter }, `${c.emoji} ${c.name}`)),
            h('option', { value: 'none', selected: catFilter === 'none' }, 'No category'))),
        h('label', { class: 'inline-select' }, h('span', { class: 'sr' }, 'Type'),
          h('select', { onchange: e => setParam('kind', e.target.value) },
            h('option', { value: '' }, 'Spending and income'),
            h('option', { value: 'expense', selected: kindFilter === 'expense' }, 'Spending only'),
            h('option', { value: 'income', selected: kindFilter === 'income' }, 'Income only'))))),
    list.length
      ? h('section', { class: 'card' },
        groups.map(g => h('section', { class: 'day-group' },
          h('h4', { class: 'day-head' }, h('span', null, fmtDate(g.date, t)),
            h('span', { class: 'muted' }, g.items.length > 1 ? money(g.items.reduce((a, x) => a + (x.kind === 'income' ? 0 : x.amount), 0)) : '')),
          h('ul', { class: 'txn-rows' }, g.items.map(x => txnRow(x, t, { showDate: false }))))),
        h('div', { class: 'card-foot' },
          h('span', null, plural(list.length, 'transaction'), list.length !== all.length ? ` (of ${all.length})` : ''),
          h('span', { class: 'foot-sums num' },
            sum('income') ? h('span', null, 'In ', h('strong', null, money(sum('income')))) : null,
            h('span', null, 'Out ', h('strong', null, money(sum('expense')))))))
      : h('div', { class: 'card empty' },
        h('p', null, all.length ? 'Nothing matches.' : `Nothing added for ${monthName(ym)} yet.`),
        all.length ? button('Clear filters', { kind: 'small', onclick: () => { query = ''; go(`/transactions${ym !== monthKey(t) ? `?m=${ym}` : ''}`); } })
          : button('Add spending or income', { kind: 'small primary', ico: 'plus', onclick: () => addTxn({ date: ym === monthKey(t) ? t : `${ym}-01` }) })));
}

// ---------- Budgets ----------

export function budgets() {
  const t = today();
  const ym = monthKey(t);
  const { categories, recurring, txns } = store.state;
  const expense = categories.filter(c => c.kind === 'expense');
  const income = categories.filter(c => c.kind === 'income');
  const total = totalBudget(categories);
  const regular = recurringMonthly(recurring, t);
  const lastMonthIncome = history(txns, shiftMonth(ym, -1), 1)[0].income;
  const expected = regular.income || lastMonthIncome;
  const unassigned = expected - total;

  const budgetInput = c => {
    const avg = averageSpend(txns, c.id, ym);
    return h('div', { class: 'budget-in' },
      h('label', { class: 'money-in sm' }, h('span', { class: 'cur' }, moneySymbol()), h('span', { class: 'sr' }, `Monthly budget for ${c.name}`),
        h('input', { type: 'text', inputmode: 'decimal', placeholder: 'No budget', value: c.budget ?? '', 'data-key': `budget-${c.id}`,
          onchange: e => {
            const v = e.target.value.trim();
            store.saveCategory({ ...c, budget: v === '' ? null : v }, t);
          } })),
      avg ? h('button', { type: 'button', class: 'linkish small', title: 'Your average over the last 3 months. Click to use it.', onclick: () => store.saveCategory({ ...c, budget: Math.ceil(avg) }, t) }, `avg ${money(avg, { round: true })}`) : null);
  };

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Budgets'), h('p', { class: 'muted' }, 'How much you plan to spend in each category every month.'))),

    h('section', { class: 'card plan' },
      h('div', { class: 'plan-figs' },
        stat('Budgeted a month', money(total), `${plural(expense.filter(c => c.budget != null).length, 'category', 'categories')}`),
        stat(regular.income ? 'Regular income' : 'Income last month', money(expected), regular.income ? 'From your recurring income' : 'Add your pay below as a recurring item', 'in'),
        stat(unassigned >= 0 ? 'Not budgeted yet' : 'Budgeted beyond income', money(Math.abs(unassigned)), unassigned >= 0 ? 'Left over to save, or to give a job' : 'Your budgets add up to more than you earn', unassigned >= 0 ? 'saved' : 'over')),
      expected ? h('div', { class: 'plan-bar', role: 'img', 'aria-label': `${money(total)} budgeted of ${money(expected)} income` },
        h('span', { class: `plan-fill${unassigned < 0 ? ' over' : ''}`, style: { width: `${Math.min(100, total / expected * 100)}%` } })) : null),

    h('div', { class: 'cols' },
      h('section', { class: 'card' },
        cardHead('Spending categories', 'target', button('Add category', { kind: 'small', ico: 'plus', onclick: () => categoryDialog(null, 'expense') })),
        h('p', { class: 'muted small pad-x' }, 'Type a monthly amount, or leave it empty for no budget. ', h('strong', null, 'Roll over'), ' carries what’s left (or overspent) into next month, which suits things like travel and gifts.'),
        h('ul', { class: 'cat-rows' }, expense.map((c, i) => h('li', { class: `cat-row${c.archived ? ' archived' : ''}` },
          catBadge(c),
          h('span', { class: 'cat-name' }, h('button', { type: 'button', class: 'name-link', onclick: () => categoryDialog(c) }, c.name),
            c.archived ? h('span', { class: 'muted small' }, 'Hidden') : null),
          budgetInput(c),
          h('label', { class: 'check small roll', title: c.budget == null ? 'Set a budget first' : 'Carry what’s left into next month' },
            h('input', { type: 'checkbox', checked: c.rollover, disabled: c.budget == null, onchange: e => store.saveCategory({ ...c, rollover: e.target.checked }, t) }),
            h('span', null, 'Roll over')),
          h('span', { class: 'move' },
            h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${c.name} up`, disabled: i === 0, onclick: () => store.moveCategory(c.id, -1) }, icon('up2')),
            h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': `Move ${c.name} down`, disabled: i === expense.length - 1, onclick: () => store.moveCategory(c.id, 1) }, icon('down2'))))))),

      h('div', { class: 'stack' },
        subsLinkCard(t),
        mealsLinkCard(t),
        toolsLinkCard(t),
        h('section', { class: 'card' },
          cardHead('Recurring', 'repeat', button('Add', { kind: 'small', ico: 'plus', onclick: () => recurringDialog() })),
          h('p', { class: 'muted small pad-x' }, 'Rent, pay and bills that happen every month. Each one adds itself on its day.'),
          recurring.length ? h('ul', { class: 'txn-rows' }, [...recurring].sort((a, b) => a.day - b.day).map(r => h('li', { class: `txn ${r.kind}${r.end && r.end < t ? ' ended' : ''}` },
            catBadge(store.category(r.categoryId), 'sm'),
            h('span', { class: 'txn-main' },
              h('button', { type: 'button', class: 'name-link', onclick: () => recurringDialog(r) }, r.name),
              h('span', { class: 'muted small' }, [`Every month ${dayText(r.day)}`, r.end ? (r.end < t ? 'ended' : `until ${fmtDate(r.end, t)}`) : null].filter(Boolean).join(' · '))),
            h('span', { class: 'txn-amt num' }, `${r.kind === 'income' ? '+' : ''}${money(r.amount)}`))))
            : h('p', { class: 'muted pad' }, 'Nothing yet. Add your pay and rent to get started.'),
          recurring.length ? h('div', { class: 'card-foot' }, h('span', null, 'A month'),
            h('span', { class: 'foot-sums num' }, regular.income ? h('span', null, 'In ', h('strong', null, money(regular.income))) : null,
              h('span', null, 'Out ', h('strong', null, money(regular.expense))))) : null),
        h('section', { class: 'card' },
          cardHead('Income categories', 'in', button('Add', { kind: 'small', ico: 'plus', onclick: () => categoryDialog(null, 'income') })),
          h('ul', { class: 'cat-rows simple' }, income.map(c => h('li', { class: 'cat-row' }, catBadge(c),
            h('span', { class: 'cat-name' }, h('button', { type: 'button', class: 'name-link', onclick: () => categoryDialog(c) }, c.name)))))))));
}

function moneySymbol() {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: settings().currency }).formatToParts(0).find(p => p.type === 'currency')?.value || '$';
  } catch { return '$'; }
}


// ---------- Subscription Tracker link ----------

function subsLinkCard(t) {
  const link = store.state.subLink;
  const subs = subscriptions();
  const cats = store.state.categories.filter(c => c.kind === 'expense');
  if (!subs) {
    return h('section', { class: 'card link-card' },
      cardHead('Subscription Tracker', 'repeat'),
      h('p', { class: 'muted small' }, 'Keep your subscriptions in ', h('a', { href: SUBS_URL, target: '_blank', rel: 'noopener' }, 'Subscription Tracker'),
        ' and they can count in your budget here automatically. It needs to be open in this same browser; nothing has been added there yet.'));
  }
  const { count, monthly } = subsMonthly(subs, t);
  const counted = store.state.txns.filter(x => x.subId && x.date.startsWith(monthKey(t)));
  return h('section', { class: `card link-card${link.on ? ' on' : ''}` },
    cardHead('Subscription Tracker', 'repeat', h('a', { class: 'btn small ghost', href: SUBS_URL, target: '_blank', rel: 'noopener' }, h('span', null, 'Open'), icon('external', 'ext'))),
    h('p', { class: 'small' }, `${plural(count, 'subscription')} charging, about ${money(monthly)} a month.`),
    h('label', { class: 'check link-toggle' },
      h('input', { type: 'checkbox', checked: link.on, onchange: e => {
        store.setSubLink({ on: e.target.checked }, t);
        const n = e.target.checked ? syncSubscriptions(t) : 0;
        toast(e.target.checked ? `Subscriptions now count in your budget${n ? `; ${plural(n, 'charge')} from this month added` : ''}` : 'Subscriptions are no longer added. Charges already added stay.');
      } }),
      h('span', null, h('strong', null, 'Count them in my budget'), h('br'),
        h('span', { class: 'muted small' }, 'Each charge is added as spending on its day, starting this month, and charges still to come are set aside.'))),
    link.on ? field2('Add them to', h('select', { onchange: e => store.setSubLink({ categoryId: e.target.value }, t) },
      cats.map(c => h('option', { value: c.id, selected: c.id === link.categoryId }, `${c.emoji}  ${c.name}`)))) : null,
    link.on ? h('p', { class: 'muted small' }, counted.length ? `${plural(counted.length, 'charge')} added this month so far.` : 'No charges this month so far.',
      store.state.recurring.some(r => subs.some(sb => sb.name.toLowerCase() === r.name.toLowerCase())) ? ' A recurring item here has the same name as a subscription; delete one so it isn’t counted twice.' : '') : null);
}
// ---------- Meal Planner link ----------

function mealsLinkCard(t) {
  const plan = readMealPlan();
  const open = h('a', { class: 'btn small ghost', href: MEALS_URL, target: '_blank', rel: 'noopener' }, h('span', null, 'Open'), icon('external', 'ext'));
  const ym = monthKey(t);
  const m = plan ? mealPlanMonth(plan, ym, t) : null;
  if (!m || !m.meals) {
    return h('section', { class: 'card link-card' },
      cardHead('Meal Planner', 'calendar', plan ? open : null),
      h('p', { class: 'muted small' }, 'Plan your meals in ', h('a', { href: MEALS_URL, target: '_blank', rel: 'noopener' }, 'Meal Planner'),
        ' and what they should cost this month shows here, next to your groceries budget. It needs to be used in this same browser.'));
  }
  const groceries = store.state.categories.find(c => c.id === 'groceries' && !c.archived)
    || store.state.categories.find(c => c.kind === 'expense' && !c.archived && /grocer/i.test(c.name));
  const row = groceries ? summary(ym, t).rows.find(r => r.cat.id === groceries.id) : null;
  const spent = row?.spent || 0;
  const budget = row?.available ?? groceries?.budget ?? null;
  const sameCurrency = m.currency === settings().currency;
  return h('section', { class: 'card link-card on' },
    cardHead('Meal Planner', 'calendar', open),
    h('p', { class: 'small' }, `${plural(m.meals, 'meal')} planned this month, about `, h('strong', null, money(m.total)),
      m.toCome ? ` (${money(m.toCome)} of it still to come)` : '', '.',
      m.costed < m.meals ? h('span', { class: 'muted' }, ' Some ingredients have no price there yet, so it may be more.') : null),
    groceries && budget != null && sameCurrency ? h('p', { class: 'small' },
      `${groceries.name}: ${money(spent)} spent of ${money(budget)}. `,
      spent + m.toCome <= budget
        ? h('span', null, 'Buying for the meals still to come leaves about ', h('strong', null, money(budget - spent - m.toCome)), ' for everything else.')
        : h('span', { class: 'tag warn' }, icon('alert'), `The planned meals would go over by about ${money(spent + m.toCome - budget)}`)) : null,
    !sameCurrency ? h('p', { class: 'muted small' }, `Meal Planner uses ${m.currency} and this budget uses ${settings().currency}, so the amounts can’t be compared. Change one of them in Settings.`) : null,
    h('p', { class: 'muted small' }, 'Estimates from the prices in Meal Planner. Nothing is added as spending here; your grocery shops are.'));
}

// ---------- Vehicle Log, Home Maintenance, Gift Planner and Marketplace Pricer ----------

function toolsLinkCard(t) {
  const anyOn = SOURCES.some(src => store.state.links[src.id].on);
  return h('section', { class: `card link-card${anyOn ? ' on' : ''}` },
    cardHead('Your other tools', 'sparkle'),
    h('p', { class: 'muted small' }, 'Costs and sales you log in these tools can count here automatically, so you don’t type them twice. They need to be used in this same browser.'),
    h('ul', { class: 'tool-links' }, SOURCES.map(src => toolLinkRow(src, t))));
}

function toolLinkRow(src, t) {
  const link = store.state.links[src.id];
  const data = readSource(src);
  const open = h('a', { class: 'btn small ghost', href: src.url, target: '_blank', rel: 'noopener' }, h('span', null, 'Open'), icon('external', 'ext'));
  const head = h('div', { class: 'tool-link-head' }, h('strong', null, icon(src.icon), ' ', src.name), h('span', { class: 'spacer' }), open);
  if (!data || !src.count(data)) {
    return h('li', { class: 'tool-link' }, head,
      h('p', { class: 'muted small' }, `Nothing saved in ${src.name} in this browser yet. `, src.blurb));
  }
  const cur = sourceCurrency(src, data);
  const sameCurrency = cur === settings().currency;
  const kind = src.kind;
  const cats = store.state.categories.filter(c => c.kind === kind && !c.archived);
  const counted = store.state.txns.filter(x => x.linkSrc === src.id);
  const thisMonth = counted.filter(x => x.date.startsWith(monthKey(t)));
  const monthTotal = thisMonth.reduce((a, x) => a + x.amount, 0);
  const toggle = h('label', { class: 'check link-toggle' },
    h('input', { type: 'checkbox', checked: link.on, disabled: !sameCurrency && !link.on, onchange: e => {
      const on = e.target.checked;
      const patch = { on };
      if (on && !cats.some(c => c.id === link.categoryId) && cats[0]) patch.categoryId = cats[0].id;
      store.setLink(src.id, patch, t);
      const n = on ? syncLinks(t) : 0;
      toast(on ? `${src.name} now counts in your budget${n ? `; ${plural(n, src.unit[0], src.unit[1])} from this month added` : ''}` : `${src.name} is no longer added. What was already added stays.`);
    } }),
    h('span', null, h('strong', null, kind === 'income' ? 'Count them as income' : 'Count them in my budget'), h('br'),
      h('span', { class: 'muted small' }, src.blurb)));
  return h('li', { class: `tool-link${link.on ? ' on' : ''}` }, head, toggle,
    !sameCurrency ? h('p', { class: 'muted small' }, `${src.name} uses ${cur} and this budget uses ${settings().currency}, so its amounts can’t be added. Change one of them in Settings.`) : null,
    link.on ? h('div', { class: 'grid2' },
      field2(kind === 'income' ? 'Add them to' : 'Add them to', h('select', { onchange: e => store.setLink(src.id, { categoryId: e.target.value }, t) },
        cats.map(c => h('option', { value: c.id, selected: c.id === link.categoryId }, `${c.emoji}  ${c.name}`)))),
      field2('Starting from', h('select', { onchange: e => {
        const choice = SINCE_CHOICES.find(c => c.id === e.target.value);
        store.setLink(src.id, { since: choice.date(t) }, t);
        syncLinks(t);
      } }, SINCE_CHOICES.map(c => h('option', { value: c.id, selected: c.id === sinceChoice(link.since, t) }, c.label))))) : null,
    link.on && sameCurrency ? h('p', { class: 'muted small' }, thisMonth.length
      ? `This month: ${plural(thisMonth.length, src.unit[0], src.unit[1])}, ${money(monthTotal)}.${counted.length > thisMonth.length ? ` ${counted.length} in all.` : ''}`
      : `Nothing from ${src.name} this month yet.${counted.length ? ` ${counted.length} in all.` : ''}`) : null);
}

const field2 = (label, control) => h('label', { class: 'field inline-field' }, h('span', { class: 'field-label' }, label), control);

// ---------- Biggest changes ----------

function changesCard(ym, t) {
  const c = changesVsLastMonth(store.state, ym, t);
  if (!c.items.length) return null;
  const prevName = monthName(c.prev).split(' ')[0];
  return h('section', { class: 'card' },
    cardHead(`Biggest changes vs ${prevName}`, 'up'),
    h('p', { class: 'muted small pad-x' }, c.partial
      ? `This month so far against the first ${plural(c.day, 'day')} of ${prevName}: ${c.total.change > 0 ? 'up' : 'down'} ${money(Math.abs(c.total.change))} in all.`
      : `Whole months: ${c.total.change > 0 ? 'up' : 'down'} ${money(Math.abs(c.total.change))} in all.`),
    h('ul', { class: 'txn-rows' }, c.items.map(x => h('li', { class: 'txn' },
      catBadge(x.cat, 'sm'),
      h('span', { class: 'txn-main' },
        h('a', { class: 'name-link', href: `#/transactions?m=${ym}${x.cat ? `&cat=${encodeURIComponent(x.cat.id)}` : '&cat=none'}` }, x.cat?.name || 'No category'),
        h('span', { class: 'muted small num' }, `${money(x.before)} → ${money(x.now)}`)),
      h('span', { class: `tag ${x.change > 0 ? 'up' : 'down'}` }, icon(x.change > 0 ? 'up2' : 'down2'),
        `${x.change > 0 ? '+' : '−'}${money(Math.abs(x.change))}${x.pct != null ? ` (${Math.abs(x.pct)}%)` : ' (new)'}`)))));
}

// ---------- Savings goals ----------

const MONTH_LONG = ym => new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC', ...(ym.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) })
  .format(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1, 1));

/** "On track for June", "Behind: save $250 a month to make August"… */
export function goalStatus(g, f) {
  switch (f.state) {
    case 'done': return { cls: 'good', ico: 'check', text: 'Reached. Well done!' };
    case 'on-track': return { cls: 'good', ico: 'check', text: `On track for ${MONTH_LONG(f.finish)}${g.by && f.finish < g.by ? `, ahead of ${MONTH_LONG(g.by)}` : ''}` };
    case 'no-date': return { cls: 'neutral', ico: 'clock', text: `On track for ${MONTH_LONG(f.finish)} at ${money(f.pace)} a month` };
    case 'no-pace': return { cls: 'neutral', ico: 'clock', text: 'Add money to see when you’ll get there' };
    default: return g.by && g.by < monthKey(today())
      ? { cls: 'behind', ico: 'alert', text: `The ${MONTH_LONG(g.by)} target has passed; ${money(f.left)} to go` }
      : { cls: 'behind', ico: 'alert', text: `Behind: save ${money(f.needed)} a month to make ${MONTH_LONG(g.by)}${f.finish ? ` (at this pace, ${MONTH_LONG(f.finish)})` : ''}` };
  }
}

function goalMeter(g, t, { actions = false } = {}) {
  const f = forecast(g, t);
  const st = goalStatus(g, f);
  return h('li', { class: `goal st-${st.cls}` },
    h('div', { class: 'meter-top' }, catBadge(g, 'sm'),
      h('span', { class: 'meter-name' }, actions ? h('button', { type: 'button', class: 'name-link', onclick: () => goalDialog(g) }, g.name) : g.name),
      h('span', { class: 'meter-amt num' }, money(f.saved), h('span', { class: 'muted' }, ` of ${money(g.target)}`))),
    h('div', { class: 'meter-track', role: 'img', 'aria-label': `${g.name}: ${money(f.saved)} of ${money(g.target)} saved` },
      h('span', { class: 'meter-fill goal-fill', style: { width: `${f.pct}%` } })),
    h('div', { class: 'meter-foot small' },
      h('span', { class: `goal-state ${st.cls}` }, icon(st.ico), st.text),
      actions ? null : h('span', { class: 'muted num' }, `${Math.floor(f.pct)}%`)),
    actions ? h('div', { class: 'row-actions goal-actions' },
      button('Add money', { kind: 'small soft', ico: 'plus', onclick: () => goalMoveDialog(g, 1) }),
      f.saved > 0 ? button('Take out', { kind: 'small ghost', onclick: () => goalMoveDialog(g, -1) }) : null,
      g.moves.length ? h('details', { class: 'goal-history' },
        h('summary', { class: 'small' }, `History (${g.moves.length})`),
        h('ul', { class: 'history' }, [...g.moves].reverse().map(m => h('li', null,
          h('span', { class: 'grow' }, fmtDate(m.date, t), m.note ? h('span', { class: 'muted' }, ` · ${m.note}`) : null),
          h('span', { class: `num ${m.amount < 0 ? 'neg' : ''}` }, `${m.amount < 0 ? '−' : '+'}${money(Math.abs(m.amount))}`),
          h('button', { type: 'button', class: 'icon-btn sm', 'aria-label': 'Remove this entry', title: 'Remove', onclick: () => store.removeGoalMove(g.id, m.id) }, icon('x')))))) : null) : null);
}

function goalsCard(t) {
  return h('section', { class: 'card' },
    cardHead('Savings goals', 'piggy'),
    h('ul', { class: 'meters' }, store.state.goals.map(g => goalMeter(g, t))),
    h('a', { class: 'more-link', href: '#/goals' }, 'Add money or a new goal', icon('right')));
}

export function goals() {
  const t = today();
  const list = store.state.goals;
  const total = list.reduce((a, g) => a + forecast(g, t).saved, 0);
  const target = list.reduce((a, g) => a + g.target, 0);
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Savings goals'), h('p', { class: 'muted' }, list.length ? `${money(total)} saved of ${money(target)} across ${plural(list.length, 'goal')}.` : 'Save up for something, and see when you’ll get there.')),
      h('div', { class: 'row-actions' }, button('New goal', { kind: 'small primary', ico: 'plus', onclick: () => goalDialog() }))),
    list.length
      ? h('ul', { class: 'goal-cards' }, list.map(g => h('li', { class: 'card' }, h('ul', { class: 'meters' }, goalMeter(g, t, { actions: true })))))
      : h('section', { class: 'card empty' },
        h('span', { class: 'welcome-art' }, icon('piggy')),
        h('p', null, 'A holiday, an emergency fund, a new laptop: give it a target and, if you like, a month to reach it by.'),
        button('Make my first goal', { kind: 'primary', ico: 'plus', onclick: () => goalDialog() })),
    list.length ? h('p', { class: 'muted small' }, 'Forecasts use how much you’ve put in over the last 3 months. Money in goals isn’t counted as spending.') : null);
}

// ---------- Year ----------

let yearTable = false;

export function year(params) {
  const t = today();
  const y = /^\d{4}$/.test(params.y || '') ? Number(params.y) : Number(t.slice(0, 4));
  const ys = yearSummary(store.state, y, t);
  const max = Math.max(1, ...ys.months.flatMap(m => [m.income, m.spent]));
  const cur = Number(t.slice(0, 4));
  const link = n => `#/year${n === cur ? '' : `?y=${n}`}`;
  const totalBudgetSoFar = ys.rows.reduce((a, r) => a + (r.budget || 0), 0);
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', { class: 'month-switch' },
        h('a', { class: 'icon-btn bordered', href: link(y - 1), 'aria-label': 'Previous year' }, icon('left')),
        h('h1', { class: 'month-title' }, String(y)),
        h('a', { class: 'icon-btn bordered', href: link(y + 1), 'aria-label': 'Next year' }, icon('right')),
        y !== cur ? h('a', { class: 'btn small ghost', href: link(cur) }, 'This year') : null)),
    h('section', { class: 'card plan' },
      h('div', { class: 'plan-figs four' },
        stat('Income', money(ys.income), ys.monthsCounted ? `${money(ys.avgIncome)} a month on average` : 'Nothing yet', 'in'),
        stat('Spent', money(ys.spent), ys.monthsCounted ? `${money(ys.avgSpent)} a month on average` : 'Nothing yet', 'out'),
        stat(ys.net >= 0 ? 'Saved' : 'Spent more than earned', money(Math.abs(ys.net)), ys.rate != null && ys.net >= 0 ? `${ys.rate}% of income` : null, ys.net >= 0 ? 'saved' : 'over'),
        stat('Budgets so far', money(totalBudgetSoFar), ys.monthsCounted ? `over ${plural(ys.monthsCounted, 'month')}` : null)),
      ys.best || ys.priciest ? h('p', { class: 'muted small' },
        ys.best ? ['Best month for saving: ', h('strong', null, monthName(ys.best.ym)), ` (${money(ys.best.income - ys.best.spent)}). `] : null,
        ys.priciest ? ['Most spent: ', h('strong', null, monthName(ys.priciest.ym)), ` (${money(ys.priciest.spent)}).`] : null) : null),
    h('section', { class: 'card' },
      cardHead('Month by month', 'chart',
        h('button', { type: 'button', class: 'btn small ghost', 'aria-pressed': String(yearTable), onclick: () => { yearTable = !yearTable; rerender(); } },
          icon(yearTable ? 'chart' : 'table'), h('span', null, yearTable ? 'Chart' : 'Table'))),
      yearTable
        ? h('table', { class: 'trend-table num' },
          h('thead', null, h('tr', null, h('th', null, 'Month'), h('th', null, 'Income'), h('th', null, 'Spent'), h('th', null, 'Saved'))),
          h('tbody', null, ys.months.filter(m => !m.future || m.income || m.spent).map(m => h('tr', null,
            h('th', null, h('a', { href: `#/${m.ym === monthKey(t) ? '' : `?m=${m.ym}`}` }, monthName(m.ym))), h('td', null, money(m.income)), h('td', null, money(m.spent)), h('td', null, money(m.income - m.spent))))),
          h('tfoot', null, h('tr', null, h('th', null, 'Year'), h('td', null, money(ys.income)), h('td', null, money(ys.spent)), h('td', null, money(ys.net)))))
        : h('div', { class: 'trend' },
          h('div', { class: 'trend-legend small' }, h('span', null, h('span', { class: 'key s-spent' }), 'Spent'), h('span', null, h('span', { class: 'key s-income' }), 'Income')),
          h('div', { class: 'trend-plot twelve', role: 'img', 'aria-label': `Income and spending each month of ${y}. Switch to the table for the amounts.` },
            ys.months.map(m => h('a', { class: `trend-col${m.future ? ' future' : ''}`, href: `#/${m.ym === monthKey(t) ? '' : `?m=${m.ym}`}` },
              h('span', { class: 'trend-bars' },
                h('span', { class: 'tbar s-spent', style: { height: `${m.spent / max * 100}%` } }),
                h('span', { class: 'tbar s-income', style: { height: `${m.income / max * 100}%` } })),
              h('span', { class: 'trend-tip', role: 'tooltip' }, h('strong', null, monthName(m.ym)),
                h('span', null, h('span', { class: 'key s-spent' }), `Spent ${money(m.spent)}`),
                h('span', null, h('span', { class: 'key s-income' }), `Income ${money(m.income)}`)),
              h('span', { class: 'trend-label' }, shortMonth(m.ym))))))),
    h('section', { class: 'card' },
      cardHead('Spending by category', 'target'),
      ys.rows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'year-table num' },
        h('thead', null, h('tr', null, h('th', null, 'Category'), h('th', null, 'Spent'), h('th', null, 'A month'), h('th', null, 'Budget so far'), h('th', null, 'Left or over'))),
        h('tbody', null, ys.rows.map(r => h('tr', null,
          h('th', null, h('span', { class: 'cell-cat' }, catBadge(r.cat, 'sm'), r.cat.name)),
          h('td', null, money(r.spent)), h('td', null, money(r.average)),
          h('td', null, r.budget == null ? h('span', { class: 'muted' }, '—') : money(r.budget)),
          h('td', null, r.diff == null ? h('span', { class: 'muted' }, '—') : h('span', { class: `meter-state ${r.diff < 0 ? 'over' : 'ok'}` }, r.diff < 0 ? `Over ${money(-r.diff)}` : `${money(r.diff)} left`)))),
          ys.uncategorised ? h('tr', null, h('th', null, h('span', { class: 'cell-cat' }, catBadge(null, 'sm'), 'No category')), h('td', null, money(ys.uncategorised)), h('td', null, ''), h('td', null, ''), h('td', null, '')) : null)))
        : h('p', { class: 'muted pad' }, `Nothing spent in ${y}.`),
      ys.incomeRows.length ? h('p', { class: 'muted small loose-income' }, 'Income: ', ys.incomeRows.map((r, i) => [i ? ' · ' : '', `${r.cat.emoji} ${r.cat.name} ${money(r.amount)}`])) : null));
}
