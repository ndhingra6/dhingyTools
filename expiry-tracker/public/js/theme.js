// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.etApplyTheme), using the same keys.
export const PALETTES = {
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  green: { label: 'Green', swatch: ['#1f6f43', '#7fd3a3'] },
  orange: { label: 'Orange', swatch: ['#b0480c', '#f5a05a'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'expiry-tracker:palette', mode: 'expiry-tracker:mode' };
const DEFAULTS = { palette: 'ocean', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.etApplyTheme?.();
}
