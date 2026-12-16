// One-off projects: the list, one project's page and the Up next card.
import { store, today, money, go } from './ctx.js';
import { h, icon, button, linkButton, plural, toast, openDialog, dialogHead, field, segmented } from './ui.js';
import { GROUPS } from './catalog.js';
import { shortDate, describeDue, isISO } from './schedule.js';
import { amount } from './store.js';
import { STATUSES, PROJECT_TEMPLATES, projectTotals, projectFromTemplate } from './projects.js';
import { currencySymbol } from './money.js';

/** Where the other tools are, from this page (home-maintenance/public/). */
const SHOPPING_URL = '../../hub/shopping.html';
const BUDGET_URL = '../../budget-sleuth/public/';

const emojiOf = p => PROJECT_TEMPLATES.find(t => t.title === p.title)?.emoji || GROUPS[p.group]?.emoji || '🛠️';
const AREAS = Object.entries(GROUPS).filter(([k]) => k !== 'custom');

function progress(t) {
  const pct = t.steps ? Math.round((t.stepsDone / t.steps) * 100) : 0;
  return h('div', { class: 'proj-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': 'Steps done' },
    h('span', { style: { width: `${pct}%` } }));
}

function summary(p, t, now) {
  return [
    t.steps ? `${t.stepsDone} of ${plural(t.steps, 'step')} done` : 'No steps yet',
    t.toBuy ? `${plural(t.toBuy, 'part')} to buy` : null,
    p.status !== 'done' && p.target ? `aim for ${shortDate(p.target, now)}` : null,
    p.status === 'done' && p.doneOn ? `done ${shortDate(p.doneOn, now)}` : null,
  ].filter(Boolean).join(' · ');
}

// ---------- New project ----------

export function newProjectDialog() {
  return openDialog(close => {
    let tpl = null;
    const title = h('input', { type: 'text', required: true, maxlength: 120, placeholder: 'e.g. Ceiling fan in the bedroom', autofocus: true });
    const target = h('input', { type: 'date' });
    const area = h('select', null, AREAS.map(([k, g]) => h('option', { value: k, selected: k === 'general' }, `${g.emoji} ${g.label}`)));
    const picks = h('div', { class: 'chips' });
    const draw = () => picks.replaceChildren(...[null, ...PROJECT_TEMPLATES].map(x => h('button', {
      type: 'button', class: `chip${tpl === x ? ' on' : ''}`, 'aria-pressed': String(tpl === x),
      onclick: () => { tpl = x; if (x && !title.value.trim()) title.value = x.title; if (x) area.value = x.group; draw(); },
    }, h('span', { 'aria-hidden': 'true' }, x ? x.emoji : '✏️'), x ? x.title : 'Start blank')));
    draw();
    return h('form', {
      class: 'dlg-body',
      onsubmit: e => {
        e.preventDefault();
        const p = store.saveProject(projectFromTemplate(tpl, today(), { title: title.value, group: area.value, target: isISO(target.value) ? target.value : '' }));
        close(p);
        go(`/project/${p.id}`);
      },
    },
    dialogHead('New project', close),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Start from'), picks,
      h('span', { class: 'field-hint' }, 'Templates fill in the steps and the usual parts. Change anything after.')),
    field('Name', title),
    h('div', { class: 'grid2' }, field('Area', area), field('Aim to finish by', target, 'Optional')),
    h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }), button('Create', { kind: 'primary', type: 'submit', ico: 'plus' })));
  }, { label: 'New project' });
}

// ---------- The list ----------

