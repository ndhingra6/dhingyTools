// Listing writer: paste a list of things to sell and Claude writes an eBay
// title, a Facebook Marketplace title, a description and three price tiers
// for each, from recent sold and asking prices it finds with web search.
//
// It runs in the browser with the user's own Anthropic API key, which stays in
// this browser's localStorage and is never put in a backup. Only the pasted
// lines, the chosen sites, an optional area and the currency are sent.
// No DOM here (the page is writer-view.js), so this is unit-tested with a fake client.
import { CONDITIONS, CATEGORIES, nicePrice } from './pricing.js';

export const WRITER_MODEL = 'claude-opus-5-5';
const KEY_STORAGE = 'mkt-pricer:anthropic-key';
/** Gift Planner's key, on the same site; used when this tool has none of its own. */
const SHARED_KEY_STORAGE = 'gift-planner:anthropic-key';
const RESULTS_STORAGE = 'mkt-pricer:writer';
export const MAX_LINES = 30;
/** Items per request: small batches keep each answer short and show progress. */
export const BATCH = 5;
const MAX_REQUESTS = 5; // per batch: the first request, plus resumes after long searches
export const SITES = { ebay: 'eBay', facebook: 'Facebook Marketplace' };
export const TIERS = {
  quick: { label: 'Quick sale', hint: 'Priced to go within a few days' },
  market: { label: 'Market price', hint: 'What similar items usually sell for' },
  patient: { label: 'Patient', hint: 'Top of the range, if you can wait' },
};

const store = () => globalThis.localStorage;
function readKey(k) { try { return store()?.getItem(k) || ''; } catch { return ''; } }

/** { key, shared }: shared is true when the key comes from Gift Planner. */
export function getKey() {
  const own = readKey(KEY_STORAGE);
  if (own) return { key: own, shared: false };
  const shared = readKey(SHARED_KEY_STORAGE);
  return { key: shared, shared: !!shared };
}
export function setKey(key) {
  try {
    if (key && key.trim()) store().setItem(KEY_STORAGE, key.trim()); else store().removeItem(KEY_STORAGE);
  } catch { /* storage blocked */ }
}

/** The last batch of written listings, so a reload doesn't lose them. */
export function loadResults() {
  try {
    const data = JSON.parse(store()?.getItem(RESULTS_STORAGE) || 'null');
    return Array.isArray(data?.results) ? { results: data.results.map(cleanListing).filter(Boolean), usage: data.usage || null } : { results: [], usage: null };
  } catch { return { results: [], usage: null }; }
}
export function saveResults(results, usage) {
  try {
    if (results.length) store().setItem(RESULTS_STORAGE, JSON.stringify({ results, usage }));
    else store().removeItem(RESULTS_STORAGE);
  } catch { /* storage full or blocked: they stay on screen until reload */ }
}

// ---------- The pasted list ----------

/**
 * One thing per line; blank lines and list bullets are dropped.
 * Returns [{ ref, text, itemId }]; ref numbers the lines from 1.
 */
export function parseLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•–]|\d{1,3}[.)])\s+/, '').trim().slice(0, 300);
    if (line) out.push({ ref: out.length + 1, text: line, itemId: null });
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

/** A line describing a saved item, so its notes reach Claude too. */
export function itemLine(item) {
  const bits = [item.name, CONDITIONS[item.condition]?.label];
  if (item.years > 0) bits.push(`${item.years} years old`);
  if (item.paid > 0) bits.push(`cost ${item.paid} new`);
  const desc = (item.description || '').replace(/\s+/g, ' ').trim();
  return `${bits.filter(Boolean).join(', ')}${desc ? `. ${desc}` : ''}`.slice(0, 300);
}

export const chunk = (list, n = BATCH) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

// ---------- The request ----------

