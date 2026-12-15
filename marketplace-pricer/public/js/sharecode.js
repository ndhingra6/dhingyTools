// The shareable "for sale" page with no server: the page's text (title, note
// and items) is packed into the link itself, after the "#". Browsers never send
// the part after "#" to the website, so the list only travels in the link.
// Photos would make the link far too long, so the link has none; the
// downloadable page (salepage.js) does.
import { CONDITIONS, CATEGORIES } from './pricing.js';

/** What goes on the page: only the fields a buyer needs. */
export function saleData(state, { photos = false } = {}) {
  const s = state.settings;
  const items = state.items.filter(i => i.onPage && (i.status !== 'sold' || s.pageShowSold));
  return {
    v: 1,
    t: s.pageTitle,
    n: s.pageNote,
    c: s.currency,
    d: new Date().toISOString().slice(0, 10),
    i: items.map(i => ({
      n: i.name, p: i.status === 'sold' ? null : i.price, k: i.category, q: i.condition,
      ...(i.description ? { d: i.description } : {}),
      ...(i.status !== 'listed' ? { s: i.status } : {}),
      ...(photos && i.photo ? { f: i.photo } : {}),
    })),
  };
}

const clip = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/** Cleans data read back from a link or file, so a hand-edited link can't break the page. */
export function cleanSale(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    v: 1,
    t: clip(r.t, 80) || 'Things for sale',
    n: clip(r.n, 400),
    c: /^[A-Z]{3}$/.test(r.c) ? r.c : 'USD',
    d: /^\d{4}-\d{2}-\d{2}$/.test(r.d) ? r.d : '',
    i: (Array.isArray(r.i) ? r.i : []).slice(0, 200).map(x => ({
      n: clip(x?.n, 80) || 'Item',
      p: Number.isFinite(x?.p) && x.p >= 0 ? x.p : null,
      k: CATEGORIES[x?.k] ? x.k : 'other',
      q: CONDITIONS[x?.q] ? x.q : '',
      d: clip(x?.d, 1000),
      s: x?.s === 'sold' || x?.s === 'pending' ? x.s : '',
      f: typeof x?.f === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x.f) ? x.f : '',
    })),
  };
}

const toB64url = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = s => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, ch => ch.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Packs sale data into the text after "#". "1." = compressed, "0." = plain (older browsers). */
export async function encodeSale(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') {
    try { return `1.${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* fall through */ }
  }
  return `0.${toB64url(bytes)}`;
}

/** Reads it back. Throws when the link is damaged (for example cut short). */
export async function decodeSale(code) {
  const m = /^([01])\.([A-Za-z0-9_-]+)$/.exec(String(code || '').trim());
  if (!m) throw new Error('This link has no sale list in it.');
  let bytes = fromB64url(m[2]);
  if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  return cleanSale(JSON.parse(new TextDecoder().decode(bytes)));
}

/** The full link to the sale page, next to the app (share.html#…). */
export async function saleLink(state, base = globalThis.location?.href) {
  const url = new URL('share.html', base);
  url.hash = await encodeSale(saleData(state));
  return url.href;
}
