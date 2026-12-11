// Geometry and colours for the hexagon colour wheel (a "honeycomb" of
// hexagonal cells). White sits in the middle; going outwards the colours
// get stronger, and going around the hue changes. No dependencies.

const SQRT3 = Math.sqrt(3);

/**
 * The cells of a honeycomb with `rings` rings around the centre cell
 * (6 rings = 127 cells). x and y are in units of the cell size (centre to
 * corner), with y pointing down. hue is in degrees (0 = red, at the top,
 * going clockwise); sat goes from 0 in the centre to 1 at the edge.
 */
export function hexWheelCells(rings = 6) {
  const cells = [];
  for (let r = -rings; r <= rings; r++) {
    for (let q = -rings; q <= rings; q++) {
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (ring > rings) continue;
      const x = SQRT3 * (q + r / 2);
      const y = 1.5 * r;
      const hue = ring ? (((Math.atan2(x, -y) * 180) / Math.PI) + 360) % 360 : 0;
      cells.push({ q, r, ring, x, y, hue, sat: ring / rings });
    }
  }
  return cells;
}

/** The SVG points of a pointy-topped hexagon. */
export function hexPoints(cx, cy, size) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    pts.push(`${(cx + size * Math.cos(a)).toFixed(2)},${(cy + size * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** #rrggbb for hue (degrees), saturation and value (0-1). */
export function hsvToHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** The colour of a wheel cell; brightness 1 is the full-strength wheel. */
export const wheelCellColor = (cell, brightness = 1) => hsvToHex(cell.hue, cell.sat, brightness);

function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

const HUE_NAMES = [
  [12, 'red'], [38, 'orange'], [52, 'amber'], [68, 'yellow'], [95, 'lime'], [150, 'green'], [178, 'teal'],
  [195, 'cyan'], [212, 'sky blue'], [245, 'blue'], [265, 'indigo'], [290, 'purple'], [318, 'magenta'],
  [345, 'pink'], [360, 'red'],
];

/** A plain name for a colour, such as "light blue" or "dark green", for labels and screen readers. */
export function colorName(hex) {
  const { h, s, v } = hexToHsv(hex);
  if (s < 0.1) {
    if (v > 0.95) return 'white';
    if (v > 0.7) return 'light gray';
    if (v > 0.4) return 'gray';
    if (v > 0.15) return 'dark gray';
    return 'black';
  }
  const name = HUE_NAMES.find(([end]) => h < end)[1];
  if (v < 0.55) return `dark ${name}`;
  if (s < 0.3) return `pale ${name}`;
  if (s < 0.6) return `light ${name}`;
  return name;
}

/** Black or white, whichever reads better on top of `hex`. */
export function textColorFor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25 ? '#000000' : '#ffffff';
}

/**
 * For arrow keys: the index of the nearest cell in direction (dx, dy) from
 * cells[from], or `from` at the edge of the wheel. Moving up or down, two
 * cells are equally near (the rows are staggered); `preferX` picks the one
 * closer to that x, so repeated presses go straight instead of drifting.
 */
export function cellInDirection(cells, from, dx, dy, preferX = cells[from].x) {
  const a = cells[from];
  let best = from;
  let bestKey = [Infinity, Infinity];
  for (let i = 0; i < cells.length; i++) {
    const vx = cells[i].x - a.x;
    const vy = cells[i].y - a.y;
    const dist = Math.hypot(vx, vy);
    if (!dist) continue;
    // Less than 60° away from the direction asked for.
    if ((vx * dx + vy * dy) / (dist * Math.hypot(dx, dy)) < 0.5 + 1e-6) continue;
    const key = [Math.round(dist * 1e6), Math.abs(cells[i].x - preferX)];
    if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1] - 1e-9)) {
      bestKey = key;
      best = i;
    }
  }
  return best;
}
