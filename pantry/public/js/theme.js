// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.ptApplyTheme), using the same keys.
export const PALETTES = {
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  basil: { label: 'Basil', swatch: ['#2f6b3a', '#8fd19e'] },
  tomato: { label: 'Tomato', swatch: ['#b23a24', '#f29a85'] },
  plum: { label: 'Plum', swatch: ['#7a3e78', '#d9a6d6'] },
};

const KEYS = { palette: 'pantry:palette', mode: 'pantry:mode' };
const DEFAULTS = { palette: 'ocean', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.ptApplyTheme?.();
}
