// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.pcApplyTheme), using the same keys.
export const PALETTES = {
  orange: { label: 'Orange', swatch: ['#b0480c', '#f5a05a'] },
  green: { label: 'Green', swatch: ['#1f6f43', '#7fd3a3'] },
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: '3dp-cost:palette', mode: '3dp-cost:mode' };
const DEFAULTS = { palette: 'orange', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.pcApplyTheme?.();
}
