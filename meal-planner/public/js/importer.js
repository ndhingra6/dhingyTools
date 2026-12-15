// Getting a recipe from a web page. Most recipe sites describe the recipe in
// a hidden block of data (schema.org "Recipe" JSON-LD) that has the name,
// servings, time, ingredients and steps; we read that first. When there's only
// the page's text (copied and pasted), we look for the Ingredients and
// Instructions headings. No DOM here, so it's unit-tested.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
/** Turns HTML entities and tags in a string into plain text. */
export function plain(s) {
  return String(s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e) => {
      if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/<[^>]+>/g, ' ') // escaped tags inside the data, once decoded
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** "PT1H20M" -> 80 (minutes); null if unreadable. */
export function isoMinutes(s) {
  const m = String(s || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) || null;
}

/** "1 hr 20 mins", "45 minutes", "1h30" -> minutes. */
export function textMinutes(s) {
  const t = String(s || '').toLowerCase();
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const m = t.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  const total = (h ? parseFloat(h[1]) * 60 : 0) + (m ? +m[1] : 0);
  return total ? Math.round(total) : null;
}

const asList = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
const isType = (o, t) => asList(o?.['@type']).some(x => String(x).toLowerCase() === t);

/** Every Recipe object inside parsed JSON-LD (which may nest them in @graph or lists). */
function findRecipes(node, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return out;
  if (Array.isArray(node)) { node.forEach(n => findRecipes(n, out, depth + 1)); return out; }
  if (isType(node, 'recipe')) out.push(node);
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) if (node[k]) findRecipes(node[k], out, depth + 1);
  return out;
}

/** Steps from recipeInstructions: a string, a list of strings, HowToStep or HowToSection items. */
function steps(v) {
  const out = [];
  const walk = (x, depth = 0) => {
    if (depth > 4 || x == null) return;
    if (typeof x === 'string') { out.push(...plain(x).split(/\n+/)); return; }
    if (Array.isArray(x)) { x.forEach(y => walk(y, depth + 1)); return; }
    if (isType(x, 'howtosection')) { if (x.name) out.push(`${plain(x.name)}:`); walk(x.itemListElement, depth + 1); return; }
    walk(x.text || x.name, depth + 1);
  };
  walk(v);
  return out.map(s => s.trim()).filter(Boolean);
}

const servingsOf = y => {
  for (const v of asList(y)) {
    const m = String(v).match(/\d+/);
    if (m) return +m[0];
  }
  return null;
};

/** A recipe from a schema.org Recipe object. */
export function fromJsonLd(r, url = '') {
  const tags = [...asList(r.recipeCategory), ...asList(r.recipeCuisine), ...String(Array.isArray(r.keywords) ? r.keywords.join(',') : r.keywords || '').split(',')]
    .map(t => plain(t)).filter(t => t && t.length <= 24);
  return {
    name: plain(r.name || r.headline || '').slice(0, 80),
    servings: servingsOf(r.recipeYield),
    minutes: isoMinutes(r.totalTime) || ((isoMinutes(r.prepTime) || 0) + (isoMinutes(r.cookTime) || 0)) || null,
    tags: [...new Set(tags)].slice(0, 4),
    ingredients: asList(r.recipeIngredient || r.ingredients).map(i => plain(i)).filter(Boolean).join('\n'),
    steps: steps(r.recipeInstructions).join('\n'),
    url: typeof r.url === 'string' && /^https?:/i.test(r.url) ? r.url : url,
  };
}

/** The JSON-LD blocks in a page's HTML. */
export function jsonLdBlocks(html) {
  const out = [];
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html))) && out.length < 30) out.push(m[1]);
  return out;
}

/** The first recipe described in JSON-LD text blocks, or null. */
export function recipeFromJsonTexts(texts, url = '') {
  for (const t of texts) {
    let data;
    try { data = JSON.parse(t.trim().replace(/^<!--|-->$/g, '')); } catch { continue; }
    const found = findRecipes(data);
    const r = found.find(x => x.recipeIngredient || x.ingredients);
    if (r) return fromJsonLd(r, url);
  }
  return null;
}

const ING_HEAD = /^(ingredients?|what you(?:'|’)ll need|you(?:'|’)ll need|shopping list)\b[\s:]*$/i;
const STEP_HEAD = /^(instructions?|directions?|method|steps?|preparation|how to make( it)?)\b[\s:]*$/i;
const END_HEAD = /^(notes?|recipe notes|nutrition|nutrition facts|tips|video|did you make this|rate this|equipment|storage|reviews?|comments?|faq)\b/i;

