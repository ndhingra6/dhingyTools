// The "for sale" page buyers see. One renderer makes both the shared link's
// page (share.html) and the downloadable page, so they look the same. Every
// piece of text is escaped; photos are only ever checked data: URLs.
import { CONDITIONS, CATEGORIES } from './pricing.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ESC[ch]);

function fmt(n, currency) {
  try {
    const whole = Number.isInteger(n);
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, ...(whole ? { maximumFractionDigits: 0 } : {}) }).format(n);
  } catch { return `${currency} ${n}`; }
}
const fmtDate = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export const SALE_CSS = `
:root { --bg:#f4f7f6; --card:#fff; --line:#dfe7e4; --text:#16211e; --muted:#5d6b67; --accent:#0d7368; --soft:#dcf0ec; --warn:#8f5200; --warn-soft:#fdf1dc; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root { --bg:#0f1513; --card:#18201e; --line:#2a3633; --text:#e9f1ee; --muted:#a3b2ad; --accent:#6fd3c2; --soft:#173a34; --warn:#f3c46e; --warn-soft:#3a2d13; } }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); }
.wrap { max-width: 1040px; margin: 0 auto; padding: 32px 20px 48px; }
.hero { display: grid; gap: 8px; margin-bottom: 26px; }
.hero h1 { margin: 0; font-size: clamp(1.7rem, 4vw, 2.4rem); letter-spacing: -.02em; line-height: 1.15; }
.hero .note { font-size: 1.05rem; max-width: 60ch; white-space: pre-line; }
.hero .meta { color: var(--muted); font-size: .9rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 16px; list-style: none; padding: 0; margin: 0; }
.item { display: flex; flex-direction: column; background: var(--card); border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
.pic { aspect-ratio: 4 / 3; background: var(--soft); display: grid; place-items: center; font-size: 3.2rem; position: relative; }
.pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
.badge { position: absolute; top: 10px; left: 10px; padding: 3px 10px; border-radius: 999px; font-size: .8rem; font-weight: 700; background: var(--warn-soft); color: var(--warn); }
.badge.sold { background: var(--text); color: var(--card); }
.body { display: grid; gap: 6px; padding: 14px 16px 16px; align-content: start; }
.top { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
.name { margin: 0; font-size: 1.05rem; font-weight: 650; line-height: 1.3; }
.price { font-size: 1.25rem; font-weight: 760; color: var(--accent); white-space: nowrap; font-variant-numeric: tabular-nums; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; font-size: .8rem; color: var(--muted); }
.tags span { padding: 1px 8px; border-radius: 999px; border: 1px solid var(--line); }
.desc { margin: 2px 0 0; font-size: .92rem; color: var(--muted); white-space: pre-line; }
.is-sold { opacity: .6; }
.empty { padding: 40px; text-align: center; color: var(--muted); background: var(--card); border: 1px dashed var(--line); border-radius: 16px; }
.foot { margin-top: 30px; color: var(--muted); font-size: .82rem; text-align: center; }
.foot a { color: inherit; }
@media print { body { background: #fff; } .item { break-inside: avoid; } .foot { display: none; } }
`;

/** The page's content as HTML. data is a cleanSale() result. */
export function renderSale(data, { footer = '' } = {}) {
  const open = data.i.filter(i => i.s !== 'sold').length;
  const items = data.i.map(i => {
    const cat = CATEGORIES[i.k] || CATEGORIES.other;
    const pic = i.f ? `<img src="${esc(i.f)}" alt="">` : `<span aria-hidden="true">${cat.emoji}</span>`;
    const badge = i.s === 'sold' ? '<span class="badge sold">Sold</span>' : i.s === 'pending' ? '<span class="badge">Pending</span>' : '';
    const price = i.s === 'sold' || i.p == null ? '' : `<span class="price">${i.p === 0 ? 'Free' : esc(fmt(i.p, data.c))}</span>`;
    const cond = CONDITIONS[i.q]?.label;
    return `<li class="item${i.s === 'sold' ? ' is-sold' : ''}">
<div class="pic">${pic}${badge}</div>
<div class="body"><div class="top"><h2 class="name">${esc(i.n)}</h2>${price}</div>
<div class="tags">${cond ? `<span>${esc(cond)}</span>` : ''}<span>${esc(cat.label)}</span></div>
${i.d ? `<p class="desc">${esc(i.d)}</p>` : ''}</div></li>`;
  }).join('\n');
  return `<main class="wrap">
<header class="hero"><h1>${esc(data.t)}</h1>${data.n ? `<p class="note">${esc(data.n)}</p>` : ''}
<p class="meta">${open} ${open === 1 ? 'item' : 'items'} for sale${data.d ? ` · updated ${esc(fmtDate(data.d))}` : ''}</p></header>
${data.i.length ? `<ul class="grid">${items}</ul>` : '<p class="empty">Nothing is for sale on this page right now.</p>'}
${footer ? `<p class="foot">${footer}</p>` : ''}
</main>`;
}

/** A complete standalone page (with photos) to download, send or host anywhere. */
export function saleDocument(data) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(data.t)}</title>
<style>${SALE_CSS}</style></head>
<body>${renderSale(data, { footer: 'Made with Marketplace Pricer' })}</body></html>
`;
}
