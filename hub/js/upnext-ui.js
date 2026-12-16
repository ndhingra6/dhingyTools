// The home page's "Coming up" panel and the badges on the tiles. The logic
// is in upnext.js; TOOLS (tool colours) comes from index.html.
import { comingUp, badges, whenText, todayISO } from './upnext.js';

const SHOW = 6;
const KEY = 'dt-upnext';
const panel = document.getElementById('upnext');
const list = document.getElementById('upnext-list');
const more = document.getElementById('upnext-more');
const toggle = document.getElementById('upnext-toggle');
const count = document.getElementById('upnext-count');
let showAll = false;

const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const getPref = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const setPref = v => { try { localStorage.setItem(KEY, v); } catch { /* storage blocked */ } };
// TOOLS is a top-level const in index.html's classic script: global, but not a property of window.
const toolColor = name => (typeof TOOLS !== 'undefined' ? TOOLS : []).find(t => t.name === name)?.color || '';

function row(item, today) {
  const a = el('a', { class: `un-item ${item.level}`, href: item.url || item.source.url, target: '_blank', rel: 'noopener' });
  const color = toolColor(item.source.name);
  if (color) a.style.setProperty('--tool', color);
  const main = el('span', { class: 'un-main' });
  main.append(el('span', { class: 'un-title' }, item.title),
    el('span', { class: 'un-sub' }, [item.source.name, item.detail].filter(Boolean).join(' · ')));
  a.append(el('span', { class: 'un-dot', 'aria-hidden': 'true' }), main, el('span', { class: 'un-when' }, whenText(item, today)));
  const li = el('li');
  li.append(a);
  return li;
}

function renderBadges(items) {
  const b = badges(items);
  for (const card of document.querySelectorAll('#grid .card')) {
    card.querySelector('.un-badge')?.remove();
    const x = b[card.dataset.name];
    if (!x) continue;
    const text = x.late ? `${x.late} late` : `${x.today} today`;
    const badge = el('span', { class: `un-badge${x.late ? ' late' : ''}`, title: [x.late ? `${x.late} late` : '', x.today ? `${x.today} due today` : ''].filter(Boolean).join(', ') }, text);
    card.appendChild(badge);
  }
}

export function render() {
  const today = todayISO();
  const items = comingUp(localStorage, today);
  renderBadges(items);
  panel.hidden = items.length === 0;
  if (!items.length) return;
  const open = getPref() !== 'closed';
  panel.classList.toggle('closed', !open);
  toggle.setAttribute('aria-expanded', String(open));
  const late = items.filter(x => x.level === 'late').length;
  count.textContent = late ? `${items.length} · ${late} late` : String(items.length);
  const shown = showAll ? items : items.slice(0, SHOW);
  list.replaceChildren(...shown.map(x => row(x, today)));
  more.hidden = items.length <= SHOW;
  more.textContent = showAll ? 'Show less' : `Show ${items.length - SHOW} more`;
}

toggle.onclick = () => { setPref(getPref() === 'closed' ? 'open' : 'closed'); render(); };
more.onclick = () => { showAll = !showAll; render(); };

render();
// Coming back from a tool's tab, or a tool changed in another tab: refresh.
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
addEventListener('storage', e => { if (e.key && e.key !== KEY && !e.key.startsWith('dt-')) render(); });
// The home page's Quick add saved something (in this tab, so no storage event).
document.addEventListener('dt-data-changed', render);
// The date rolls over at midnight.
setInterval(render, 10 * 60_000);
