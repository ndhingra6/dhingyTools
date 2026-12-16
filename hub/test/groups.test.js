// Tile groups on the home page (hub/js/groups.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../js/groups.js';

const G = globalThis.DTGroups;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const names = g => g.map(x => x.name);

test('every tool on the home page has a default group', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const tools = [...html.matchAll(/^    name: "([^"]+)",$/gm)].map(m => m[1]);
  assert.ok(tools.length >= 15);
  const listed = G.DEFAULTS.flatMap(d => d.tools);
  for (const t of tools) assert.ok(listed.includes(t), `${t} should be in a default group`);
  assert.equal(new Set(listed).size, listed.length, 'no tool is in two default groups');
  assert.deepEqual(names(G.DEFAULTS).slice(0, 4), ['Money', 'Home', 'Food', 'Car']);
});

test('normalize puts every tool in exactly one group and drops unknown ones', () => {
  const tools = ['Budget Sleuth', 'Vehicle Log', 'Meal Planner', 'Brand New Tool'];
  const out = G.normalize([
    { name: '  Cash  ', tools: ['Vehicle Log', 'Gone Tool', 'Vehicle Log'], closed: 1 },
    { name: '', tools: ['Budget Sleuth'] },
    { name: 'Car', tools: [] },
    'junk'
  ], tools);
  assert.deepEqual(out, [
    { name: 'Cash', tools: ['Vehicle Log'], closed: true },
    { name: 'Car', tools: ['Budget Sleuth', 'Meal Planner', 'Brand New Tool'], closed: false }
  ]);
});

test('with nothing saved, the default groups are used', () => {
  const out = G.normalize(null, ['Vehicle Log', 'Meal Planner', 'Budget Sleuth']);
  assert.deepEqual(out.map(g => g.tools), [['Budget Sleuth'], [], ['Meal Planner'], ['Vehicle Log'], []]);
  // A new tool goes to its default group when that group still exists
  const saved = [{ name: 'Food', tools: ['Meal Planner'] }, { name: 'Misc', tools: [] }];
  assert.deepEqual(G.normalize(saved, ['Meal Planner', 'Pantry & Freezer', 'Vehicle Log']).map(g => g.tools),
    [['Meal Planner', 'Pantry & Freezer'], ['Vehicle Log']]);
});

test('step moves a tool within its group and across groups, skipping folded ones', () => {
  const g = [
    { name: 'A', tools: ['a1', 'a2'], closed: false },
    { name: 'B', tools: ['b1'], closed: true },
    { name: 'C', tools: ['c1'], closed: false }
  ];
  assert.deepEqual(G.step(g, 'a1', 1)[0].tools, ['a2', 'a1']);
  const down = G.step(g, 'a2', 1);
  assert.deepEqual(down.map(x => x.tools), [['a1'], ['b1'], ['a2', 'c1']]);
  const up = G.step(g, 'c1', -1);
  assert.deepEqual(up.map(x => x.tools), [['a1', 'a2', 'c1'], ['b1'], []]);
  assert.deepEqual(G.step(g, 'a1', -1), g, 'nothing before the first tool');
  assert.deepEqual(g[0].tools, ['a1', 'a2'], 'the input is not changed');
});

test('moveTo, add, rename, remove and toggle', () => {
  let g = G.normalize([{ name: 'A', tools: ['x', 'y'] }, { name: 'B', tools: [] }], ['x', 'y']);
  g = G.moveTo(g, 'y', 1);
  assert.deepEqual(g.map(x => x.tools), [['x'], ['y']]);
  g = G.moveTo(g, 'x', 1, 0);
  assert.deepEqual(g[1].tools, ['x', 'y']);
  g = G.add(g, 'B');
  assert.equal(g[2].name, 'B 2');
  g = G.rename(g, 2, '   ');
  assert.equal(g[2].name, 'B 2', 'a blank name is ignored');
  g = G.rename(g, 2, 'Kitchen stuff '.repeat(10));
  assert.equal(g[2].name.length, G.NAME_MAX);
  assert.equal(G.remove(g, 1).length, 3, 'a group with tiles stays');
  g = G.remove(g, 0);
  assert.deepEqual(names(g), ['B', g[1].name]);
  assert.equal(G.toggle(g, 0)[0].closed, true);
  assert.equal(G.remove([{ name: 'Only', tools: [] }], 0).length, 1, 'the last group stays');
});