const WRITE_TOOL = {
  name: 'write_listings',
  description: 'Hand the finished listings back to the seller. Call this once, at the end, with one listing for every numbered line.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['listings'],
    properties: {
      listings: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['ref', 'name', 'category', 'condition', 'ebayTitle', 'facebookTitle', 'description', 'quick', 'market', 'patient', 'confidence', 'pricingNote', 'comps'],
          properties: {
            ref: { type: 'integer', description: 'The number of the line this listing is for.' },
            name: { type: 'string', description: 'A short plain name for the seller\'s own list, e.g. "Nintendo Switch Lite".' },
            category: { type: 'string', enum: Object.keys(CATEGORIES) },
            condition: { type: 'string', enum: Object.keys(CONDITIONS), description: 'From the line; "good" when it does not say.' },
            ebayTitle: { type: 'string', description: 'eBay title, 80 characters or fewer, keyword-first: brand, model, key specs, size, colour.' },
            facebookTitle: { type: 'string', description: 'Facebook Marketplace title, 65 characters or fewer, natural and easy to scan.' },
            description: { type: 'string', description: 'Plain-text description of 60 to 150 words, no markdown or emoji: what it is, condition honestly, what is included. Mention a flaw only if the line mentions it.' },
            quick: { type: 'number', description: 'Price to sell within a few days.' },
            market: { type: 'number', description: 'Typical selling price for this condition.' },
            patient: { type: 'number', description: 'Top-of-range asking price for a seller who can wait.' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'], description: 'high: several close sold comps; low: few or loose comps.' },
            pricingNote: { type: 'string', description: 'One or two sentences on how the comps led to these prices.' },
            comps: {
              type: 'array',
              description: 'Up to 5 comparable listings you actually saw in search results.',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['title', 'price', 'sold', 'site', 'url'],
                properties: {
                  title: { type: 'string' },
                  price: { type: 'number' },
                  sold: { type: 'boolean', description: 'true for a completed sale, false for an asking price.' },
                  site: { type: 'string', description: 'e.g. eBay, Facebook Marketplace, Mercari, OfferUp.' },
                  url: { type: 'string', description: 'The page URL exactly as it appeared in the search results.' },
                },
              },
            },
          },
        },
      },
    },
  },
};

export function systemPrompt({ sites, currency }) {
  const where = sites.map(s => SITES[s]).join(' and ');
  return [
    `You help someone resell their used things on ${where}. For each numbered line, look up market comps with web search, then write listings and price tiers.`,
    'Comps: prefer recent sold prices (eBay sold or completed listings, price guides that report sold prices), then current asking prices on eBay, Facebook Marketplace, Mercari and OfferUp. Match the model, size and condition as closely as you can. Only report comps you saw in your search results, with the URL exactly as it appeared; never make up a comp, a URL or a price.',
    `Prices are in ${currency}. Make quick < market < patient. Base them on the comps: quick a little under typical sold prices, market around the middle of sold prices, patient near the top of sold prices or typical asking prices. Allow for the item's condition, and for eBay fees and shipping when comparing to local sales. Use round numbers people would write. If comps are thin, estimate from similar items, say so in pricingNote and set confidence low.`,
    'Titles: eBay titles lead with the words buyers search for (brand, model, key specs, size, colour) and must be 80 characters or fewer, with no ALL CAPS words except brand or model names, and no "L@@K" or emoji. Facebook titles are shorter and natural.',
    'Descriptions are honest and plain text. Never invent accessories, specs or flaws the line does not mention; if a detail matters to buyers and is missing, write around it.',
    'Work through every line. When you are done, call write_listings once with one listing per line.',
  ].join('\n\n');
}

export function userPrompt(lines, { area }) {
  return [
    area ? `I'm selling near ${area}, for local pickup on Facebook Marketplace.` : null,
    'Things to sell, one per line:',
    ...lines.map(l => `${l.ref}. ${l.text}`),
  ].filter(Boolean).join('\n');
}

// ---------- Cleaning the answer ----------

