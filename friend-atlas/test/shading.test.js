import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  STATE_COLOR_MODES, DEFAULT_STATE_COLORS, GRADIENT_HUES, GRADIENT_PALETTES, MAX_GRADIENT_COLORS, stateAnchor,
  gradientPositions, gradientHue, gradientColor, gradientCss, gradientFill, customGradientColor, usesCustomColors,
  normalizeColors, hexToOklab, oklabToHex, oklchToHex,
} from '../public/js/lib/shading.js';

const states = JSON.parse(readFileSync(new URL('../public/data/us-states.geojson', import.meta.url)));
const positions = gradientPositions(states.features);

// States that share a stretch of border (at least two boundary points; the
// Four Corners states only touch at one).
function neighbourPairs() {
  const points = new Map();
  for (const f of states.features) {
    const set = new Set();
    const walk = (c) => (typeof c[0] === 'number' ? set.add(c.join()) : c.forEach(walk));
    walk(f.geometry.coordinates);
    points.set(f.properties.code, set);
  }
  const codes = [...points.keys()];
  const pairs = [];
  for (let i = 0; i < codes.length; i++) {
    for (let j = i + 1; j < codes.length; j++) {
      let shared = 0;
      for (const p of points.get(codes[i])) if (points.get(codes[j]).has(p) && ++shared >= 2) break;
      if (shared >= 2) pairs.push([codes[i], codes[j]]);
    }
  }
  return pairs;
}

test('OKLCH conversion gives the expected sRGB colours', () => {
  assert.equal(oklchToHex(1, 0, 0), '#ffffff');
  assert.equal(oklchToHex(0, 0, 0), '#000000');
  assert.equal(oklchToHex(0.627955, 0.257683, 29.2339), '#ff0000');
  const grey = oklchToHex(0.5, 0, 123);
  assert.match(grey, /^#([0-9a-f]{2})\1\1$/, 'zero chroma is grey whatever the hue');
  // Out of gamut: chroma is lowered instead of clipping one channel.
  assert.match(oklchToHex(0.9, 0.4, 140), /^#[0-9a-f]{6}$/);
});

test('the gradient runs west to east', () => {
  assert.deepEqual(STATE_COLOR_MODES, ['gradient', 'patchwork']);
  assert.equal(DEFAULT_STATE_COLORS, 'gradient');
  assert.equal(positions.size, states.features.length);
  for (const t of positions.values()) assert.ok(t >= 0 && t <= 1);
  const order = ['WA', 'NV', 'CO', 'KS', 'IL', 'OH', 'PA', 'MA'].map((c) => positions.get(c));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(positions.get('WA'), 0);
  assert.equal(positions.get('ME'), 1);
  // Outside the lower 48: the nearest end.
  assert.equal(positions.get('AK'), 0);
  assert.equal(positions.get('HI'), 0);
  assert.equal(positions.get('PR'), 1);
  // Michigan's anchor is on its larger, lower peninsula.
  const mi = stateAnchor(states.features.find((f) => f.properties.code === 'MI').geometry);
  assert.ok(mi.lat > 42 && mi.lat < 44.5 && mi.lng > -86 && mi.lng < -83, JSON.stringify(mi));
});

test('neighbouring states get similar colours, and the country spans the whole range', () => {
  const pairs = neighbourPairs();
  assert.ok(pairs.length > 100, `found ${pairs.length} borders`);
  for (const theme of ['light', 'dark']) {
    const steps = pairs.map(([a, b]) => Math.abs(gradientHue(positions.get(a), theme) - gradientHue(positions.get(b), theme)));
    steps.sort((x, y) => x - y);
    const [west, east] = GRADIENT_HUES[theme];
    const range = Math.abs(east - west);
    assert.ok(steps.at(-1) < range * 0.22, `${theme}: biggest step ${steps.at(-1).toFixed(1)}°`);
    assert.ok(steps[Math.floor(steps.length / 2)] < range * 0.08, `${theme}: typical step`);
    const hues = [...positions.values()].map((t) => gradientHue(t, theme));
    assert.equal(Math.max(...hues) - Math.min(...hues), range);
  }
});

test('colours differ by theme and preview as a CSS gradient', () => {
  for (const theme of ['light', 'dark']) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) assert.match(gradientColor(t, theme), /^#[0-9a-f]{6}$/);
  }
  assert.notEqual(gradientColor(0, 'light'), gradientColor(0, 'dark'));
  assert.equal(gradientColor(0.3, 'anything else'), gradientColor(0.3, 'light'));
  assert.match(gradientCss('dark'), /^linear-gradient\(90deg, (#[0-9a-f]{6}, ){6}#[0-9a-f]{6}\)$/);
});

test('custom colours: cleaned up, blended west to east, one colour fades', () => {
  assert.deepEqual(normalizeColors(['#ABC', 'ff0000', '#ff0000', 'nope!', 7, '#123456', '#000', '#fff', '#0f0']),
    ['#aabbcc', '#ff0000', '#123456', '#000000', '#ffffff']);
  assert.deepEqual(normalizeColors('not a list'), []);
  assert.equal(oklabToHex(hexToOklab('#3b82f6')), '#3b82f6');
  assert.equal(customGradientColor(0, ['#ff0000', '#0000ff']), '#ff0000');
  assert.equal(customGradientColor(1, ['#ff0000', '#0000ff']), '#0000ff');
  assert.equal(customGradientColor(0.5, ['#ff0000', '#00ff00', '#0000ff']), '#00ff00');
  // One colour: lighter in the west, deeper in the east.
  const [west, east] = [0, 1].map((t) => hexToOklab(customGradientColor(t, ['#2563eb']))[0]);
  assert.ok(west > hexToOklab('#2563eb')[0] && east < hexToOklab('#2563eb')[0]);
  // Rainbow unless there are custom colours to use.
  assert.equal(usesCustomColors({ palette: 'custom', colors: [] }), false);
  assert.equal(gradientFill(0.3, 'light', { palette: 'custom', colors: [] }), gradientColor(0.3, 'light'));
  assert.equal(gradientFill(0.3, 'dark', { palette: 'rainbow', colors: ['#ff0000'] }), gradientColor(0.3, 'dark'));
  assert.equal(gradientFill(0, 'dark', { palette: 'custom', colors: ['#ff0000', '#00ff00'] }), '#ff0000');
  assert.equal(gradientCss('light', { palette: 'custom', colors: ['#ff0000', '#0000ff'] }, 2), 'linear-gradient(90deg, #ff0000, #0000ff)');
  assert.deepEqual(GRADIENT_PALETTES, ['rainbow', 'custom']);
  assert.equal(MAX_GRADIENT_COLORS, 5);
});
