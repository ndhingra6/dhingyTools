// The sums behind a party: headcount, how many of each item are needed and
// claimed, what's still to buy, starter lists and a plain-text summary.
// No DOM and no storage, so it is unit-tested directly. Shopping List
// (hub/js/shopping.js) uses shoppingItems() from here.
import { KINDS, RSVP } from './store.js';

/** Who's coming. The host's own household counts as coming. */
export function headcount(party) {
  const out = { total: party.hostCount, adults: party.hostCount, kids: 0, maybe: 0, no: 0, replies: 0, guestsComing: 0 };
  for (const g of party.guests) {
    out.replies++;
    const n = g.adults + g.kids;
    if (g.rsvp === 'yes') { out.total += n; out.adults += g.adults; out.kids += g.kids; out.guestsComing++; } else if (g.rsvp === 'maybe') out.maybe += n;
    else out.no++;
  }
  return out;
}

/** How many of an item the party needs: a fixed number, or one per `per` people. */
export function needed(item, people) {
  return item.per ? Math.max(1, Math.ceil(people / item.per)) : item.qty;
}

/** Each item with what's needed, who's bringing how many, and what's left. */
export function itemStatus(party) {
  const people = headcount(party).total;
  const names = new Map(party.guests.map(g => [g.id, g]));
  return party.items.map(item => {
    const claimers = party.claims.filter(c => c.itemId === item.id && names.get(c.guestId)?.rsvp !== 'no')
      .map(c => ({ guestId: c.guestId, name: names.get(c.guestId)?.name || 'Guest', qty: c.qty }));
    const need = needed(item, people);
    const claimed = claimers.reduce((s, c) => s + c.qty, 0);
    return { item, need, claimed, left: Math.max(0, need - claimed), over: claimed > need, claimers };
  });
}

/** Totals for the party page and the list of parties. */
export function summary(party) {
  const rows = itemStatus(party);
  return {
    items: rows.length,
    covered: rows.filter(r => r.left === 0).length,
    open: rows.filter(r => r.left > 0 && !r.item.hostBrings).length,
    hostBrings: rows.filter(r => r.left > 0 && r.item.hostBrings).length,
    ...headcount(party),
  };
}

/** "3 bags" / "3" / "1 per 8 people (3)". */
export function amountText(need, item) {
  return `${need}${item.unit ? ` ${need === 1 ? singular(item.unit) : item.unit}` : ''}`;
}
/** "packs" → "pack", "boxes" → "box", for an amount of 1. Leaves other words alone. */
function singular(unit) {
  if (/(s|x|z|ch|sh)es$/i.test(unit)) return unit.slice(0, -2);
  if (/[^su]s$/i.test(unit)) return unit.slice(0, -1);
  return unit;
}
export function perText(item) {
  return item.per ? `1 for every ${item.per === 1 ? 'person' : `${item.per} people`}` : '';
}

/**
 * What's still to buy, for Shopping List: everything nobody has claimed yet,
 * the things you said you'll get first. [{ item, left, mine }]
 */
export function shoppingItems(party) {
  return itemStatus(party).filter(r => r.left > 0)
    .map(r => ({ item: r.item, left: r.left, mine: r.item.hostBrings }))
    .sort((a, b) => Number(b.mine) - Number(a.mine));
}

