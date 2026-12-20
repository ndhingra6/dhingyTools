// Colour scheme and light/dark. index.html applies the saved choice before
// the page paints (window.qlApplyTheme), using the same keys.
export const PALETTES = {
  indigo: { label: 'Indigo', swatch: ['#3f4bb8', '#a3adf5'] },
  teal: { label: 'Teal', swatch: ['#0f6e6a', '#7fd6cf'] },
  graphite: { label: 'Graphite', swatch: ['#3b4656', '#b4bfcd'] },
};

const KEYS = { palette: 'quant-lab:palette', mode: 'quant-lab:mode' };
const DEFAULTS = { palette: 'indigo', mode: 'auto' };

export function getPref(name) {
  try { return localStorage.getItem(KEYS[name]) || DEFAULTS[name]; } catch { return DEFAULTS[name]; }
}
export function setPref(name, value) {
  try { localStorage.setItem(KEYS[name], value); } catch { /* storage blocked */ }
  window.qlApplyTheme?.();
}
