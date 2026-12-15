// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.btApplyTheme), using the same keys.
export const PALETTES = {
  gold: { label: 'Gold', swatch: ['#8a6100', '#e3b341'] },
  green: { label: 'Green', swatch: ['#1f6f43', '#7fd3a3'] },
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'budget-tracker:palette', mode: 'budget-tracker:mode' };
const DEFAULTS = { palette: 'gold', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.btApplyTheme?.();
}
