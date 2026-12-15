// Customer quotes: the numbers and the plain-text version. No DOM, so it is
// unit-tested. A quote shows prices only, never your costs.
import { costOf, fmtDuration } from './cost.js';

const n = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const cents = v => Math.round((v + Number.EPSILON) * 100) / 100;

/** "Q-0007" */
export const quoteNo = num => `Q-${String(Math.max(1, Math.round(num) || 1)).padStart(4, '0')}`;

/** Adds days to 'YYYY-MM-DD'. */
export function addDays(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round(days || 0));
  return d.toISOString().slice(0, 10);
}

/**
 * A quote line for a costed job: its name, what it's made of, how many and
 * the price of each (rounded up to the cent, so the quote never undercuts the
 * calculator).
 */
export function lineFromJob(job) {
  const k = costOf(job);
  const mats = [...new Set((job.filaments || []).filter(f => n(f.grams) > 0).map(f => (f.name.toUpperCase().includes(f.material.toUpperCase()) ? f.name : `${f.material} ${f.name}`).trim()))];
  const detail = [mats.join(', '), k.hours ? `about ${fmtDuration(job.minutes)} to print` : ''].filter(Boolean).join(' · ');
  return {
    desc: (job.name || '').trim() || 'Custom 3D print',
    detail,
    qty: k.pieces,
    unit: Math.ceil(cents(k.pricePerPiece) * 100 - 1e-6) / 100,
  };
}

/** Subtotal, shipping, tax and total. Tax applies to items and shipping. */
export function quoteTotals(quote, taxRate = 0) {
  const lines = (quote?.lines || []).map(l => ({ ...l, amount: cents(n(l.qty) * n(l.unit)) }));
  const subtotal = cents(lines.reduce((s, l) => s + l.amount, 0));
  const shipping = cents(n(quote?.shipping));
  const discount = Math.min(cents(n(quote?.discount)), subtotal + shipping);
  const tax = cents((subtotal + shipping - discount) * Math.min(n(taxRate), 100) / 100);
  return { lines, subtotal, shipping, discount, tax, total: cents(subtotal + shipping - discount + tax) };
}

/** The quote as plain text, for an email or a message. fmt formats money. */
export function quoteText(quote, shop, fmt, fmtDate = d => d) {
  const t = quoteTotals(quote, shop?.taxRate);
  const out = [];
  out.push(`Quote ${quoteNo(quote.number)}${shop?.name ? ` from ${shop.name}` : ''}`);
  out.push(`Date: ${fmtDate(quote.date)}${shop?.validDays ? ` · Valid until ${fmtDate(addDays(quote.date, shop.validDays))}` : ''}`);
  if (quote.customer?.trim()) out.push(`For: ${quote.customer.trim().replace(/\s*\n\s*/g, ', ')}`);
  out.push('');
  for (const l of t.lines) {
    if (!l.desc && !l.amount) continue;
    out.push(`${l.desc || 'Item'}: ${n(l.qty)} × ${fmt(n(l.unit))} = ${fmt(l.amount)}`);
    if (l.detail) out.push(`  ${l.detail}`);
  }
  out.push('');
  if (t.shipping || t.discount || t.tax) out.push(`Subtotal: ${fmt(t.subtotal)}`);
  if (t.shipping) out.push(`Shipping: ${fmt(t.shipping)}`);
  if (t.discount) out.push(`Discount: −${fmt(t.discount)}`);
  if (t.tax) out.push(`${shop.taxLabel || 'Tax'} (${n(shop.taxRate)}%): ${fmt(t.tax)}`);
  out.push(`Total: ${fmt(t.total)}`);
  if (quote.note?.trim()) out.push('', quote.note.trim());
  if (shop?.terms?.trim()) out.push('', shop.terms.trim());
  if (shop?.contact?.trim()) out.push('', [shop.name, shop.contact.trim()].filter(Boolean).join('\n'));
  return out.join('\n');
}
