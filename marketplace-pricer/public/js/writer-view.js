// The Listing writer page: paste things to sell, and Claude writes eBay and
// Facebook Marketplace titles, a description and three price tiers from comps.
import { store, money, rerender } from './ctx.js';
import { h, icon, button, toast, plural, field } from './ui.js';
import { CONDITIONS, CATEGORIES } from './pricing.js';
import {
  SITES, TIERS, MAX_LINES, getKey, setKey, loadResults, saveResults, parseLines, itemLine,
  writeListings, estimateCost, guessCost, ebayText, facebookText, toItem,
} from './writer.js';

const AREA_KEY = 'mkt-pricer:writer-area';
const COUNTRY = { USD: 'US', CAD: 'CA', GBP: 'GB', AUD: 'AU', NZD: 'NZ', INR: 'IN', JPY: 'JP', CHF: 'CH', SEK: 'SE', NOK: 'NO', DKK: 'DK', SGD: 'SG', HKD: 'HK', MXN: 'MX', BRL: 'BR', ZAR: 'ZA', AED: 'AE' };
const prefs = {
  get(k, d = '') { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* blocked */ } },
};

let draft = '';
/** Lines filled in from saved items, so their listing can update that item. */
const fromItems = new Map();
let sites = { ebay: true, facebook: true };
let area = prefs.get(AREA_KEY);
let editingKey = false;
let run = null; // { progress, controller } while writing
let lastError = '';
let { results, usage } = loadResults();
const tierPick = new Map(); // ref + line → chosen tier

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Couldn’t copy here. Select the text and copy it yourself.'); }
}
const lineKey = l => `${l.ref}:${l.line}`;
const persist = () => saveResults(results, usage);

// ---------- API key ----------

function keyCard() {
  const key = getKey();
  if (key && !editingKey) {
    return h('p', { class: 'muted small key-line' }, icon('check'),
      ' The writer is on: your Anthropic API key is saved in this browser, and each run is charged to your Anthropic account. ',
      h('button', { type: 'button', class: 'linkish', onclick: () => { editingKey = true; rerender(); } }, 'Change or remove'));
  }
  const box = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'sk-ant-…', 'data-key': 'apikey', 'aria-label': 'Anthropic API key' });
  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('gear'), 'Turn on the writer (optional)')),
    h('p', { class: 'small' }, h('strong', null, 'Off unless you add a key. It costs money: '),
      'each run is charged to your own Anthropic account, usually about 5–10¢ an item. Without a key, Marketplace Pricer is free and never contacts Anthropic.'),
    h('p', { class: 'muted small' }, 'Get a key at ',
      h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener noreferrer' }, 'console.anthropic.com'),
      ' → API keys. It stays in this browser only and is never put in a backup. Gift Planner’s key isn’t used here; each tool needs its own.'),
    h('form', { class: 'key-form', onsubmit: e => {
      e.preventDefault();
      const v = box.value.trim();
      if (!v) return;
      if (!/^sk-ant-/.test(v)) { toast('That doesn’t look like an Anthropic API key (they start with sk-ant-).'); return; }
      setKey(v); editingKey = false; toast('Key saved. The writer is on.'); rerender();
    } }, box, button('Save key', { kind: 'primary', type: 'submit' }),
    key ? button('Remove key', { kind: 'ghost danger-text', onclick: () => { setKey(''); editingKey = false; toast('Key removed. The writer is off.'); rerender(); } }) : null,
    key ? button('Cancel', { kind: 'ghost', onclick: () => { editingKey = false; rerender(); } }) : null));
}

// ---------- The list ----------

function fillFromItems(box) {
  const have = new Set(parseLines(draft).map(l => l.text));
  const open = store.state.items.filter(i => i.status !== 'sold' && !i.quick);
  const add = [];
  for (const it of open) {
    const line = itemLine(it);
    if (have.has(line)) continue;
    fromItems.set(line, it.id);
    add.push(line);
  }
  if (!add.length) { toast(open.length ? 'Your unsold items are already in the list.' : 'Nothing is for sale yet.'); return; }
  draft = [draft.trim(), ...add].filter(Boolean).join('\n');
  box.value = draft;
  rerender();
}

