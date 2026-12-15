// The home page's search box. The logic is in search.js.
import { buildIndex, search } from './search.js';

const box = document.getElementById('search');
const out = document.getElementById('search-results');
let index = null;
let results = [];
let active = -1;

const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const toolColor = name => (typeof TOOLS !== 'undefined' ? TOOLS : []).find(t => t.name === name)?.color || '';

function show() {
  const q = box.value.trim();
  if (!q) { out.hidden = true; box.setAttribute('aria-expanded', 'false'); return; }
  index ||= buildIndex(localStorage);
  results = search(index, q);
  active = results.length ? 0 : -1;
  out.replaceChildren(...(results.length ? results.map((r, i) => {
    const a = el('a', { class: 'sr-item', href: r.href, target: '_blank', rel: 'noopener', role: 'option', id: `sr-${i}`, 'aria-selected': String(i === active) });
    const c = toolColor(r.tool);
    if (c) a.style.setProperty('--tool', c);
    const main = el('span', { class: 'un-main' });
    main.append(el('span', { class: 'un-title' }, r.title), el('span', { class: 'un-sub' }, [r.kind, r.detail].filter(Boolean).join(' · ')));
    a.append(el('span', { class: 'un-dot', 'aria-hidden': 'true' }), main, el('span', { class: 'sr-tool' }, r.tool));
    return a;
  }) : [el('p', { class: 'sr-none' }, `Nothing found for “${q}” in your tools.`)]));
  out.hidden = false;
  box.setAttribute('aria-expanded', 'true');
  box.setAttribute('aria-activedescendant', active >= 0 ? `sr-${active}` : '');
}

function move(d) {
  if (!results.length) return;
  active = (active + d + results.length) % results.length;
  out.querySelectorAll('.sr-item').forEach((a, i) => a.setAttribute('aria-selected', String(i === active)));
  box.setAttribute('aria-activedescendant', `sr-${active}`);
  out.querySelector(`#sr-${active}`)?.scrollIntoView({ block: 'nearest' });
}

box.addEventListener('focus', () => { index = null; if (box.value.trim()) show(); });
box.addEventListener('input', show);
box.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
  else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); out.querySelector(`#sr-${active}`)?.click(); }
  else if (e.key === 'Escape') { box.value = ''; show(); box.blur(); }
});
document.addEventListener('pointerdown', e => { if (!out.hidden && !out.contains(e.target) && e.target !== box) { out.hidden = true; box.setAttribute('aria-expanded', 'false'); } });
// "/" jumps to the search box, as in the tools.
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  e.preventDefault(); box.focus();
});
