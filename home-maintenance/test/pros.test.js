import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, normalizeState, spending } from '../public/js/store.js';
import { normalizePro, proTotals, jobTitle, prosFor, proCostLog } from '../public/js/pros.js';
import { costCSV } from '../public/js/files.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('a pro is cleaned: bad rehire, website and job dates go, jobs sort newest first', () => {
  const p = normalizePro({
    name: '  Reliable Plumbing ', rehire: 'sure', website: 'javascript:alert(1)',
    jobs: [{ date: '2025-03-01', what: 'Water heater', cost: '$1,200' }, { date: 'bad', what: 'Leak', cost: 'abc' }, {}, { date: '2026-06-01', what: 'Drain', cost: '150' }],
  });
  assert.equal(p.name, 'Reliable Plumbing');
  assert.equal(p.rehire, '');
  assert.equal(p.website, '');
  assert.deepEqual(p.jobs.map(j => j.what), ['Drain', 'Water heater', 'Leak']);
  assert.deepEqual(p.jobs.map(j => j.cost), [150, 1200, null]);
  assert.equal(p.jobs[2].date, '');
  assert.deepEqual(proTotals(p), { jobs: 3, spent: 1350, last: '2026-06-01' });
  assert.equal(normalizePro({ rehire: 'yes', website: 'https://example.com' }).rehire, 'yes');
});

test('pros are saved, linked to tasks and projects, kept in backups and restored', () => {
  const storage = memory();
  const store = createStore(storage);
  const task = store.saveTask({ title: 'Service the furnace', every: 1, unit: 'year' });
  const project = store.saveProject({ title: 'Ceiling fan' });
  const pro = store.savePro({ name: 'Ace HVAC', rehire: 'yes', jobs: [{ date: '2026-10-02', cost: 129, taskId: task.id }, { date: '2026-11-20', what: '', projectId: project.id, cost: 200 }] });
  assert.equal(jobTitle(store.state, pro.jobs[0]), 'Ceiling fan');
  assert.equal(jobTitle(store.state, pro.jobs[1]), 'Service the furnace');
  assert.deepEqual(prosFor(store.state, { taskId: task.id }).map(x => [x.pro.name, x.jobs.length]), [['Ace HVAC', 1]]);
  assert.equal(prosFor(store.state, { projectId: 'nope' }).length, 0);

  // Saved in this browser and read back.
  assert.equal(createStore(storage).state.pros[0].name, 'Ace HVAC');

  // A backup carries the pros; an old backup without them restores with none.
  const backup = store.exportJSON();
  const other = createStore(memory());
  other.importJSON(backup);
  assert.equal(other.state.pros[0].jobs.length, 2);
  assert.deepEqual(normalizeState({ tasks: [], home: {} }).pros, []);

  // Delete with undo.
  const undo = store.removePro(pro.id);
  assert.equal(store.state.pros.length, 0);
  store.restorePro(undo);
  assert.equal(store.pro(pro.id).name, 'Ace HVAC');
});

test('only charges for unlinked jobs count in spending and the cost log', () => {
  const store = createStore(memory());
  const task = store.saveTask({ title: 'Clean the gutters', every: 1, unit: 'year' });
  store.markDone(task.id, '2026-05-02', '', 90);
  store.savePro({ name: 'Gutter Guys', jobs: [{ date: '2026-05-02', taskId: task.id, cost: 90 }, { date: '2026-07-10', what: 'Fixed a downspout', cost: 60 }, { what: 'Quote', cost: 10 }] });
  assert.deepEqual(proCostLog(store.state).map(e => [e.what, e.cost]), [['Fixed a downspout', 60]]);
  const sp = spending(store.state, 2026);
  assert.equal(sp.year, 150);
  assert.equal(sp.byGroup.general, 60);
  assert.match(costCSV(store.state), /2026-07-10,Fixed a downspout,Pro \(Gutter Guys\),60\.00/);
});

test('a job keeps a name after its task or project is deleted', () => {
  const store = createStore(memory());
  const task = store.saveTask({ title: 'Flush the water heater', every: 1, unit: 'year' });
  const project = store.saveProject({ title: 'New faucet' });
  const pro = store.savePro({ name: 'Joe', jobs: [{ date: '2026-01-01', taskId: task.id }, { date: '2026-02-01', projectId: project.id }, { date: '2026-03-01', taskId: 'gone' }] });
  store.removeTask(task.id);
  store.removeProject(project.id);
  const jobs = store.pro(pro.id).jobs;
  assert.deepEqual(jobs.map(j => jobTitle(store.state, j)), ['A deleted task', 'New faucet', 'Flush the water heater']);
});
