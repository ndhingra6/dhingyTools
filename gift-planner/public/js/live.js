// Optional "Live search": Claude searches the web for real products that
// match a person's interests and budget, preferring Amazon listings.
//
// It runs entirely in the browser with the user's own Anthropic API key,
// which stays in this browser's localStorage and is never exported. Only the
// interests, relationship, budget, region and an optional note are sent; the
// person's name and private notes are not.
import { region as getRegion, safeUrl, money } from './shop.js';

export const LIVE_MODEL = 'claude-opus-5-5';
const KEY_STORAGE = 'gift-planner:anthropic-key';
const MAX_REQUESTS = 5; // first request, plus resumes after long searches

export function getKey() {
  try { return localStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; }
}
export function setKey(key) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key.trim()); else localStorage.removeItem(KEY_STORAGE);
  } catch { /* storage blocked */ }
}

let sdk = null;
/** The vendored SDK (about 450 KB) loads only the first time live search runs. */
const loadSdk = () => (sdk ??= import('../vendor/anthropic-sdk.js').then(m => m.default));

export class LiveSearchError extends Error {}

const SUGGEST_TOOL = {
  name: 'suggest_gifts',
  description: 'Hand the products you found back to the gift planner. Call this once, at the end, with every product.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['products'],
    properties: {
      products: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'price', 'store', 'url', 'interest', 'why'],
          properties: {
            title: { type: 'string', description: 'Product name as the store lists it.' },
            price: { type: 'number', description: "Listed price in the shopper's currency. 0 if no price was shown." },
            store: { type: 'string', description: 'Retailer name, e.g. Amazon.' },
            url: { type: 'string', description: 'Product page URL exactly as it appeared in the search results.' },
            interest: { type: 'string', description: 'Which of the interests this product matches.' },
            why: { type: 'string', description: 'One short sentence on why it suits this person.' },
          },
        },
      },
    },
  },
};

function systemPrompt(r) {
  return [
    'You help someone choose gifts. Use web search to find specific products that are on sale now and suit the recipient\'s interests and budget.',
    `Prefer product pages on ${r.amazon.replace(/^www\./, '')}. When Amazon has nothing suitable, use another well-known retailer or the maker's own shop that ships to ${r.label}.`,
    'Include only products you saw in your search results, with the product page URL exactly as it appeared there. Never make up a URL, a product or a price.',
    'Keep every price at or under the budget. Aim for 6 to 8 products spread across the interests, favour thoughtful and well-reviewed picks over generic novelty items, and skip anything on the "already has or planned" list.',
    'When you are done, call suggest_gifts once with all the products.',
  ].join('\n');
}

function userPrompt({ interests, relationship, budget, regionKey, exclude, avoid = [], age = null, hint }) {
  const r = getRegion(regionKey);
  const lines = [
    `Recipient: ${relationship || 'someone I know'}`,
    `Interests: ${interests.join(', ')}`,
    budget > 0 ? `Budget: up to ${money(budget, regionKey)} (${r.currency})` : `Budget: flexible; keep most picks under ${money(100 * r.rate, regionKey)}`,
    `Shopping in: ${r.label}, prices in ${r.currency}`,
  ];
  if (age != null && age < 18) lines.push(`Age: ${age === 0 ? 'under 1' : age} (pick things made for this age)`);
  if (exclude.length) lines.push(`Already has or planned: ${exclude.slice(0, 30).join('; ')}`);
  if (avoid.length) lines.push(`Turned down before, so skip these and anything like them: ${avoid.slice(-30).join('; ')}`);
  if (hint) lines.push(`Note from the giver: ${hint}`);
  return lines.join('\n');
}

function cleanProducts(list, budget) {
  const out = [];
  const seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    const url = safeUrl(p?.url);
    const title = String(p?.title || '').trim().slice(0, 200);
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    const price = Number.isFinite(p.price) && p.price > 0 ? Math.round(p.price * 100) / 100 : null;
    out.push({
      title, url, price,
      store: String(p.store || '').trim().slice(0, 60),
      interest: String(p.interest || '').trim().slice(0, 60),
      why: String(p.why || '').trim().slice(0, 300),
      overBudget: budget > 0 && price != null && price > budget * 1.05,
    });
  }
  return out.slice(0, 12);
}