function linesToSend() {
  return parseLines(draft).map(l => ({ ...l, itemId: fromItems.get(l.text) || null }));
}

async function start() {
  const key = getKey();
  if (!key) return;
  const lines = linesToSend();
  const chosen = Object.keys(SITES).filter(s => sites[s]);
  const controller = new AbortController();
  run = { progress: 'Starting…', controller };
  lastError = '';
  rerender();
  try {
    const st = store.state.settings;
    const res = await writeListings({
      apiKey: key, lines, sites: chosen, currency: st.currency, area: area.trim(), country: COUNTRY[st.currency] || '',
      signal: controller.signal,
      onProgress: p => { if (run) { run.progress = p; rerender(); } },
      onBatch: got => {
        // Newest run first; a line written again replaces its old listing.
        const fresh = new Set(got.map(l => l.line));
        results = [...got, ...results.filter(r => !fresh.has(r.line))];
        persist();
        rerender();
      },
    });
    usage = res.usage;
    persist();
    const cost = estimateCost(res.usage);
    const bits = [`Wrote ${plural(res.listings.length, 'listing')}`];
    if (cost > 0) bits.push(`about ${cost < 0.01 ? 'under 1¢' : `$${cost.toFixed(2)}`}`);
    toast(bits.join(' · '));
    if (res.missing.length) {
      lastError = `${res.error ? `${res.error} ` : ''}${plural(res.missing.length, 'line')} didn’t get a listing and ${res.missing.length === 1 ? 'is' : 'are'} still in the box: try ${res.missing.length === 1 ? 'it' : 'them'} again.`;
      draft = res.missing.map(l => l.text).join('\n');
    } else {
      draft = '';
    }
  } catch (err) {
    lastError = err.message;
  } finally {
    run = null;
    rerender();
  }
}

function inputCard() {
  const key = getKey();
  const lines = parseLines(draft);
  const extra = String(draft).split(/\r?\n/).filter(x => x.trim()).length > MAX_LINES;
  const anySite = Object.values(sites).some(Boolean);
  const guess = guessCost(lines.length);
  const box = h('textarea', {
    rows: 7, 'data-key': 'writer', disabled: !!run,
    placeholder: 'Nintendo Switch Lite, turquoise, with charger and case\nIKEA Kallax 4x4 shelf, white, good condition\nLevi’s 501 jeans 32x32, barely worn\nDeWalt 20V drill with 2 batteries',
    oninput: e => { draft = e.target.value; rerender(); },
  }, draft);

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('list'), 'What are you selling?'), h('span', { class: 'spacer' }),
      button('Fill in my unsold items', { kind: 'small ghost', ico: 'plus', disabled: !!run, onclick: () => fillFromItems(box) })),
    h('p', { class: 'muted small' }, `One thing per line, up to ${MAX_LINES}. Add the brand, model, size, condition and what’s included: the more detail, the closer the comps.`),
    box,
    h('div', { class: 'grid2 writer-opts' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Selling on'),
        h('div', { class: 'row-actions' }, Object.entries(SITES).map(([k, label]) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: sites[k], disabled: !!run, onchange: e => { sites = { ...sites, [k]: e.target.checked }; rerender(); } }),
          h('span', null, label))))),
      field('Your area (optional)', h('input', {
        type: 'text', maxlength: 60, 'data-key': 'area', value: area, disabled: !!run, placeholder: 'e.g. Austin, TX',
        oninput: e => { area = e.target.value; prefs.set(AREA_KEY, area.trim()); },
      }), 'For local Facebook prices. A city is plenty; never your street.')),
    extra ? h('p', { class: 'field-hint warn' }, `Only the first ${MAX_LINES} lines are written at a time.`) : null,
    h('div', { class: 'row-actions' },
      run
        ? [button('Stop', { ico: 'x', onclick: () => run?.controller.abort() }), h('span', { class: 'muted small writer-progress', 'aria-live': 'polite' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), run.progress)]
        : [button(lines.length > 1 ? `Write ${lines.length} listings` : 'Write listing', { kind: 'primary', ico: 'sparkle', disabled: !key || !lines.length || !anySite, onclick: start }),
          !key ? h('span', { class: 'muted small' }, 'Off until you add a key above.') : lines.length ? h('span', { class: 'muted small' }, `Usually ${lines.length * 20 < 60 ? 'under a minute' : `${Math.ceil(lines.length / 3)} minutes or so`} and about $${guess.low.toFixed(2)}–$${guess.high.toFixed(2)}, charged to your Anthropic account.`) : null]),
    lastError ? h('p', { class: 'field-hint warn', role: 'alert' }, lastError) : null,
    h('details', { class: 'more how' },
      h('summary', null, 'How does it work?'),
      h('ul', { class: 'how-list' },
        h('li', null, 'Claude searches the web for recent sold prices (eBay sold listings first) and current asking prices on eBay, Facebook Marketplace, Mercari and OfferUp, then writes the titles and description and picks three prices.'),
        h('li', null, 'It only lists comps it actually found, with links, so you can check them. Facebook Marketplace listings are mostly hidden from search, so its prices lean on eBay and the other sites.'),
        h('li', null, 'Only the lines you paste, the sites you tick, your area and your currency are sent to Anthropic. Your photos, lowest prices and sales are not.'),
        h('li', null, 'Results are kept in this browser until you clear them. Nothing is added to your items until you press “Add to my items”.'))));
}

