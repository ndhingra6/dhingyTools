// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.stApplyTheme), using the same keys.
export const PALETTES = {
  indigo: { label: 'Indigo', swatch: ['#4b43c4', '#a7a1f0'] },
  teal: { label: 'Teal', swatch: ['#0f6e68', '#72cfc4'] },
  plum: { label: 'Plum', swatch: ['#8a3b78', '#e3a3d4'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'subscription-tracker:palette', mode: 'subscription-tracker:mode' };
const DEFAULTS = { palette: 'indigo', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.stApplyTheme?.();
}
