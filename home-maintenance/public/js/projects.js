// One-off projects: a ceiling fan, a wall repair. Each has steps to tick off,
// parts to buy (which show on the Shopping List until they're bought) and
// costs (bought parts and anything else you paid, which Budget Sleuth adds as
// spending). No DOM here (unit-tested).
import { GROUPS } from './catalog.js';
import { isISO, todayISO } from './schedule.js';

export const STATUSES = { idea: 'Idea', doing: 'In progress', done: 'Done' };

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const newId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const r2 = n => Math.round(n * 100) / 100;

/** Money as people type it; null when empty or unreadable (same rules as the task costs). */
function money(v) {
  if (v === '' || v == null) return null;
  let t = typeof v === 'number' ? String(v) : String(v).trim();
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  const n = Number(t.replace(/[^\d.]/g, ''));
  if (t.replace(/[^\d]/g, '') === '' || !Number.isFinite(n) || n < 0 || n > 1e8) return null;
  return r2(n);
}

/** Starting points: steps and the usual parts. Prices are left for you to fill in. */
export const PROJECT_TEMPLATES = [
  {
    id: 'ceiling-fan', title: 'Install a ceiling fan', group: 'general', emoji: '🌀',
    steps: ['Turn off the breaker and check the wires are dead with a voltage tester', 'Check the ceiling box is rated for a fan (swap in a fan brace box if not)',
      'Take down the old light or fan', 'Mount the fan’s bracket', 'Connect the wires: ground, white to white, black to black, blue to the light',
      'Hang the motor, then fit the blades and light kit', 'Turn the power back on and test every speed and the light'],
    parts: [['Ceiling fan', 1], ['Fan-rated ceiling box or brace (if needed)', 1], ['Wire nuts', 1], ['Voltage tester', 1]],
  },
  {
    id: 'wall-repair', title: 'Patch a hole in the wall', group: 'general', emoji: '🧱',
    steps: ['Cut the hole into a neat square', 'Add a backing strip or use a patch', 'Spread joint compound over the patch and let it dry',
      'Add a second, wider coat and feather the edges', 'Sand smooth', 'Prime the patch', 'Paint to match'],
    parts: [['Drywall patch kit', 1], ['Joint compound', 1], ['Sanding sponge', 1], ['Primer', 1], ['Paint to match', 1]],
  },
  {
    id: 'door-fix', title: 'Fix a sticking or loose door', group: 'general', emoji: '🚪',
    steps: ['Tighten every hinge screw', 'Swap one top-hinge screw for a 3-inch screw into the stud', 'Check where it rubs and that the latch meets the strike plate',
      'Move or file the strike plate if needed', 'Sand or plane the edge that rubs, then seal it'],
    parts: [['3-inch wood screws', 4], ['Wood filler', 1]],
  },
  {
    id: 'tv-cables', title: 'Hide the TV cables', group: 'general', emoji: '📺',
    steps: ['Measure from the TV to the outlet and devices', 'Pick a raceway on the wall or an in-wall power kit', 'Mount the raceway or cut the openings', 'Run and tidy the cables', 'Check everything powers on'],
    parts: [['Cable raceway or in-wall power kit', 1], ['Cable ties', 1]],
  },
  {
    id: 'light-fixture', title: 'Swap a light fixture or lamp', group: 'general', emoji: '💡',
    steps: ['Turn off the breaker and check the wires are dead', 'Take down the old fixture', 'Connect the new fixture’s wires', 'Mount it and fit the bulbs', 'Turn the power on and test'],
    parts: [['Light fixture or lamp', 1], ['Bulbs', 1], ['Wire nuts', 1]],
  },
];

