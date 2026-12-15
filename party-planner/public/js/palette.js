// The dhingyTools home page's colours (same palettes and keys as index.html and
// hub/shopping.html), applied before the page paints. A classic script, not a module.
const PALETTES = {
  sage:     { label: "Sage",     light: { accent: "#3f7d6e", soft: "#dcebe6", bg: "#f4f6f3", s2: "#eef2ee" }, dark: { accent: "#7cc0ad", soft: "#24403a", bg: "#151b19", surface: "#1e2623", s2: "#26302c" } },
  ocean:    { label: "Ocean",    light: { accent: "#2f6f9f", soft: "#dbe8f3", bg: "#f3f6f9", s2: "#eaf0f6" }, dark: { accent: "#7fb6e0", soft: "#1f3a50", bg: "#141a20", surface: "#1b232b", s2: "#232d37" } },
  lavender: { label: "Lavender", light: { accent: "#6a5aa8", soft: "#e6e1f5", bg: "#f6f5fa", s2: "#efedf6" }, dark: { accent: "#b3a6ea", soft: "#352e55", bg: "#18161f", surface: "#201d29", s2: "#2a2735" } },
  rose:     { label: "Rose",     light: { accent: "#a8506a", soft: "#f5e0e6", bg: "#faf5f6", s2: "#f5ecee" }, dark: { accent: "#e79bb1", soft: "#4a2632", bg: "#1d1618", surface: "#261d20", s2: "#33282b" } },
  amber:    { label: "Amber",    light: { accent: "#a8661f", soft: "#f6e7d2", bg: "#faf7f1", s2: "#f4eee3" }, dark: { accent: "#e8b06a", soft: "#46331c", bg: "#1c1914", surface: "#25211a", s2: "#322c22" } },
  slate:    { label: "Slate",    light: { accent: "#4a5868", soft: "#e2e7ed", bg: "#f4f5f7", s2: "#eceff3" }, dark: { accent: "#a9b7c8", soft: "#2c3440", bg: "#16181c", surface: "#1e2126", s2: "#282c33" } }
};
(() => {
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const palette = PALETTES[get("dt-palette")] ? get("dt-palette") : "sage";
  const mode = ["light", "dark"].includes(get("dt-mode")) ? get("dt-mode") : "auto";
  const apply = () => {
    const dark = mode === "dark" || (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    const p = PALETTES[palette][dark ? "dark" : "light"], r = document.documentElement;
    r.dataset.theme = dark ? "dark" : "light";
    r.style.setProperty("--accent", p.accent); r.style.setProperty("--accent-soft", p.soft);
    r.style.setProperty("--bg", p.bg); r.style.setProperty("--surface-2", p.s2);
    r.style.setProperty("--surface", dark ? p.surface : "#ffffff");
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", apply);
  apply();
})();
