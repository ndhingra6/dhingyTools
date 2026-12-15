// The shopping list page (hub/shopping.html). The logic is in shopping.js.
import { shoppingSections, asText, loadMine, saveMine } from './shopping.js';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
  return n;
};
const uid = () => (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
let sections = [];

function setTick(key, on) {
  const mine = loadMine();
  if (on) mine.checked[key] = true; else delete mine.checked[key];
  saveMine(mine);
  render();
}

function itemRow(it, section) {
  const fromTool = section.id === 'meal-planner' && it.checked && !loadMine().checked[it.key];
  const box = el('input', { type: 'checkbox', checked: it.checked, disabled: fromTool, title: fromTool ? 'Ticked in Meal Planner' : false, onchange: e => setTick(it.key, e.target.checked) });
  const text = el('span', { class: 'it' }, el('span', { class: 'name' }, it.name), it.amount ? el('span', { class: 'amt' }, it.amount) : null,
    it.note ? el('span', { class: 'note' }, it.note) : null);
  const rm = section.id === 'mine' ? el('button', { type: 'button', class: 'rm', 'aria-label': `Remove ${it.name}`, title: 'Remove', onclick: e => {
    e.preventDefault();
    const mine = loadMine();
    mine.extras = mine.extras.filter(x => x.id !== it.id);
    delete mine.checked[it.key];
    saveMine(mine); render();
  } }, '✕') : null;
  return el('li', { class: it.checked ? 'done' : '' }, el('label', {}, box, text, rm));
}

function sectionEl(s) {
  const count = s.groups.reduce((a, g) => a + g.items.length, 0);
  const head = el('div', { class: 'sec-head' }, el('h2', {}, s.name), s.url ? el('a', { href: `../${s.url}`, target: '_blank', rel: 'noopener' }, 'Open the tool') : null);
  const body = s.groups.filter(g => g.items.length).map(g => [g.title ? el('h3', {}, g.title) : null, el('ul', {}, g.items.map(it => itemRow(it, s)))]);
  const empty = !count ? el('p', { class: 'empty' }, s.note || (s.id === 'mine' ? 'Anything else, like paper towels or batteries.' : 'Nothing to buy.')) : null;
  const add = s.id === 'mine' ? el('form', { class: 'add', onsubmit: e => {
    e.preventDefault();
    const input = e.target.elements.text;
    const text = input.value.trim();
    if (!text) return;
    const mine = loadMine();
    mine.extras.push({ id: uid(), text });
    saveMine(mine); input.value = ''; render();
    $('list').querySelector('form.add input')?.focus();
  } }, el('input', { name: 'text', maxlength: 120, placeholder: 'Add something…', 'aria-label': 'Add something to the list', autocomplete: 'off' }), el('button', { class: 'btn primary', type: 'submit' }, 'Add')) : null;
  return el('section', {}, head, body, empty, add);
}

function render() {
  sections = shoppingSections(localStorage);
  $('list').replaceChildren(...sections.map(sectionEl));
  const all = sections.flatMap(s => s.groups.flatMap(g => g.items));
  const done = all.filter(i => i.checked).length;
  $('prog').style.width = all.length ? `${(done / all.length) * 100}%` : '0';
}

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(asText(sections)); $('status').textContent = 'Copied. Paste it into a message or your notes.'; }
  catch { $('status').textContent = 'Couldn’t copy here. Try Print instead.'; }
};
if (navigator.share) {
  $('share').hidden = false;
  $('share').onclick = () => navigator.share({ title: 'Shopping list', text: asText(sections) }).catch(() => {});
}
$('print').onclick = () => print();
$('clear').onclick = () => { const mine = loadMine(); mine.checked = {}; saveMine(mine); render(); $('status').textContent = 'Ticks cleared (ticks made in Meal Planner stay there).'; };

render();
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
// Another tab changed a tool, or this list (the home page's Quick add and Running low add to it).
addEventListener('storage', () => render());
