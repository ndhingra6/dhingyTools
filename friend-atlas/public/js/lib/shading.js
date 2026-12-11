// Colours for the map's default state shading. There are two styles:
//
//   'gradient'  : the colour shifts a little from each state to the next,
//                 so the whole country fades from west to east. The colours
//                 are either the built-in 'rainbow' or 1 to 5 'custom'
//                 colours the person picks.
//   'patchwork' : neighbouring states always get different tints (the
//                 `tint` property written by scripts/build-data.mjs).
//
// No dependencies, so the tests can run it in Node.

export const STATE_COLOR_MODES = ['gradient', 'patchwork'];
export const DEFAULT_STATE_COLORS = 'gradient';
export const GRADIENT_PALETTES = ['rainbow', 'custom'];
export const MAX_GRADIENT_COLORS = 5;

// Hue (OKLCH degrees) at the west and east ends of the gradient, by theme.
// Light: coral, amber, green and teal on the way to blue. Dark: green, teal
// and blue to violet (warm colours turn muddy brown on the dark map).
export const GRADIENT_HUES = { light: [25, 265], dark: [150, 310] };

// The gradient runs west to east, tilted 20° so it also moves a little from
// north to south. Lightness and chroma stay fixed, so no state looks
// brighter than another; only the hue changes.
const TILT = (20 * Math.PI) / 180;
const LNG_SCALE = Math.cos((38 * Math.PI) / 180); // a degree of longitude is shorter than one of latitude
const TONE = {
  light: { l: 0.72, c: 0.13 },
  dark: { l: 0.76, c: 0.13 },
};
const themeKey = (theme) => (theme === 'dark' ? 'dark' : 'light');
// States outside the lower 48 take the colour of the nearest end.
const OUTLYING = new Set(['AK', 'HI', 'PR']);

// ---------- Geometry ----------

// Signed area and centroid of one ring of [lng, lat] pairs (shoelace formula).
function ringCentroid(ring) {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j];
    const [x1, y1] = ring[i];
    const cross = x0 * y1 - x1 * y0;
    a += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  }
  if (!a) return { area: 0, lng: ring[0][0], lat: ring[0][1] };
  return { area: Math.abs(a / 2), lng: x / (3 * a), lat: y / (3 * a) };
}

/** Centre of a state's largest piece of land, as {lng, lat}. */
export function stateAnchor(geometry) {
  const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  let best = null;
  for (const poly of polygons) {
    const c = ringCentroid(poly[0]);
    if (!best || c.area > best.area) best = c;
  }
  return { lng: best.lng, lat: best.lat };
}

const along = ({ lng, lat }) => lng * LNG_SCALE * Math.cos(TILT) - lat * Math.sin(TILT);

/**
 * Where each state sits on the gradient, from 0 (west) to 1 (east).
 * @param features GeoJSON features with properties.code
 * @returns Map of state code -> number
 */
export function gradientPositions(features) {
  const raw = new Map(features.map((f) => [f.properties.code, along(stateAnchor(f.geometry))]));
  const core = [...raw].filter(([code]) => !OUTLYING.has(code)).map(([, v]) => v);
  const min = Math.min(...core);
  const max = Math.max(...core);
  const out = new Map();
  for (const [code, v] of raw) out.set(code, Math.min(1, Math.max(0, (v - min) / (max - min || 1))));
  return out;
}

/** Hue in degrees for a gradient position. */
export function gradientHue(t, theme = 'light') {
  const [west, east] = GRADIENT_HUES[themeKey(theme)];
  return west + (east - west) * t;
}

/** The fill colour (#rrggbb) for a gradient position. */
export function gradientColor(t, theme = 'light') {
  const { l, c } = TONE[themeKey(theme)];
  return oklchToHex(l, c, gradientHue(t, theme));
}

// ---------- Custom colours ----------

/** Valid, distinct #rrggbb colours, at most MAX_GRADIENT_COLORS. */
export function normalizeColors(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const c of list) {
    if (typeof c !== 'string') continue;
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
    if (!m) continue;
    const hex = `#${(m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toLowerCase()}`;
    if (!out.includes(hex)) out.push(hex);
    if (out.length === MAX_GRADIENT_COLORS) break;
  }
  return out;
}

/** True when `gradient` ({palette, colors}) should use the person's own colours. */
export function usesCustomColors(gradient) {
  return gradient?.palette === 'custom' && normalizeColors(gradient.colors).length > 0;
}

// The colours the custom gradient blends through, west to east, in OKLab.
// One colour becomes a lighter-to-deeper fade of that colour.
function customStops(colors) {
  const labs = normalizeColors(colors).map(hexToOklab);
  if (labs.length !== 1) return labs;
  const [L, a, b] = labs[0];
  return [[Math.min(0.97, L + 0.14), a * 0.8, b * 0.8], [Math.max(0.25, L - 0.14), a, b]];
}

/** The fill colour for a gradient position, blending the given colours in order. */
export function customGradientColor(t, colors) {
  const stops = customStops(colors);
  if (!stops.length) return null;
  if (stops.length === 1) return oklabToHex(stops[0]);
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  return oklabToHex(stops[i].map((v, k) => v + (stops[i + 1][k] - v) * f));
}

/** The fill colour for a position, for a gradient setting ({palette, colors}). */
export function gradientFill(t, theme, gradient) {
  return usesCustomColors(gradient) ? customGradientColor(t, gradient.colors) : gradientColor(t, theme);
}

/** A CSS linear-gradient() that previews a gradient, for the Layers menu. */
export function gradientCss(theme = 'light', gradient = null, steps = 7) {
  const stops = [];
  for (let i = 0; i < steps; i++) stops.push(gradientFill(i / (steps - 1), theme, gradient));
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

// ---------- OKLCH -> sRGB ----------
// OKLCH keeps lightness even across hues (plain HSL makes yellow look much
// brighter than blue). Formulas from Björn Ottosson's OKLab definition.

const decode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** [L, a, b] in OKLab for a #rrggbb colour. */
export function hexToOklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => decode(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** #rrggbb for an OKLab colour (channels outside sRGB are clipped). */
export function oklabToHex([L, a, b]) {
  return `#${oklabToLinearRgb(L, a, b).map(encode).join('')}`;
}

function oklabToLinearRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
const encode = (v) => {
  const c = Math.min(1, Math.max(0, v));
  const srgb = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(srgb * 255).toString(16).padStart(2, '0');
};

/** #rrggbb for an OKLCH colour. Chroma is lowered if sRGB can't show it. */
export function oklchToHex(L, C, hueDeg) {
  const h = (hueDeg * Math.PI) / 180;
  const at = (c) => oklabToLinearRgb(L, c * Math.cos(h), c * Math.sin(h));
  let rgb = at(C);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = C;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    rgb = at(lo);
  }
  return `#${rgb.map(encode).join('')}`;
}
