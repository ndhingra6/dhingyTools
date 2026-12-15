// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.tpApplyTheme), using the same keys.
export const PALETTES = {
  teal: { label: 'Teal', swatch: ['#16697a', '#7fd0dc'] },
  plum: { label: 'Plum', swatch: ['#7a3b8f', '#d7a6e6'] },
  ocean: { label: 'Ocean', swatch: ['#225f99', '#8cc0ee'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'trip-planner:palette', mode: 'trip-planner:mode' };
const DEFAULTS = { palette: 'ocean', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.tpApplyTheme?.();
}