const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
/** Cuts a title at a word boundary so it fits the site's limit. */
export function fitTitle(t, max) {
  const s = text(t, 500);
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.6 ? cut.slice(0, at) : s.slice(0, max)).replace(/[\s,–-]+$/, '');
}
export function safeUrl(u) {
  try {
    const url = new URL(String(u || ''));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch { return ''; }
}
const price = v => (Number.isFinite(v) && v > 0 && v < 1e7 ? Math.round(v * 100) / 100 : 0);

/** Puts the three tiers in order and rounds them the way people write prices. */
export function orderTiers({ quick, market, patient }) {
  const [a, b, c] = [price(quick), price(market), price(patient)].filter(x => x > 0).sort((x, y) => x - y);
  if (!a) return null;
  const mid = b || a;
  const top = c || b || a;
  const q = nicePrice(a), m = Math.max(q, nicePrice(mid)), p = Math.max(m, nicePrice(top));
  return { quick: q, market: m, patient: p };
}

/** A listing as the page keeps it; null when it can't be used. */
export function cleanListing(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tiers = orderTiers(raw.tiers || raw);
  const ebayTitle = fitTitle(raw.ebayTitle, 80);
  if (!tiers || !ebayTitle) return null;
  const seen = new Set();
  const comps = (Array.isArray(raw.comps) ? raw.comps : []).map(c => ({
    title: text(c?.title, 160), price: price(c?.price), sold: !!c?.sold, site: text(c?.site, 40), url: safeUrl(c?.url),
  })).filter(c => c.title && c.url && !seen.has(c.url) && seen.add(c.url)).slice(0, 6);
  return {
    ref: Number.isInteger(raw.ref) ? raw.ref : 0,
    line: text(raw.line, 300),
    itemId: typeof raw.itemId === 'string' ? raw.itemId.slice(0, 80) : null,
    name: text(raw.name, 80) || fitTitle(ebayTitle, 60),
    category: CATEGORIES[raw.category] ? raw.category : 'other',
    condition: CONDITIONS[raw.condition] ? raw.condition : 'good',
    ebayTitle,
    facebookTitle: fitTitle(raw.facebookTitle, 100) || fitTitle(ebayTitle, 65),
    description: longText(raw.description, 1000),
    tiers,
    confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'low',
    pricingNote: text(raw.pricingNote, 400),
    comps,
    added: typeof raw.added === 'string' ? raw.added.slice(0, 80) : null,
  };
}

/** Matches answers to the lines sent; lines Claude skipped come back in `missing`. */
export function matchListings(lines, answer) {
  const byRef = new Map();
  for (const raw of Array.isArray(answer) ? answer : []) {
    const l = lines.find(x => x.ref === raw?.ref);
    if (!l || byRef.has(l.ref)) continue;
    const c = cleanListing({ ...raw, line: l.text, itemId: l.itemId });
    if (c) byRef.set(l.ref, c);
  }
  return { listings: lines.map(l => byRef.get(l.ref)).filter(Boolean), missing: lines.filter(l => !byRef.has(l.ref)) };
}

// ---------- Text to paste ----------

export function ebayText(l, fmt) {
  return [l.ebayTitle, '', l.description, '', `Condition: ${CONDITIONS[l.condition].label}`, `Price: ${fmt(l.tiers.market)}`].join('\n');
}
export function facebookText(l, fmt) {
  return [l.facebookTitle, fmt(l.tiers.market), '', l.description, '', `Condition: ${CONDITIONS[l.condition].label}`].join('\n');
}

/** What "Add to my items" saves: the chosen tier as the asking price, the quick price as the lowest. */
export function toItem(l, tier = 'market', where = '') {
  const ask = l.tiers[tier] || l.tiers.market;
  return {
    name: l.name, category: l.category, condition: l.condition, price: ask,
    floor: Math.min(l.tiers.quick, ask), description: l.description, where,
  };
}

// ---------- Cost ----------

/** Rough cost at Claude Opus 5.5 list prices ($4 / $20 per million tokens) plus $10 per 1,000 searches. */
export const estimateCost = u => (u.input * 4 + u.output * 20) / 1e6 + u.searches * 0.01;
/** A guess before running, from what similar runs use: about 5–10¢ an item. */
export const guessCost = n => ({ low: Math.max(0.05, n * 0.05), high: Math.max(0.15, n * 0.1) });

// ---------- Calling Claude ----------

export class WriterError extends Error {}

let sdk = null;
/** The Anthropic SDK bundle Gift Planner already ships (about 450 KB); loaded only on the first run. */
const loadSdk = () => (sdk ??= import('../../../gift-planner/public/vendor/anthropic-sdk.js').then(m => m.default));

function explain(err, Anthropic) {
  if (err instanceof WriterError) return err;
  if (!Anthropic) return new WriterError(err?.message || 'Writing the listings failed.');
  if (err instanceof Anthropic.APIUserAbortError) return new WriterError('Stopped.');
  if (err instanceof Anthropic.AuthenticationError) return new WriterError('Anthropic did not accept that API key. Check it under “Your Anthropic API key”.');
  if (err instanceof Anthropic.PermissionDeniedError) return new WriterError('This API key is not allowed to do that. Web search may be turned off for your organization in the Claude Console.');
  if (err instanceof Anthropic.RateLimitError) return new WriterError('Too many requests right now. Wait a minute and try again.');
  if (err instanceof Anthropic.BadRequestError) return new WriterError(`Anthropic refused the request: ${err.error?.error?.message || err.message}`);
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new WriterError('It took too long. Try again, or with fewer lines.');
  if (err instanceof Anthropic.APIConnectionError) return new WriterError('Could not reach Anthropic. Check your connection.');
  if (err instanceof Anthropic.APIError) return new WriterError(`Anthropic returned an error (${err.status ?? 'unknown'}). Try again shortly.`);
  return new WriterError(err?.message || 'Writing the listings failed.');
}

/** One batch of lines: searches, then the write_listings call. */
async function writeBatch(client, lines, opts, usage) {
  const { sites, currency, area, signal, country } = opts;
  const tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: Math.min(12, 2 * lines.length + 2), ...(country ? { user_location: { type: 'approximate', country } } : {}) },
    WRITE_TOOL,
  ];
  const messages = [{ role: 'user', content: userPrompt(lines, { area }) }];
  let container = null;
  let nudged = false;
  for (let i = 0; i < MAX_REQUESTS; i++) {
    const res = await client.beta.messages.create({
      model: WRITER_MODEL,
      max_tokens: 16000,
      // If the model's safety check declines, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: systemPrompt({ sites, currency }),
      tools,
      messages,
      ...(container ? { container } : {}),
    }, { signal, timeout: 300_000 });

    const u = res.usage || {};
    usage.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
    usage.output += u.output_tokens || 0;
    usage.searches += u.server_tool_use?.web_search_requests || 0;
    if (res.container?.id) container = res.container.id;

    if (res.stop_reason === 'refusal') throw new WriterError('Claude declined to write these. Try rewording the lines.');
    const call = res.content.find(b => b.type === 'tool_use' && b.name === 'write_listings');
    if (call) return call.input?.listings;
    if (res.stop_reason === 'pause_turn') {
      // A long search paused; send the turn back unchanged and the server carries on.
      messages.push({ role: 'assistant', content: res.content });
      continue;
    }
    if (res.stop_reason === 'max_tokens') throw new WriterError('The answer was cut off. Try fewer lines at a time.');
    if (!nudged) {
      nudged = true;
      messages.push({ role: 'assistant', content: res.content });
      messages.push({ role: 'user', content: 'Please call write_listings now with a listing for every line.' });
      continue;
    }
    throw new WriterError('No listings came back. Try again.');
  }
  throw new WriterError('It took too long. Try again, or with fewer lines.');
}