export function projects() {
  const now = today();
  const order = { doing: 0, idea: 1, done: 2 };
  const list = [...store.state.projects].sort((a, b) => order[a.status] - order[b.status] || (a.target || '9999').localeCompare(b.target || '9999') || a.title.localeCompare(b.title));
  const open = list.filter(p => p.status !== 'done');
  const toBuy = open.filter(p => p.toShopping).reduce((n, p) => n + projectTotals(p).toBuy, 0);

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Projects'), h('p', { class: 'muted' }, 'One-off jobs like a ceiling fan or a wall repair, with steps, parts and costs.')),
      h('div', { class: 'row-actions' }, button('New project', { kind: 'primary', ico: 'plus', onclick: () => newProjectDialog() }))),
    list.length ? h('div', { class: 'app-grid' }, list.map(p => {
      const t = projectTotals(p);
      return h('a', { class: `card proj-card${p.status === 'done' ? ' done' : ''}`, href: `#/project/${p.id}` },
        h('div', { class: 'app-head' },
          h('span', { class: 'app-emoji', 'aria-hidden': 'true' }, emojiOf(p)),
          h('div', { class: 'grow' }, h('h2', null, p.title), h('p', { class: 'muted small' }, summary(p, t, now))),
          h('span', { class: `tag${p.status === 'doing' ? ' on' : ''}` }, STATUSES[p.status])),
        t.steps ? progress(t) : null,
        h('p', { class: 'small proj-money' },
          h('span', null, 'Spent ', h('strong', { class: 'num' }, money(t.spent))),
          t.estimate > t.spent ? h('span', { class: 'muted' }, ` of about ${money(t.estimate)}`) : null));
    })) : h('div', { class: 'card empty' }, h('h2', null, 'No projects yet'),
      h('p', null, 'Start one from a template (ceiling fan, wall patch, sticking door, TV cables, light fixture) or from scratch.'),
      button('New project', { kind: 'primary', ico: 'plus', onclick: () => newProjectDialog() })),
    toBuy ? h('p', { class: 'muted small center' }, `${plural(toBuy, 'part')} to buy are on your `, h('a', { href: SHOPPING_URL }, 'Shopping List'), '.') : null);
}

// ---------- One project ----------

const moneyBox = (value, attrs = {}) => h('span', { class: 'money-in' }, h('span', { class: 'cur' }, currencySymbol(store.state.settings.currency)),
  h('input', { type: 'text', inputmode: 'decimal', value: value ?? '', placeholder: '0.00', ...attrs }));

