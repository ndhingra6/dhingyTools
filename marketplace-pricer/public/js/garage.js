// Garage sale mode: price stickers for many items at once and the sale-day
// tally. No DOM, so it's unit-tested.

export const GARAGE = 'Garage sale';

/**
 * Sticker sheets, matching common US Letter label sheets (sizes in inches).
 * top/left: page margins; w/h: one sticker; gapX: space between columns.
 */
export const STICKER_SIZES = {
  small: { label: 'Small, 1¾ × ½ in, 80 a sheet (Avery 5167)', cols: 4, rows: 20, w: 1.75, h: 0.5, top: 0.5, left: 0.3, gapX: 0.3 },
  medium: { label: 'Medium, 2⅝ × 1 in, 30 a sheet (Avery 5160)', cols: 3, rows: 10, w: 2.625, h: 1, top: 0.5, left: 0.1875, gapX: 0.125 },
  large: { label: 'Large, 4 × 2 in, 10 a sheet (Avery 5163)', cols: 2, rows: 5, w: 4, h: 2, top: 0.5, left: 0.15625, gapX: 0.1875 },
};
export const perSheet = size => (STICKER_SIZES[size] || STICKER_SIZES.medium).cols * (STICKER_SIZES[size] || STICKER_SIZES.medium).rows;

const num = s => Number(String(s).replace(',', '.'));

/**
 * Reads a quick list, one item per line. A number counts as the price only
 * with a "$" in front ("Lamp $5") or after a comma, dash or colon
 * ("Kids bike, 15", "Books - 2.50"), so "iPhone 12" stays a name.
 * A line with no price gets 0 (the sticker leaves a space to write one).
 */
export function parseQuickList(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(.*?)(?:\s*\$\s*|\s*[,:–-]\s*\$?\s*|\t+\$?)(\d{1,6}(?:[.,]\d{1,2})?)$/);
    const name = (m ? m[1] : line).replace(/[\s,:–-]+$/, '').trim().slice(0, 80);
    if (!name) continue;
    out.push({ name, price: m ? num(m[2]) : 0 });
  }
  return out.slice(0, 300);
}

/** Plain price stickers, written "1 x 20, 5 x 10" (price x how many). */
export function parsePlain(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/\$?\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*[x×*]\s*(\d{1,3})/gi)) {
    const price = num(m[1]);
    const count = Math.min(500, Number(m[2]));
    if (price > 0 && count > 0) out.push({ price, count });
  }
  return out;
}

/** Every sticker to print: one per item (price, name, code), then the plain ones. */
export function stickerList(items, plain = []) {
  const list = items.map(i => ({ price: i.price, name: i.name, code: i.code }));
  for (const p of plain) for (let n = 0; n < p.count; n++) list.push({ price: p.price, name: '', code: null });
  return list;
}

/**
 * Splits stickers into sheets. skip leaves that many spots empty at the start
 * of the first sheet, to use up a sheet that's partly used.
 */
export function sheets(stickers, size, skip = 0) {
  const n = perSheet(size);
  const s = Math.max(0, Math.min(n - 1, Math.floor(skip) || 0));
  const cells = [...Array(stickers.length ? s : 0).fill(null), ...stickers];
  const out = [];
  for (let i = 0; i < cells.length; i += n) out.push(cells.slice(i, i + n));
  return out;
}

/** Items still to sell at the garage sale, by sticker code then name. */
export function garageOpen(items) {
  return items.filter(i => i.garage && i.status !== 'sold')
    .sort((a, b) => (a.code ?? 1e9) - (b.code ?? 1e9) || a.name.localeCompare(b.name));
}

/** Finds an item to sell by name or sticker code ("12" or "#12"). */
export function matchGarage(item, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const code = q.replace(/^#/, '');
  if (/^\d+$/.test(code) && item.code != null) return String(item.code) === code;
  return item.name.toLowerCase().includes(q);
}

/** What sold at the garage sale on one day, with the total. */
export function saleDay(items, date) {
  const sales = items.filter(i => i.status === 'sold' && i.soldDate === date && i.where === GARAGE);
  const total = Math.round(sales.reduce((s, i) => s + (i.soldPrice || 0), 0) * 100) / 100;
  return { sales, total, count: sales.length };
}