// ---------- Results ----------

function tierPicker(l) {
  const k = lineKey(l);
  const chosen = tierPick.get(k) || 'market';
  return h('div', { class: 'tiers', role: 'radiogroup', 'aria-label': `Price for ${l.name}` }, Object.entries(TIERS).map(([t, info]) => h('button', {
    type: 'button', role: 'radio', 'aria-checked': String(chosen === t), class: `tier${chosen === t ? ' on' : ''}`, title: info.hint,
    onclick: () => { tierPick.set(k, t); rerender(); },
  }, h('span', { class: 'label' }, info.label), h('span', { class: 'tier-price num' }, money(l.tiers[t], { round: true })), h('span', { class: 'muted small' }, info.hint))));
}

function editBox(l, prop, max, label, i) {
  const counter = h('span', { class: 'muted small num' });
  const count = v => {
    counter.textContent = `${v.length}/${max}`;
    counter.className = `small num ${v.length > max ? 'warn-text' : 'muted'}`;
  };
  const input = h('input', { type: 'text', 'data-key': `w-${prop}-${i}`, value: l[prop], 'aria-label': label, oninput: e => { l[prop] = e.target.value; count(e.target.value); persist(); } });
  count(l[prop]);
  return h('label', { class: 'field' }, h('span', { class: 'field-label title-label' }, label, counter), input);
}

function addOrUpdate(l) {
  const tier = tierPick.get(lineKey(l)) || 'market';
  const chosen = Object.keys(SITES).filter(s => sites[s]);
  const where = chosen.length === 1 ? SITES[chosen[0]] : '';
  const data = toItem(l, tier, where);
  const existing = l.itemId ? store.item(l.itemId) : null;
  if (existing && existing.status !== 'sold') {
    store.saveItem({ id: existing.id, price: data.price, floor: data.floor, description: data.description, category: data.category, condition: data.condition, ...(where && !existing.where ? { where } : {}) });
    l.added = existing.id;
    toast(`Updated ${existing.name}: ${money(data.price)}, lowest ${money(data.floor)}`);
  } else {
    const saved = store.saveItem(data);
    l.added = saved.id;
    toast(`Added ${saved.name} at ${money(saved.price)}`);
  }
  persist();
  rerender();
}