export function project(id) {
  const p = store.project(id);
  if (!p) {
    return h('div', { class: 'card empty' }, h('h2', null, 'Project not found'), h('p', null, 'It may have been deleted.'), linkButton('All projects', '#/projects', { kind: 'primary' }));
  }
  const now = today();
  const t = projectTotals(p);
  const save = patch => store.saveProject({ id: p.id, ...patch });
  const k = s => `${p.id}:${s}`;

  const steps = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'Steps'), h('span', { class: 'count' }, `${t.stepsDone}/${t.steps}`)),
    t.steps ? progress(t) : null,
    h('ul', { class: 'proj-steps' }, p.steps.map((s, i) => h('li', { class: s.done ? 'done' : '' },
      h('input', { type: 'checkbox', checked: s.done, 'aria-label': `Done: ${s.text}`, onchange: e => save({ steps: p.steps.map(x => (x.id === s.id ? { ...x, done: e.target.checked } : x)) }) }),
      h('input', { type: 'text', class: 'grow plain', value: s.text, maxlength: 300, 'data-key': k(`step:${s.id}`), 'aria-label': `Step ${i + 1}`,
        onchange: e => { if (e.target.value.trim()) save({ steps: p.steps.map(x => (x.id === s.id ? { ...x, text: e.target.value } : x)) }); else e.target.value = s.text; } }),
      i ? h('button', { type: 'button', class: 'icon-btn sm', title: 'Move up', 'aria-label': `Move ${s.text} up`, onclick: () => { const a = [...p.steps]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; save({ steps: a }); } }, icon('up')) : null,
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove step', 'aria-label': `Remove ${s.text}`, onclick: () => save({ steps: p.steps.filter(x => x.id !== s.id) }) }, icon('x'))))),
    h('form', { class: 'proj-add', onsubmit: e => { e.preventDefault(); const v = e.target.elements.step.value.trim(); if (v) save({ steps: [...p.steps, { text: v }] }); } },
      h('input', { type: 'text', name: 'step', maxlength: 300, placeholder: 'Add a step', 'data-key': k('new-step'), 'aria-label': 'New step' }),
      button('Add', { kind: 'small', ico: 'plus', type: 'submit' })));

  const editPart = (x, patch) => save({ parts: p.parts.map(q => (q.id === x.id ? { ...q, ...patch } : q)) });
  const parts = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('wrench'), 'Parts'), h('span', { class: 'spacer' }),
      h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: p.toShopping, onchange: e => save({ toShopping: e.target.checked }) }), h('span', null, 'On the Shopping List'))),
    p.parts.length ? h('div', { class: 'proj-parts' },
      h('div', { class: 'proj-part head muted small', 'aria-hidden': 'true' }, h('span', null, 'Bought'), h('span', null, 'Part'), h('span', null, 'Qty'), h('span', null, 'Price each'), h('span', null, 'Store'), h('span')),
      p.parts.map(x => h('div', { class: `proj-part${x.bought ? ' bought' : ''}` },
        h('input', { type: 'checkbox', checked: x.bought, title: x.bought && x.boughtOn ? `Bought ${shortDate(x.boughtOn, now)}` : 'Bought', 'aria-label': `Bought ${x.name}`, onchange: e => store.setPartBought(p.id, x.id, e.target.checked, today()) }),
        h('input', { type: 'text', class: 'plain', value: x.name, maxlength: 120, 'data-key': k(`pn:${x.id}`), 'aria-label': 'Part', onchange: e => editPart(x, { name: e.target.value }) }),
        h('input', { type: 'number', min: 1, max: 999, step: 1, value: x.qty, 'data-key': k(`pq:${x.id}`), 'aria-label': `How many ${x.name}`, onchange: e => editPart(x, { qty: Number(e.target.value) }) }),
        moneyBox(x.price ?? '', { 'data-key': k(`pp:${x.id}`), 'aria-label': `Price each for ${x.name}`, onchange: e => editPart(x, { price: amount(e.target.value) }) }),
        h('input', { type: 'text', class: 'plain', value: x.store, maxlength: 60, placeholder: 'Any', 'data-key': k(`ps:${x.id}`), 'aria-label': `Store for ${x.name}`, onchange: e => editPart(x, { store: e.target.value }) }),
        h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove part', 'aria-label': `Remove ${x.name}`, onclick: () => save({ parts: p.parts.filter(q => q.id !== x.id) }) }, icon('x'))))) : null,
    h('form', { class: 'proj-add', onsubmit: e => { e.preventDefault(); const v = e.target.elements.part.value.trim(); if (v) save({ parts: [...p.parts, { name: v, qty: 1 }] }); } },
      h('input', { type: 'text', name: 'part', maxlength: 120, placeholder: 'Add a part', 'data-key': k('new-part'), 'aria-label': 'New part' }),
      button('Add', { kind: 'small', ico: 'plus', type: 'submit' })),
    h('p', { class: 'muted small' }, p.toShopping && p.status !== 'done'
      ? ['Parts not bought yet show on the ', h('a', { href: SHOPPING_URL }, 'Shopping List'), '. Tick one bought here or there and its cost counts as spent on the day you first ticked it.']
      : 'Tick a part bought and its cost counts as spent on the day you first ticked it.'));

  const costs = h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('wallet'), 'Other costs')),
    p.costs.length ? h('ul', { class: 'hist' }, [...p.costs].sort((a, b) => b.date.localeCompare(a.date)).map(c => h('li', null,
      h('span', { class: 'num hist-date' }, shortDate(c.date, now)),
      h('span', { class: 'grow muted' }, c.note || ''),
      h('span', { class: 'num strong' }, money(c.amount)),
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove', 'aria-label': `Remove ${c.note || 'cost'} on ${c.date}`, onclick: () => save({ costs: p.costs.filter(x => x.id !== c.id) }) }, icon('x'))))) : null,
    h('form', {
      class: 'done-on',
      onsubmit: e => {
        e.preventDefault();
        const f = e.target.elements;
        const v = amount(f.amount.value);
        if (v == null || !isISO(f.date.value)) { toast('Add a date and an amount'); return; }
        save({ costs: [...p.costs, { date: f.date.value, note: f.note.value, amount: v }] });
      },
    },
    h('input', { type: 'date', name: 'date', value: now, max: now, 'aria-label': 'Date' }),
    moneyBox('', { name: 'amount', 'aria-label': 'Amount' }),
    h('input', { type: 'text', name: 'note', maxlength: 200, placeholder: 'What for (an electrician, a rental)', 'aria-label': 'What for' }),
    button('Add', { kind: 'soft', ico: 'plus', type: 'submit' })),
    h('p', { class: 'muted small' }, 'Bought parts and these costs count in Spent on upkeep, and ', h('a', { href: BUDGET_URL }, 'Budget Sleuth'), ' adds them as spending when its Home Maintenance link is on.'));

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' },
        h('p', { class: 'small' }, h('a', { href: '#/projects' }, '← All projects')),
        h('input', { type: 'text', class: 'plain proj-title', value: p.title, maxlength: 120, 'data-key': k('title'), 'aria-label': 'Project name', onchange: e => save({ title: e.target.value }) }),
        h('p', { class: 'muted' }, summary(p, t, now))),
      h('div', { class: 'row-actions' },
        segmented(Object.entries(STATUSES), p.status, v => save({ status: v }), { label: 'Status' }))),
    h('div', { class: 'card stats' },
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Spent'), h('span', { class: 'stat-val num' }, money(t.spent))),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Expected in all'), h('span', { class: 'stat-val num' }, money(t.estimate))),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Left to buy'), h('span', { class: 'stat-val num' }, String(t.toBuy))),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, p.target ? 'Aim to finish' : 'Steps done'), h('span', { class: 'stat-val num' }, p.target ? shortDate(p.target, now) : `${t.stepsDone}/${t.steps}`))),
    t.unpriced ? h('p', { class: 'muted small' }, `${plural(t.unpriced, 'part')} still need a price for the expected total.`) : null,
    h('div', { class: 'cols' },
      h('div', { class: 'stack' }, steps, parts),
      h('div', { class: 'stack' },
        costs,
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, icon('edit'), 'Details')),
          h('div', { class: 'grid2' },
            field('Area', h('select', { onchange: e => save({ group: e.target.value }) }, AREAS.map(([key, g]) => h('option', { value: key, selected: key === p.group }, `${g.emoji} ${g.label}`)))),
            field('Aim to finish by', h('input', { type: 'date', value: p.target, onchange: e => save({ target: isISO(e.target.value) ? e.target.value : '' }) }),
              p.target && p.status !== 'done' ? describeDue(p.target, now) : null)),
          field('Notes', h('textarea', { rows: 4, maxlength: 2000, 'data-key': k('notes'), placeholder: 'Measurements, model numbers, links to how-to videos…', onchange: e => save({ notes: e.target.value }) }, p.notes)),
          h('div', { class: 'row-actions pad' },
            button('Delete project', {
              kind: 'ghost danger-text', ico: 'trash', onclick: () => {
                const undo = store.removeProject(p.id);
                go('/projects');
                toast(`Deleted ${p.title}`, { action: 'Undo', onAction: () => store.restoreProject(undo) });
              },
            }))))));
}

// ---------- Up next card ----------

export function projectsCard() {
  const now = today();
  const open = store.state.projects.filter(p => p.status !== 'done')
    .sort((a, b) => (a.status === 'doing' ? 0 : 1) - (b.status === 'doing' ? 0 : 1) || (a.target || '9999').localeCompare(b.target || '9999')).slice(0, 4);
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('wrench'), 'Projects'), h('span', { class: 'spacer' }), h('a', { class: 'small', href: '#/projects' }, 'All')),
    open.length ? h('ul', { class: 'mini-rows' }, open.map(p => {
      const t = projectTotals(p);
      return h('li', null, h('span', { 'aria-hidden': 'true' }, emojiOf(p)),
        h('span', { class: 'grow' }, h('a', { class: 'name-link', href: `#/project/${p.id}` }, p.title), h('span', { class: 'block small muted' }, summary(p, t, now))));
    })) : h('p', { class: 'muted small' }, 'Got a one-off job like a ceiling fan or a wall patch? ', h('button', { type: 'button', class: 'linkish', onclick: () => newProjectDialog() }, 'Start a project'), '.'));
}
