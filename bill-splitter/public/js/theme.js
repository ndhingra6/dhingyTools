// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.bsApplyTheme), using the same keys.
export const PALETTES = {
  indigo: { label: 'Indigo', swatch: ['#4553b8', '#a9b4f5'] },
  teal: { label: 'Teal', swatch: ['#16697a', '#7fd0dc'] },
  plum: { label: 'Plum', swatch: ['#7a3b8f', '#d7a6e6'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'bill-splitter:palette', mode: 'bill-splitter:mode' };
const DEFAULTS = { palette: 'indigo', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.bsApplyTheme?.();
}
