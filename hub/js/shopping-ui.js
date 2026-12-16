// The shopping list page (hub/shopping.html). The logic is in shopping.js.
import { shoppingSections, tickProjectPart, asText, loadMine, saveMine, storeCounts, forStore, setStore, savedStore, addStore, removeStore, NO_STORE } from './shopping.js';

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
// The store whose list is showing ('' for all, NO_STORE for no store). Not
// saved: the list opens on All each time.
let shop = '';
const update = fn => { const mine = loadMine(); fn(mine); saveMine(mine); render(); };

function setTick(key, on) {
  // A project part is ticked bought in Home Maintenance itself, so its cost is recorded.
  if (tickProjectPart(key, on)) { render(); return; }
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
  const stores = loadMine().stores;
  const pick = stores.length ? el('select', { class: 'store', 'aria-label': `Store for ${it.name}`, title: 'Which store you buy this at',
    onchange: e => update(mine => setStore(mine, it.name, e.target.value)) },
  el('option', { value: '' }, 'No store'), stores.map(st => el('option', { value: st, selected: st === it.store }, st))) : null;
  return el('li', { class: it.checked ? 'done' : '' }, el('label', {}, box, text), pick, rm);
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
    // Added while shopping one store's list: a new item goes on that store's
    // list, but an item that already has a store keeps it.
    const had = savedStore(mine, text);
    let note = '';
    if (shop && shop !== NO_STORE) {
      if (!had) setStore(mine, text, shop);
      else if (had !== shop) note = had === NO_STORE ? `Added. ${text} is set to no store, so it's under No store.` : `Added. ${text} is bought at ${had}, so it's on that list. Change its store to move it.`;
    }
    saveMine(mine); input.value = ''; render();
    $('status').textContent = note;
    $('list').querySelector('form.add input')?.focus();
  } }, el('input', { name: 'text', maxlength: 120, placeholder: 'Add something…', 'aria-label': 'Add something to the list', autocomplete: 'off' }), el('button', { class: 'btn primary', type: 'submit' }, 'Add')) : null;
  return el('section', {}, head, body, empty, add);
}

function storeBar(all, mine) {
  const chip = (value, label, left) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(shop === value),
    onclick: () => { shop = value; $('status').textContent = ''; render(); } }, label, left != null ? el('span', { class: 'n' }, String(left)) : null);
  const counts = storeCounts(all, mine.stores);
  const none = counts.pop();
  const edit = el('details', { class: 'edit-stores' }, el('summary', {}, 'Stores…'),
    el('ul', {}, mine.stores.map(st => el('li', {}, el('span', {}, st),
      el('button', { type: 'button', class: 'rm', 'aria-label': `Remove ${st}`, title: 'Remove this store', onclick: () => update(m => removeStore(m, st)) }, '✕')))),
    el('form', { class: 'add', onsubmit: e => {
      e.preventDefault();
      const name = e.target.elements.store.value;
      const mine = loadMine();
      // Not added: leave the text in the box so it can be fixed.
      if (!addStore(mine, name)) { $('status').textContent = name.trim() ? `${name.trim()} is already one of your stores.` : 'Type a store name first.'; return; }
      saveMine(mine); $('status').textContent = ''; render();
    } }, el('input', { name: 'store', maxlength: 40, placeholder: 'Add a store…', 'aria-label': 'Add a store', autocomplete: 'off' }), el('button', { class: 'btn', type: 'submit' }, 'Add')));
  const wasOpen = $('stores').querySelector('details')?.open;
  if (wasOpen) edit.open = true;
  $('stores').replaceChildren(el('div', { class: 'chips', role: 'group', 'aria-label': 'Shop one store at a time' },
    chip('', 'All'), counts.map(c => chip(c.store, c.store, c.left)), none.left || shop === NO_STORE ? chip(NO_STORE, 'No store', none.left) : null), edit);
}

function render() {
  const all = shoppingSections(localStorage);
  const mine = loadMine();
  if (shop && shop !== NO_STORE && !mine.stores.includes(shop)) shop = ''; // store removed
  sections = forStore(all, shop);
  storeBar(all, mine);
  const title = shop === NO_STORE ? 'No store set' : shop;
  $('title').textContent = title ? `Shopping list: ${title}` : 'Shopping list';
  document.title = `${title ? `${title} · ` : ''}Shopping list · dhingyTools`;
  $('list').replaceChildren(...sections.map(sectionEl));
  $('clear').textContent = shop ? `Clear ${shop === NO_STORE ? 'No store' : shop} ticks` : 'Clear all ticks';
  const shown = sections.flatMap(s => s.groups.flatMap(g => g.items));
  const done = shown.filter(i => i.checked).length;
  $('prog').style.width = shown.length ? `${(done / shown.length) * 100}%` : '0';
}

$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(asText(sections, shop)); $('status').textContent = 'Copied. Paste it into a message or your notes.'; }
  catch { $('status').textContent = 'Couldn’t copy here. Try Print instead.'; }
};
if (navigator.share) {
  $('share').hidden = false;
  $('share').onclick = () => navigator.share({ title: 'Shopping list', text: asText(sections, shop) }).catch(() => {});
}
$('print').onclick = () => print();
// With one store showing, only that store's ticks are cleared.
$('clear').onclick = () => {
  const mine = loadMine();
  if (shop) for (const it of sections.flatMap(s => s.groups.flatMap(g => g.items))) delete mine.checked[it.key];
  else mine.checked = {};
  saveMine(mine); render();
  $('status').textContent = `Ticks cleared${shop ? ` for ${shop === NO_STORE ? 'items with no store' : shop}` : ''} (ticks made in Meal Planner stay there).`;
};

render();
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
// Another tab changed a tool, or this list (the home page's Quick add and Running low add to it).
addEventListener('storage', () => render());
