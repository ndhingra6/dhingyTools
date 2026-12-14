// Colour theme, light/dark and decorations. index.html applies the saved
// choice before the page paints (window.gpApplyTheme), using the same keys.
export const PALETTES = {
  evergreen: { label: 'Evergreen', dots: ['#2f5e4b', '#b08a3e', '#9b2f3e'] },
  cranberry: { label: 'Cranberry', dots: ['#8f2d3e', '#b08a3e', '#2f5e4b'] },
  frost: { label: 'Frost', dots: ['#2f5878', '#a3b2c2', '#9b2f3e'] },
  champagne: { label: 'Champagne', dots: ['#7d5d24', '#d2b06a', '#8f2d3e'] },
};

const KEYS = { palette: 'gift-planner:palette', mode: 'gift-planner:mode', decor: 'gift-planner:decor' };
const DEFAULTS = { palette: 'evergreen', mode: 'auto', decor: 'on' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
}
export function applyTheme() {
  window.gpApplyTheme?.();
  document.dispatchEvent(new Event('gp-theme'));
}
