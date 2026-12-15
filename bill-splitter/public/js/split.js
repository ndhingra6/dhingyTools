// How a bill is shared out. All money is whole cents (integers), so shares
// always add up to the bill exactly: leftover cents go one at a time to
// whoever had the biggest fraction cut off (ties to the first person).
// No DOM here, so it is unit-tested.

export const ME = 'me';

export const MODES = {
  equal: 'Equally',
  exact: 'Exact amounts',
  shares: 'By shares',
  items: 'By item',
};

/** 12.345 -> 1235 cents. Accepts "$1,234.50", "12,5" and negatives like "-3.00" or "3.00-". */
export function toCents(v) {
  if (v === '' || v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v).trim();
  let neg = false;
  if (/^-|-$|^\(.*\)$/.test(s)) { neg = true; s = s.replace(/^-|-$|^\(|\)$/g, ''); }
  // "12,5" is a decimal comma; "1,234" and "1,234.50" are thousands.
  if (/^\$?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  s = s.replace(/[$,\s]/g, '');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Math.round(Number(s) * 100);
  if (!Number.isFinite(n) || n > 1e11) return null;
  return neg ? -n : n;
}

/** 1235 -> "12.35" (for inputs). */
export const centsToInput = c => (c == null ? '' : (c / 100).toFixed(2));

/**
 * Splits `total` cents by `weights` (numbers of 0 or more). Returns an array
 * of cents the same length as weights that adds up to `total` exactly.
 * Negative totals (a coupon) split the same way, as negative shares.
 */
export function allocate(total, weights) {
  const n = weights.length;
  const out = new Array(n).fill(0);
  if (!n || !total) return out;
  const w = weights.map(x => (Number.isFinite(x) && x > 0 ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return out;
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const raw = w.map(x => (abs * x) / sum);
  const base = raw.map(Math.floor);
  let left = abs - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - base[i], i]).filter(([, i]) => w[i] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length, left--) base[order[k][1]] += 1;
  return base.map(c => c * sign || 0);
}

/**
 * Each person's share of an expense: { shares: Map(who -> cents), total,
 * subtotal, extra, unassigned, perItem }. `unassigned` is cents nobody was
 * given (an item with no one ticked), so the form can warn about it.
 * perItem: Map(who -> [{ name, cents }]) for the item breakdown in messages.
 */
export function computeShares(e) {
  const shares = new Map();
  const add = (who, c) => { if (c) shares.set(who, (shares.get(who) || 0) + c); };
  const people = (e.participants || []).map(p => p.who);
  const perItem = new Map();

  if (e.mode === 'exact') {
    for (const p of e.participants || []) add(p.who, p.cents || 0);
    const total = [...shares.values()].reduce((a, b) => a + b, 0);
    return { shares, total, subtotal: total, extra: 0, unassigned: 0, perItem };
  }

  if (e.mode === 'items') {
    let subtotal = 0;
    let unassigned = 0;
    const sub = new Map();
    for (const it of e.items || []) {
      subtotal += it.cents || 0;
      const who = (it.who || []).filter(w => people.includes(w));
      if (!who.length) { unassigned += it.cents || 0; continue; }
      const parts = allocate(it.cents || 0, who.map(() => 1));
      who.forEach((w, i) => {
        sub.set(w, (sub.get(w) || 0) + parts[i]);
        if (!perItem.has(w)) perItem.set(w, []);
        perItem.get(w).push({ name: it.name, cents: parts[i], sharedWith: who.length });
      });
    }
    const extra = (e.taxCents || 0) + (e.tipCents || 0);
    const order = people.filter(w => sub.has(w));
    for (const w of order) add(w, sub.get(w));
    // Tax and tip follow what each person's items came to.
    const weights = order.map(w => Math.max(0, sub.get(w)));
    if (extra && weights.some(x => x > 0)) allocate(extra, weights).forEach((c, i) => add(order[i], c));
    else unassigned += extra;
    return { shares, total: subtotal + extra, subtotal, extra, unassigned, perItem };
  }

  // equal and shares: the bill's total (tax and tip already in it).
  const total = e.totalCents || 0;
  const weights = (e.participants || []).map(p => (e.mode === 'shares' ? (p.weight ?? 1) : 1));
  allocate(total, weights).forEach((c, i) => add(people[i], c));
  const given = [...shares.values()].reduce((a, b) => a + b, 0);
  return { shares, total, subtotal: total, extra: 0, unassigned: total - given, perItem };
}

/**
 * A Costco-style receipt pasted as text -> items. Each line that ends in a
 * price becomes an item; leading item numbers and trailing tax letters are
 * dropped, and "3.00-" (an instant saving) is a negative item. Lines like
 * SUBTOTAL, TAX and TOTAL are skipped; TAX is returned separately.
 */
export function parseReceipt(text) {
  const items = [];
  let taxCents = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const m = line.match(/^(.*?)\s*(-?\$?\d{1,6}(?:,\d{3})*[.,]\d{2}-?)\s*[A-Z]{0,2}\s*$/);
    if (!m) continue;
    const cents = toCents(m[2]);
    if (cents == null) continue;
    let name = m[1].replace(/^[A-Z]\s+(?=\d)/, '').replace(/^\d{3,}\s*(\/\s*\d{3,}\s*)?/, '').trim();
    const label = name.toUpperCase().replace(/[^A-Z ]/g, '').trim();
    if (/^(SUB ?TOTAL|TOTAL|BALANCE|CHANGE|AMOUNT|CASH|VISA|MASTERCARD|DEBIT|CREDIT|AMEX|DISCOVER|PAYMENT|TOTAL TAX|TOTAL NUMBER OF ITEMS SOLD)\b/.test(label)) continue;
    if (/^(TAX|SALES TAX)\b/.test(label)) { taxCents = (taxCents || 0) + cents; continue; }
    if (!name || /^\/?$/.test(name)) name = cents < 0 ? 'Instant savings' : 'Item';
    items.push({ name: name.slice(0, 80), cents });
  }
  return { items, taxCents };
}