/** Rough cost at the model's list prices ($4 / $20 per million tokens) plus $10 per 1,000 searches. */
export const estimateCost = u => (u.input * 4 + u.output * 20) / 1e6 + u.searches * 0.01;

function explain(err, Anthropic) {
  if (err instanceof LiveSearchError) return err;
  if (err instanceof Anthropic.APIUserAbortError) return new LiveSearchError('Search cancelled.');
  if (err instanceof Anthropic.AuthenticationError) return new LiveSearchError('Anthropic did not accept that API key. Check it in Settings.');
  if (err instanceof Anthropic.PermissionDeniedError) return new LiveSearchError('This API key is not allowed to do that. Web search may be turned off for your organization in the Claude Console.');
  if (err instanceof Anthropic.RateLimitError) return new LiveSearchError('Too many requests right now. Wait a minute and try again.');
  if (err instanceof Anthropic.BadRequestError) return new LiveSearchError(`Anthropic refused the request: ${err.error?.error?.message || err.message}`);
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new LiveSearchError('The search timed out. Try again.');
  if (err instanceof Anthropic.APIConnectionError) return new LiveSearchError('Could not reach Anthropic. Check your connection.');
  if (err instanceof Anthropic.APIError) return new LiveSearchError(`Anthropic returned an error (${err.status ?? 'unknown'}). Try again shortly.`);
  return new LiveSearchError(err?.message || 'Live search failed.');
}

/**
 * Finds real products. Resolves to { products, usage } where usage is
 * { input, output, searches } summed over every request.
 */
export async function liveSearch({ apiKey, interests, relationship = '', budget = null, regionKey = 'us', exclude = [], avoid = [], age = null, hint = '', signal, onProgress = () => {} }) {
  if (!apiKey) throw new LiveSearchError('Add your Anthropic API key in Settings to use live search.');
  if (!interests.length) throw new LiveSearchError('Add at least one interest first.');
  onProgress('Loading…');
  const Anthropic = await loadSdk();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  const r = getRegion(regionKey);
  const tools = [
    { type: 'web_search_20260318', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: r.country } },
    SUGGEST_TOOL,
  ];
  const messages = [{ role: 'user', content: userPrompt({ interests, relationship, budget, regionKey, exclude, avoid, age, hint }) }];
  const usage = { input: 0, output: 0, searches: 0 };
  let container = null;
  let nudged = false;

  try {
    for (let i = 0; i < MAX_REQUESTS; i++) {
      onProgress(i === 0 ? 'Searching the web…' : 'Still searching…');
      const res = await client.beta.messages.create({
        model: LIVE_MODEL,
        max_tokens: 16000,
        // If the model's safety check declines, the API retries on a fallback model in the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium' },
        system: systemPrompt(r),
        tools,
        messages,
        ...(container ? { container } : {}),
      }, { signal, timeout: 240_000 });

      const u = res.usage || {};
      usage.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      usage.output += u.output_tokens || 0;
      usage.searches += u.server_tool_use?.web_search_requests || 0;
      if (res.container?.id) container = res.container.id;

      if (res.stop_reason === 'refusal') throw new LiveSearchError('Claude declined this search. Try different interests or a different note.');
      const call = res.content.find(b => b.type === 'tool_use' && b.name === 'suggest_gifts');
      if (call) {
        const products = cleanProducts(call.input?.products, budget);
        if (!products.length) throw new LiveSearchError('No products with working links came back. Try again or broaden the interests.');
        return { products, usage };
      }
      if (res.stop_reason === 'pause_turn') {
        // A long search paused; send the turn back unchanged and the server carries on.
        messages.push({ role: 'assistant', content: res.content });
        continue;
      }
      if (res.stop_reason === 'max_tokens') throw new LiveSearchError('The answer was cut off. Try again with fewer interests.');
      if (!nudged) {
        // Finished with a text reply instead of the product list: ask once for the list.
        nudged = true;
        messages.push({ role: 'assistant', content: res.content });
        messages.push({ role: 'user', content: 'Please call suggest_gifts now with the products you found.' });
        continue;
      }
      throw new LiveSearchError('No products came back. Try again, or add more interests.');
    }
    throw new LiveSearchError('The search took too long. Try again.');
  } catch (err) {
    throw explain(err, Anthropic);
  }
}
