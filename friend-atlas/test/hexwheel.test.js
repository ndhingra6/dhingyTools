import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hexWheelCells, hexPoints, hsvToHex, wheelCellColor, colorName, textColorFor, cellInDirection,
} from '../public/js/lib/hexwheel.js';

const cells = hexWheelCells(6);
const center = cells.findIndex((c) => c.ring === 0);

test('the honeycomb has 127 cells in 7 rings, white in the middle and strong colours at the edge', () => {
  assert.equal(cells.length, 127);
  for (let ring = 1; ring <= 6; ring++) assert.equal(cells.filter((c) => c.ring === ring).length, 6 * ring);
  assert.equal(new Set(cells.map((c) => `${c.x.toFixed(3)},${c.y.toFixed(3)}`)).size, 127, 'no overlaps');
  // Neighbouring cells are exactly one cell width (√3) apart.
  const right = cells.find((c) => c.q === 1 && c.r === 0);
  assert.ok(Math.abs(Math.hypot(right.x, right.y) - Math.sqrt(3)) < 1e-9);
  assert.equal(wheelCellColor(cells[center]), '#ffffff');
  assert.equal(wheelCellColor(cells[center], 0.5), '#808080');
  const edge = cells.filter((c) => c.ring === 6);
  assert.ok(edge.every((c) => c.sat === 1));
  // Every colour is different, and the edge goes all the way around the hues.
  assert.equal(new Set(cells.map((c) => wheelCellColor(c))).size, 127);
  const hues = edge.map((c) => c.hue).sort((a, b) => a - b);
  assert.ok(hues[0] < 10 && hues.at(-1) > 345, `${hues[0]}..${hues.at(-1)}`);
});

test('colour helpers', () => {
  assert.equal(hsvToHex(0, 1, 1), '#ff0000');
  assert.equal(hsvToHex(120, 1, 1), '#00ff00');
  assert.equal(hsvToHex(240, 1, 0.5), '#000080');
  assert.equal(hexPoints(0, 0, 10).split(' ').length, 6);
  assert.equal(hexPoints(0, 0, 10).split(' ')[0], '0.00,-10.00', 'pointy top');
  assert.equal(colorName('#ff0000'), 'red');
  assert.equal(colorName('#3b82f6'), 'blue');
  assert.equal(colorName('#93c5fd'), 'light sky blue');
  assert.equal(colorName('#166534'), 'dark green');
  assert.equal(colorName('#ffffff'), 'white');
  assert.equal(colorName('#777777'), 'gray');
  assert.equal(textColorFor('#ffffff'), '#000000');
  assert.equal(textColorFor('#1e3a8a'), '#ffffff');
});

test('arrow keys move to the neighbouring cell and stop at the edge', () => {
  const step = (from, dx, dy, x) => cells[cellInDirection(cells, from, dx, dy, x)];
  assert.deepEqual([step(center, 1, 0).q, step(center, 1, 0).r], [1, 0]);
  assert.deepEqual([step(center, -1, 0).q, step(center, -1, 0).r], [-1, 0]);
  // Up and down zig-zag around the same column instead of drifting.
  let i = center;
  const xs = [];
  for (let k = 0; k < 6; k++) {
    i = cellInDirection(cells, i, 0, -1, 0);
    xs.push(cells[i].x);
  }
  assert.ok(xs.every((x) => Math.abs(x) < 1), xs.join());
  const rightEdge = cells.findIndex((c) => c.q === 6 && c.r === 0);
  assert.equal(cellInDirection(cells, rightEdge, 1, 0), rightEdge);
});