export function normalizeProject(p, today = todayISO()) {
  const status = STATUSES[p?.status] ? p.status : 'idea';
  const steps = (Array.isArray(p?.steps) ? p.steps.slice(0, 100) : [])
    .map(s => ({ id: str(s?.id, 80) || newId(), text: str(typeof s === 'string' ? s : s?.text, 300), done: s?.done === true }))
    .filter(s => s.text);
  const parts = (Array.isArray(p?.parts) ? p.parts.slice(0, 100) : []).map(x => {
    const qty = Number(x?.qty);
    const bought = x?.bought === true;
    return {
      id: str(x?.id, 80) || newId(),
      name: str(x?.name, 120) || 'Part',
      qty: Number.isInteger(qty) && qty >= 1 && qty <= 999 ? qty : 1,
      price: money(x?.price),
      store: str(x?.store, 60),
      bought,
      // Kept when you untick a part, so ticking it again keeps the day you first bought it.
      boughtOn: isISO(x?.boughtOn) ? x.boughtOn : '',
    };
  });
  const costs = (Array.isArray(p?.costs) ? p.costs.slice(0, 200) : [])
    .filter(c => isISO(c?.date) && money(c?.amount) != null)
    .map(c => ({ id: str(c?.id, 80) || newId(), date: c.date, note: str(c?.note, 200), amount: money(c.amount) }));
  const createdOn = isISO(p?.createdOn) ? p.createdOn : today;
  return {
    id: str(p?.id, 80) || newId(),
    title: str(p?.title, 120) || 'Project',
    group: GROUPS[p?.group] && p.group !== 'custom' ? p.group : 'general',
    status,
    target: isISO(p?.target) ? p.target : '',
    notes: str(p?.notes, 2000),
    toShopping: p?.toShopping !== false,
    steps, parts, costs,
    createdOn,
    doneOn: status === 'done' ? (isISO(p?.doneOn) ? p.doneOn : today) : '',
  };
}

/** A new project, from a template or blank. */
export function projectFromTemplate(tpl, today = todayISO(), extra = {}) {
  return normalizeProject({
    title: tpl?.title, group: tpl?.group, status: 'idea', createdOn: today,
    steps: (tpl?.steps || []).map(text => ({ text })),
    parts: (tpl?.parts || []).map(([name, qty]) => ({ name, qty })),
    ...extra,
  }, today);
}

const partCost = x => (x.price != null ? r2(x.price * x.qty) : 0);

/**
 * What a project has cost so far (bought parts and other costs) and what it
 * should cost in all (every part with a price, plus the other costs).
 */
export function projectTotals(p) {
  const other = p.costs.reduce((n, c) => n + c.amount, 0);
  const bought = p.parts.filter(x => x.bought).reduce((n, x) => n + partCost(x), 0);
  const all = p.parts.reduce((n, x) => n + partCost(x), 0);
  const unpriced = p.parts.filter(x => !x.bought && x.price == null).length;
  return {
    spent: r2(bought + other),
    estimate: r2(all + other),
    toBuy: p.parts.filter(x => !x.bought).length,
    unpriced,
    stepsDone: p.steps.filter(s => s.done).length,
    steps: p.steps.length,
  };
}

/**
 * Every project cost as a dated entry, newest first: bought parts (on the day
 * you ticked them bought) and other costs. ids stay the same while the entry
 * exists, so Budget Sleuth can update it instead of adding it twice.
 */
export function projectCostLog(state) {
  const out = [];
  for (const p of state.projects || []) {
    for (const x of p.parts) {
      const amount = partCost(x);
      if (!x.bought || !(amount > 0)) continue;
      out.push({ project: p, id: `proj:${p.id}:part:${x.id}`, date: x.boughtOn || p.createdOn, amount, note: `${p.title}: ${x.name}${x.qty > 1 ? ` × ${x.qty}` : ''}` });
    }
    for (const c of p.costs) {
      if (!(c.amount > 0)) continue;
      out.push({ project: p, id: `proj:${p.id}:cost:${c.id}`, date: c.date, amount: c.amount, note: `${p.title}${c.note ? `: ${c.note}` : ''}` });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Parts still to buy for open projects that send them to the Shopping List:
 * [{ project, parts }]. With today, parts ticked bought today stay on too (so
 * the list shows them ticked and you can untick one).
 */
export function projectShopping(state, today = null) {
  return (state.projects || [])
    .filter(p => p.status !== 'done' && p.toShopping)
    .map(p => ({ project: p, parts: p.parts.filter(x => !x.bought || (today && x.boughtOn === today)) }))
    .filter(g => g.parts.length)
    .sort((a, b) => (a.project.target || '9999').localeCompare(b.project.target || '9999') || a.project.title.localeCompare(b.project.title));
}
