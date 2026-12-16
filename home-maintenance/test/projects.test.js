import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, spending } from '../public/js/store.js';
import { normalizeProject, projectFromTemplate, projectTotals, projectCostLog, projectShopping, PROJECT_TEMPLATES } from '../public/js/projects.js';
import { costCSV } from '../public/js/files.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const fan = PROJECT_TEMPLATES.find(t => t.id === 'ceiling-fan');

test('a project from a template has its steps and parts, and bad input is cleaned', () => {
  const p = projectFromTemplate(fan, '2026-12-16', { title: 'Bedroom fan' });
  assert.equal(p.title, 'Bedroom fan');
  assert.equal(p.status, 'idea');
  assert.equal(p.steps.length, fan.steps.length);
  assert.deepEqual(p.parts.map(x => x.name), fan.parts.map(([n]) => n));
  const odd = normalizeProject({ status: 'nope', group: 'custom', parts: [{ name: 'Screws', qty: -3, price: '$1,20', bought: true, boughtOn: 'x' }], costs: [{ date: 'bad', amount: 5 }, { date: '2026-12-01', amount: 'abc' }], steps: ['', { text: 'Go' }] }, '2026-12-16');
  assert.equal(odd.status, 'idea');
  assert.equal(odd.group, 'general');
  assert.deepEqual([odd.parts[0].qty, odd.parts[0].price, odd.parts[0].boughtOn], [1, 120, '']);
  assert.equal(odd.costs.length, 0);
  assert.deepEqual(odd.steps.map(s => s.text), ['Go']);
});

test('totals, the cost log and the shopping list follow what is bought', () => {
  const store = createStore(memory());
  const p = store.saveProject({ title: 'Fan', target: '2027-01-10', parts: [{ name: 'Fan', qty: 1, price: 129.99, store: 'Costco' }, { name: 'Wire nuts', qty: 2, price: '3.5' }, { name: 'Box' }] }, '2026-12-01');
  const [fanPart, nuts] = store.project(p.id).parts;
  let t = projectTotals(store.project(p.id));
  assert.deepEqual([t.spent, t.estimate, t.toBuy, t.unpriced], [0, 136.99, 3, 1]);
  assert.deepEqual(projectShopping(store.state)[0].parts.map(x => x.name), ['Fan', 'Wire nuts', 'Box']);

  store.setPartBought(p.id, fanPart.id, true, '2026-12-05');
  store.saveProject({ id: p.id, costs: [{ date: '2026-12-06', note: 'Electrician', amount: '80' }] });
  t = projectTotals(store.project(p.id));
  assert.deepEqual([t.spent, t.estimate, t.toBuy], [209.99, 216.99, 2]);
  const log = projectCostLog(store.state);
  assert.deepEqual(log.map(e => [e.date, e.amount, e.note]), [['2026-12-06', 80, 'Fan: Electrician'], ['2026-12-05', 129.99, 'Fan: Fan']]);
  assert.equal(log[1].id, `proj:${p.id}:part:${fanPart.id}`);
  assert.equal(spending(store.state, 2026).byGroup.general, 209.99);
  assert.match(costCSV(store.state), /2026-12-05,Fan: Fan,Project \(Around the house\),129\.99,/);

  // Unticking takes it back off; the bought date is kept while it stays bought.
  store.setPartBought(p.id, nuts.id, true, '2026-12-07');
  store.setPartBought(p.id, nuts.id, true, '2026-12-09');
  assert.equal(store.project(p.id).parts[1].boughtOn, '2026-12-07');
  store.setPartBought(p.id, nuts.id, false);
  assert.equal(projectCostLog(store.state).length, 2);
  // Ticking it again later keeps the first day it was bought.
  store.setPartBought(p.id, nuts.id, true, '2026-12-12');
  assert.equal(projectCostLog(store.state).find(e => e.note.startsWith('Fan: Wire nuts')).date, '2026-12-07');
  assert.equal(normalizeState(JSON.parse(store.exportJSON())).projects[0].parts[1].boughtOn, '2026-12-07');
  store.setPartBought(p.id, nuts.id, false);

  // Done projects and ones kept off the list leave the Shopping List.
  store.saveProject({ id: p.id, toShopping: false });
  assert.equal(projectShopping(store.state).length, 0);
  store.saveProject({ id: p.id, toShopping: true, status: 'done' }, '2026-12-20');
  assert.equal(store.project(p.id).doneOn, '2026-12-20');
  assert.equal(projectShopping(store.state).length, 0);
});

test('projects are in backups, and old saves without projects still load', () => {
  const store = createStore(memory());
  const p = store.saveProject({ title: 'Wall patch' });
  const back = normalizeState(JSON.parse(store.exportJSON()));
  assert.equal(back.projects[0].title, 'Wall patch');
  assert.deepEqual(normalizeState({ tasks: [] }).projects, []);
  const undo = store.removeProject(p.id);
  assert.equal(store.state.projects.length, 0);
  store.restoreProject(undo);
  assert.equal(store.state.projects[0].id, p.id);
});