/** A recipe from a page's plain text, found by its headings. */
export function fromText(text, { title = '', url = '' } = {}) {
  const lines = plain(String(text).replace(/\r/g, '')).split('\n').map(l => l.replace(/^[▢□☐✓✔•·*\-–]\s*/, '').trim());
  const ingAt = lines.findIndex(l => ING_HEAD.test(l));
  const stepAt = lines.findIndex((l, i) => i > ingAt && STEP_HEAD.test(l));
  const ingredients = [];
  if (ingAt >= 0) {
    for (let i = ingAt + 1; i < lines.length && i !== stepAt; i++) {
      const l = lines[i];
      if (STEP_HEAD.test(l) || END_HEAD.test(l)) break;
      if (l && l.length <= 140 && !/^(print|pin|save|jump to|us customary|metric|1x|2x|3x)\b/i.test(l)) ingredients.push(l);
    }
  }
  const stepLines = [];
  if (stepAt >= 0) {
    for (let i = stepAt + 1; i < lines.length; i++) {
      const l = lines[i];
      if (END_HEAD.test(l)) break;
      if (!l || /^step\s*\d+[:.]?$/i.test(l) || /^\d+[.)]?$/.test(l)) continue;
      stepLines.push(l.replace(/^(?:step\s*)?\d+[.):]\s*/i, ''));
    }
  }
  const all = lines.join('\n');
  const serves = all.match(/\b(?:serves|servings|yield|makes)\b\s*:?\s*(\d+)/i);
  const time = all.match(/\btotal(?: time)?\s*:?\s*([^\n]{1,30})/i);
  const name = title || lines.find(l => l && l.length <= 80 && !ING_HEAD.test(l)) || '';
  return {
    name: plain(name).replace(/\s*[|–—-]\s*[^|–—-]+$/, '').slice(0, 80),
    servings: serves ? +serves[1] : null,
    minutes: time ? textMinutes(time[1]) : null,
    tags: [],
    ingredients: ingredients.slice(0, 80).join('\n'),
    steps: stepLines.slice(0, 60).join('\n'),
    url,
  };
}

/**
 * Reads whatever was pasted or fetched: a page's HTML (JSON-LD first, then its
 * text), a JSON-LD block, or plain text. Returns a recipe draft, or null when
 * no ingredients were found.
 */
export function readRecipe(input, { url = '', title = '' } = {}) {
  const s = String(input || '');
  if (!s.trim()) return null;
  const looksHtml = /<(html|head|body|script|div|li|p)\b/i.test(s);
  if (looksHtml) {
    const r = recipeFromJsonTexts(jsonLdBlocks(s), url);
    if (r?.ingredients) return r;
    const t = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const body = s.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(p|div|li|h\d|tr|section|ul|ol|header|title|head|body|article)\b[^>]*>/gi, '\n');
    const fromHtml = fromText(body, { title: title || (t ? plain(t[1]) : ''), url });
    return fromHtml.ingredients ? fromHtml : null;
  }
  if (/^\s*[[{]/.test(s)) {
    const r = recipeFromJsonTexts([s], url);
    if (r?.ingredients) return r;
  }
  const r = fromText(s, { title, url });
  return r.ingredients ? r : null;
}

/** The small script a bookmark runs on a recipe page: it sends the recipe data to this app. */
export function bookmarklet(appUrl) {
  const code = `(function(){var j=[].map.call(document.querySelectorAll('script[type="application/ld+json"]'),function(s){return s.textContent}).filter(function(t){return /recipe/i.test(t)});var d={u:location.href,t:document.title,j:j};if(!j.length)d.x=document.body.innerText.slice(0,30000);window.open(${JSON.stringify(appUrl)}+'#/import?d='+encodeURIComponent(JSON.stringify(d)),'_blank')})()`;
  return `javascript:${encodeURIComponent(code)}`;
}

/** Reads what the bookmark sent (the part after "#/import?d="). */
export function fromBookmark(encoded) {
  let d;
  try { d = JSON.parse(decodeURIComponent(encoded)); } catch { return null; }
  if (!d || typeof d !== 'object') return null;
  const url = typeof d.u === 'string' && /^https?:/i.test(d.u) ? d.u : '';
  const r = recipeFromJsonTexts(Array.isArray(d.j) ? d.j.map(String) : [], url);
  if (r?.ingredients) return r;
  return typeof d.x === 'string' ? (fromText(d.x, { title: typeof d.t === 'string' ? d.t : '', url }).ingredients ? fromText(d.x, { title: d.t, url }) : null) : null;
}
