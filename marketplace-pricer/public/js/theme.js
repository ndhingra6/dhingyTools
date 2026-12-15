// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.mpApplyTheme), using the same keys.
export const PALETTES = {
  teal: { label: 'Teal', swatch: ['#0d7368', '#6fd3c2'] },
  orange: { label: 'Orange', swatch: ['#b0480c', '#f5a05a'] },
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'mkt-pricer:palette', mode: 'mkt-pricer:mode' };
const DEFAULTS = { palette: 'teal', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.mpApplyTheme?.();
}