/** Days from `today` to the party (negative once it's over); null with no date. */
export function daysUntil(party, today) {
  if (!party.date) return null;
  return Math.round((Date.parse(`${party.date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
}
/** Upcoming parties (and undated ones) first, soonest first; past ones after, newest first. */
export function sortParties(parties, today) {
  const up = parties.filter(p => !p.date || p.date >= today).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const past = parties.filter(p => p.date && p.date < today).sort((a, b) => b.date.localeCompare(a.date));
  return { up, past };
}

export function dateText(party, { year = false } = {}) {
  if (!party.date) return '';
  const d = new Date(`${party.date}T12:00:00`);
  const day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
  return party.time ? `${day}, ${timeText(party.time)}` : day;
}
export function timeText(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A plain-text "who's bringing what" for a group chat or notes. */
export function partyText(party) {
  const hc = headcount(party);
  const lines = [party.name];
  const when = [dateText(party, { year: true }), party.place].filter(Boolean).join(' · ');
  if (when) lines.push(when);
  lines.push(`${hc.total} ${hc.total === 1 ? 'person' : 'people'} coming${hc.kids ? ` (${hc.kids} ${hc.kids === 1 ? 'kid' : 'kids'})` : ''}${hc.maybe ? `, ${hc.maybe} maybe` : ''}`);
  const rows = itemStatus(party);
  for (const kind of Object.keys(KINDS)) {
    const list = rows.filter(r => r.item.kind === kind);
    if (!list.length) continue;
    lines.push('', KINDS[kind].plural.toUpperCase());
    for (const r of list) {
      const who = r.claimers.map(c => (c.qty > 1 ? `${c.name} ×${c.qty}` : c.name));
      if (r.item.hostBrings && r.left > 0) who.push(party.host || 'Host');
      const status = who.length ? who.join(', ') : 'needed';
      lines.push(`- ${r.item.name} (${amountText(r.need, r.item)}): ${status}${r.left > 0 && who.length && !r.item.hostBrings ? `, ${r.left} still needed` : ''}`);
    }
  }
  const coming = party.guests.filter(g => g.rsvp !== 'no');
  if (coming.length) {
    lines.push('', 'GUESTS');
    for (const g of coming) lines.push(`- ${g.name}: ${RSVP[g.rsvp]}${g.adults + g.kids > 1 ? `, ${g.adults + g.kids} people` : ''}`);
  }
  return lines.join('\n');
}

/**
 * Starter lists. `per` items follow the headcount (one for every `per` people),
 * so the amounts grow as people say they're coming.
 */
export const TEMPLATES = {
  potluck: {
    label: 'Potluck', emoji: '🍲', items: [
      { name: 'Main dish', kind: 'dish', per: 8 },
      { name: 'Side dish', kind: 'dish', per: 6 },
      { name: 'Salad', kind: 'dish', qty: 1 },
      { name: 'Dessert', kind: 'dish', per: 10 },
      { name: 'Bread or rolls', kind: 'dish', qty: 1 },
      { name: 'Drinks', kind: 'drink', per: 8, unit: 'packs' },
      { name: 'Ice', kind: 'drink', per: 8, unit: 'bags' },
      { name: 'Plates, cups and napkins', kind: 'supply', qty: 1, unit: 'set' },
    ],
  },
  bbq: {
    label: 'BBQ', emoji: '🍔', items: [
      { name: 'Burgers', kind: 'dish', per: 4, unit: 'packs of 4' },
      { name: 'Hot dogs', kind: 'dish', per: 8, unit: 'packs of 8' },
      { name: 'Buns', kind: 'dish', per: 8, unit: 'packs' },
      { name: 'Chips', kind: 'dish', per: 6, unit: 'bags' },
      { name: 'Potato or pasta salad', kind: 'dish', qty: 1 },
      { name: 'Watermelon or fruit', kind: 'dish', qty: 1 },
      { name: 'Condiments', kind: 'supply', qty: 1, unit: 'set' },
      { name: 'Drinks', kind: 'drink', per: 6, unit: 'packs' },
      { name: 'Ice', kind: 'drink', per: 8, unit: 'bags' },
      { name: 'Charcoal or propane', kind: 'supply', qty: 1 },
      { name: 'Plates, cups and napkins', kind: 'supply', qty: 1, unit: 'set' },
    ],
  },
  birthday: {
    label: 'Birthday', emoji: '🎂', items: [
      { name: 'Cake', kind: 'dish', qty: 1 },
      { name: 'Pizza', kind: 'dish', per: 3, unit: 'pizzas' },
      { name: 'Snacks', kind: 'dish', per: 8, unit: 'bags' },
      { name: 'Drinks', kind: 'drink', per: 8, unit: 'packs' },
      { name: 'Candles and lighter', kind: 'supply', qty: 1 },
      { name: 'Balloons and decorations', kind: 'supply', qty: 1, unit: 'set' },
      { name: 'Plates, cups and napkins', kind: 'supply', qty: 1, unit: 'set' },
    ],
  },
  gamenight: {
    label: 'Game night', emoji: '🎲', items: [
      { name: 'Snacks', kind: 'dish', per: 4, unit: 'bags' },
      { name: 'Dip', kind: 'dish', qty: 2 },
      { name: 'Pizza or a main', kind: 'dish', per: 3 },
      { name: 'Drinks', kind: 'drink', per: 6, unit: 'packs' },
      { name: 'A game to bring', kind: 'supply', qty: 2 },
    ],
  },
  holiday: {
    label: 'Holiday dinner', emoji: '🦃', items: [
      { name: 'Turkey or main', kind: 'dish', qty: 1 },
      { name: 'Stuffing', kind: 'dish', qty: 1 },
      { name: 'Mashed potatoes', kind: 'dish', qty: 1 },
      { name: 'Vegetable side', kind: 'dish', per: 8 },
      { name: 'Rolls', kind: 'dish', per: 12, unit: 'packs' },
      { name: 'Pie', kind: 'dish', per: 6 },
      { name: 'Wine or cider', kind: 'drink', per: 4, unit: 'bottles' },
      { name: 'Foil pans and containers for leftovers', kind: 'supply', qty: 1, unit: 'set' },
    ],
  },
  blank: { label: 'Start empty', emoji: '📝', items: [] },
};