function resultCard(l, i) {
  const cat = CATEGORIES[l.category];
  const linked = l.itemId ? store.item(l.itemId) : null;
  const done = l.added && store.item(l.added);
  const sold = l.comps.filter(c => c.sold).length;
  return h('article', { class: 'card listing' },
    h('div', { class: 'card-head' },
      h('span', { class: 'thumb', 'aria-hidden': 'true' }, cat.emoji),
      h('div', { class: 'grow' }, h('h2', null, l.name), h('p', { class: 'muted small line-src' }, `From: ${l.line}`)),
      h('span', { class: `chip ${l.confidence === 'high' ? 'good' : l.confidence === 'low' ? 'warn' : ''}`.trim(), title: 'How sure the prices are, from how many close comps were found' },
        `${l.confidence[0].toUpperCase()}${l.confidence.slice(1)} confidence`)),
    tierPicker(l),
    l.pricingNote ? h('p', { class: 'muted small' }, icon('sparkle'), ' ', l.pricingNote) : null,
    h('div', { class: 'grid2' },
      editBox(l, 'ebayTitle', 80, 'eBay title', i),
      editBox(l, 'facebookTitle', 100, 'Facebook title', i)),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Description'),
      h('textarea', { rows: 5, 'data-key': `w-desc-${i}`, oninput: e => { l.description = e.target.value; persist(); } }, l.description)),
    h('p', { class: 'muted small' }, `${CONDITIONS[l.condition].label} · ${cat.label}`),
    l.comps.length
      ? h('details', { class: 'more comps' },
        h('summary', null, `${plural(l.comps.length, 'comp')} found${sold ? ` (${sold} sold)` : ''}`),
        h('ul', { class: 'comp-rows' }, l.comps.map(c => h('li', null,
          h('span', { class: `chip ${c.sold ? 'good' : ''}`.trim() }, c.sold ? 'Sold' : 'Asking'),
          h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer nofollow', class: 'grow' }, c.title),
          h('span', { class: 'muted small' }, c.site),
          h('strong', { class: 'num' }, c.price > 0 ? money(c.price) : '–')))))
      : h('p', { class: 'muted small' }, 'No comps with links came back; these prices are an estimate.'),
    h('div', { class: 'row-actions listing-acts' },
      sites.ebay || !sites.facebook ? button('Copy for eBay', { kind: 'small', ico: 'copy', onclick: () => copy(ebayText(l, money), 'eBay listing copied') }) : null,
      sites.facebook || !sites.ebay ? button('Copy for Facebook', { kind: 'small', ico: 'copy', onclick: () => copy(facebookText(l, money), 'Facebook listing copied') }) : null,
      h('span', { class: 'spacer' }),
      done
        ? h('span', { class: 'chip good' }, icon('check'), linked ? 'Item updated' : 'In your items')
        : button(linked && linked.status !== 'sold' ? `Update “${linked.name}”` : 'Add to my items', { kind: 'small primary', ico: linked && linked.status !== 'sold' ? 'save' : 'plus', onclick: () => addOrUpdate(l) }),
      done ? button('Again', { kind: 'small ghost', title: 'Save the chosen price and text again', onclick: () => addOrUpdate(l) }) : null,
      h('button', { type: 'button', class: 'icon-btn sm', title: 'Remove this listing', 'aria-label': `Remove the listing for ${l.name}`, onclick: () => { results = results.filter(r => r !== l); persist(); rerender(); } }, icon('trash'))));
}

/** Opens the writer with one saved item in the list (from its row on the Items page). */
export function writeFor(item) {
  const line = itemLine(item);
  fromItems.set(line, item.id);
  if (!parseLines(draft).some(l => l.text === line)) draft = [draft.trim(), line].filter(Boolean).join('\n');
  location.hash = '#/writer';
}

export function writer() {
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Listing writer'),
        h('p', { class: 'muted' }, 'Paste what you’re selling. Claude looks up what similar things sell for, then writes eBay and Facebook Marketplace titles, a description and three prices for each.'))),
    keyCard(),
    inputCard(),
    results.length
      ? [h('div', { class: 'page-head' },
        h('h2', null, `Your listings (${results.length})`),
        h('div', { class: 'row-actions' },
          usage && estimateCost(usage) > 0 ? h('span', { class: 'muted small' }, `Last run: about $${estimateCost(usage).toFixed(2)}, ${plural(usage.searches, 'search', 'searches')}`) : null,
          button('Clear all', { kind: 'small ghost', ico: 'trash', disabled: !!run, onclick: () => { results = []; usage = null; persist(); rerender(); } }))),
      ...results.map(resultCard)]
      : null);
}