/**
 * Writes listings for every line, BATCH at a time. onBatch(listings) is called
 * as each batch finishes, so results show as they arrive.
 * Resolves to { listings, missing, usage, error } — error is set when a later
 * batch failed after earlier ones worked.
 * `client` is for tests; normally the SDK is loaded and a client made from apiKey.
 */
export async function writeListings({ apiKey, lines, sites = ['ebay', 'facebook'], currency = 'USD', area = '', country = '', signal, onProgress = () => {}, onBatch = () => {}, client = null }) {
  if (!client && !apiKey) throw new WriterError('Add your Anthropic API key first.');
  if (!lines.length) throw new WriterError('Paste at least one thing to sell.');
  if (!sites.length) throw new WriterError('Pick eBay, Facebook Marketplace or both.');
  let Anthropic = null;
  const usage = { input: 0, output: 0, searches: 0 };
  const listings = [];
  const missing = [];
  const batches = chunk(lines);
  try {
    if (!client) {
      onProgress('Loading…');
      Anthropic = await loadSdk();
      client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
    }
    for (let b = 0; b < batches.length; b++) {
      const part = batches[b];
      const first = b * BATCH + 1;
      onProgress(lines.length === 1 ? 'Looking up prices and writing…' : `Looking up prices and writing ${first}${part.length > 1 ? `–${first + part.length - 1}` : ''} of ${lines.length}…`);
      try {
        const got = matchListings(part, await writeBatch(client, part, { sites, currency, area, signal, country }, usage));
        listings.push(...got.listings);
        missing.push(...got.missing);
        onBatch(got.listings);
      } catch (err) {
        // Keep what's done; report the rest as not written.
        if (!listings.length) throw err;
        missing.push(...batches.slice(b).flat());
        return { listings, missing, usage, error: explain(err, Anthropic).message };
      }
    }
  } catch (err) {
    throw explain(err, Anthropic);
  }
  return { listings, missing, usage, error: null };
}
