// Text to copy into Venmo or a message. Nothing here sends or requests money:
// it only writes words for you to paste. No DOM, so it is unit-tested.
import { ME, computeShares } from './split.js';

/** Venmo caps a payment note at 280 characters. */
export const VENMO_NOTE_MAX = 280;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-12-14' -> 'Dec 14' (or 'Dec 14, 2025' when not this year). */
export function shortDate(iso, thisYear = new Date().getFullYear()) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return `${MONTHS[m - 1]} ${d}${y !== thisYear ? `, ${y}` : ''}`;
}

/** What an entry is called in a message. */
export function entryLabel(e, nameOf) {
  if (e.type === 'payment') return e.title || (e.method && e.method !== 'other' ? `${METHOD_NAMES[e.method] || e.method} payment` : 'Payment');
  if (e.type === 'iou') return e.title || 'IOU';
  return e.title || (e.mode === 'items' ? 'Shared shopping' : 'Shared bill');
}

export const METHOD_NAMES = { venmo: 'Venmo', cash: 'Cash', zelle: 'Zelle', paypal: 'PayPal', apple: 'Apple Cash', other: 'Other' };

const handle = h => (h ? `@${String(h).replace(/^@/, '')}` : '');

/**
 * The message for one person, from their balance and the entries that make
 * it up (ledger.openItems). Returns { amount, note, message, direction }:
 *   direction 'request' (they owe you) or 'pay' (you owe them) or 'square'.
 *   note: short, for Venmo's "What's it for?" box (fits in 280 characters).
 *   message: a friendly text with the breakdown.
 */
export function balanceText({ person, cents, items, fmt, nameOf, myVenmo = '', thisYear }) {
  const first = String(person?.name || 'there').split(/\s+/)[0];
  if (!cents) return { direction: 'square', amount: fmt(0), note: '', message: `${first}, we're all square.` };
  const owesMe = cents > 0;
  const amount = fmt(Math.abs(cents));
  const lines = items.map(({ entry, delta }) => {
    const label = entryLabel(entry, nameOf);
    const when = shortDate(entry.date, thisYear);
    // Shown from the reader's side: what it added to what they owe.
    const sign = owesMe ? delta : -delta;
    const val = sign < 0 ? `−${fmt(Math.abs(delta))}` : fmt(Math.abs(delta));
    return `• ${label}${when ? ` (${when})` : ''}: ${val}`;
  });
  const note = venmoNote(items, nameOf, thisYear);
  let message;
  if (owesMe) {
    message = [`Hey ${first}! You owe me ${amount}${lines.length === 1 ? ` for ${entryLabel(items[0].entry, nameOf)}` : ''}.`,
      lines.length > 1 ? lines.join('\n') : '',
      myVenmo ? `Venmo ${handle(myVenmo)} whenever you get a chance. Thanks!` : 'Whenever you get a chance. Thanks!'].filter(Boolean).join('\n\n');
  } else {
    message = [`Hey ${first}! I owe you ${amount}${lines.length === 1 ? ` for ${entryLabel(items[0].entry, nameOf)}` : ''}.`,
      lines.length > 1 ? lines.join('\n') : '',
      person?.venmo ? `Sending it to ${handle(person.venmo)} on Venmo.` : 'Sending it your way.'].filter(Boolean).join('\n\n');
  }
  return { direction: owesMe ? 'request' : 'pay', amount, note, message };
}

/** "Costco Dec 12 + Pizza Dec 14", cut to fit Venmo's note box. */
export function venmoNote(items, nameOf, thisYear) {
  const parts = items.filter(({ entry }) => entry.type !== 'payment').map(({ entry }) => {
    const when = shortDate(entry.date, thisYear);
    return `${entryLabel(entry, nameOf)}${when ? ` ${when}` : ''}`;
  });
  if (!parts.length) return 'Settling up';
  let out = parts[0].slice(0, VENMO_NOTE_MAX - 12);
  let used = 1;
  for (; used < parts.length; used++) {
    const rest = parts.length - used - 1;
    const next = `${out} + ${parts[used]}`;
    if (next.length + (rest ? ` + ${rest} more`.length : 0) > VENMO_NOTE_MAX) break;
    out = next;
  }
  return used < parts.length ? `${out} + ${parts.length - used} more` : out;
}

/**
 * A summary of one bill for a group chat: who paid, the total, and each
 * person's share (with their items for a split by item).
 */
export function expenseText(e, { fmt, nameOf, myName = 'me', thisYear }) {
  const { shares, total, subtotal, extra, perItem } = computeShares(e);
  const who = id => (id === ME ? myName : nameOf(id));
  const when = shortDate(e.date, thisYear);
  const head = `${e.title || 'Shared bill'}${when ? ` (${when})` : ''}: ${fmt(total)} total, paid by ${who(e.payer)}.`;
  const lines = [];
  for (const p of e.participants || []) {
    const c = shares.get(p.who) || 0;
    if (!c && e.mode !== 'equal') continue;
    let line = `• ${who(p.who)}: ${fmt(c)}`;
    if (e.mode === 'items') {
      const its = (perItem.get(p.who) || []).map(i => (i.sharedWith > 1 ? `${i.name} (split ${i.sharedWith} ways)` : i.name));
      if (its.length) line += ` for ${its.join(', ')}`;
    }
    if (p.who === e.payer) line += ' (paid)';
    lines.push(line);
  }
  const extras = e.mode === 'items' && extra ? `Tax${e.tipCents ? ' and tip' : ''} (${fmt(extra)}) is split by what each person's items came to, on a ${fmt(subtotal)} subtotal.` : '';
  const owe = (e.participants || []).filter(p => p.who !== e.payer && (shares.get(p.who) || 0) > 0)
    .map(p => `${who(p.who)} owes ${who(e.payer)} ${fmt(shares.get(p.who))}`);
  return [head, lines.join('\n'), extras, owe.length ? `${owe.join('; ')}.` : ''].filter(Boolean).join('\n\n');
}
