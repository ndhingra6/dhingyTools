// The cost maths. Pure functions with no DOM, so they are unit-tested.
//
// A "job" here is a fully resolved print: the printer's and each filament's
// numbers are copied in, so a saved print keeps the cost it had even if a
// spool price changes later.

/** The parts of a print's cost, in the order they are drawn and listed. */
export const PARTS = [
  { key: 'filament', label: 'Filament' },
  { key: 'electricity', label: 'Electricity' },
  { key: 'wear', label: 'Machine wear' },
  { key: 'failure', label: 'Failed-print buffer' },
  { key: 'labour', label: 'Your time' },
  { key: 'extras', label: 'Extra parts' },
];

const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
export const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

/** Price of a gram of this filament (spool price ÷ spool weight). */
export function pricePerGram(f) {
  const grams = num(f?.spoolGrams);
  return grams ? num(f?.spoolPrice) / grams : 0;
}

/** What an hour on this printer costs in wear: its price spread over its life, plus upkeep. */
export function wearPerHour(p) {
  const life = num(p?.lifeHours);
  return (life ? num(p?.price) / life : 0) + num(p?.maintPerHour);
}

/**
 * The cost of a resolved job.
 * job: { printer: {watts, price, lifeHours, maintPerHour}, filaments: [{grams, spoolPrice, spoolGrams}],
 *        minutes, pieces, labourMinutes, extras, failRate (%), markup (%), kwhPrice, labourRate }
 * Returns unrounded numbers; round only for display.
 */
export function costOf(job) {
  const hours = num(job?.minutes) / 60;
  const filaments = Array.isArray(job?.filaments) ? job.filaments : [];
  const grams = filaments.reduce((s, f) => s + num(f.grams), 0);
  const filament = filaments.reduce((s, f) => s + num(f.grams) * pricePerGram(f), 0);
  const kwh = (num(job?.printer?.watts) / 1000) * hours;
  const electricity = kwh * num(job?.kwhPrice);
  const wear = hours * wearPerHour(job?.printer);
  // A failed print wastes its filament, power and machine time, not your
  // finishing time or the parts you would have added afterwards.
  const failure = (filament + electricity + wear) * (Math.min(num(job?.failRate), 100) / 100);
  const labour = (num(job?.labourMinutes) / 60) * num(job?.labourRate);
  const extras = num(job?.extras);
  const parts = { filament, electricity, wear, failure, labour, extras };
  const total = filament + electricity + wear + failure + labour + extras;
  const pieces = Math.max(1, Math.round(num(job?.pieces)) || 1);
  const price = total * (1 + num(job?.markup) / 100);
  return {
    parts, total, pieces, perPiece: total / pieces,
    price, pricePerPiece: price / pieces, profit: price - total,
    grams, hours, kwh,
  };
}

/** The biggest part, for "Filament is most of the cost". */
export function biggestPart(cost) {
  let best = null;
  for (const { key, label } of PARTS) {
    const v = cost.parts[key];
    if (v > 0 && (!best || v > best.value)) best = { key, label, value: v };
  }
  return best;
}

/**
 * Reads a print time the way slicers and people write it:
 * "3h 25m", "3h25", "1d 2h", "3:25" (h:mm), "3:25:10", "205m", "2.5h",
 * or a bare number of hours ("2.5"). Returns whole minutes, or null.
 */
export function parseDuration(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/,/g, '.');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60);
  let m = s.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]) + Math.round(Number(m[3] || 0) / 60);
  const units = { d: 1440, h: 60, m: 1, s: 1 / 60 };
  let total = 0;
  let rest = s.replace(/\s+/g, '');
  const re = /^(\d+(?:\.\d+)?)(d(?:ays?)?|h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)/;
  let any = false;
  while (rest) {
    m = rest.match(re);
    if (!m) {
      // "3h25": a trailing bare number after hours is minutes.
      if (any && /^\d{1,2}$/.test(rest)) { total += Number(rest); break; }
      return null;
    }
    total += Number(m[1]) * units[m[2][0]];
    rest = rest.slice(m[0].length);
    any = true;
  }
  return any ? Math.round(total) : null;
}

/** 205 -> "3h 25m"; 45 -> "45m"; 120 -> "2h". */
export function fmtDuration(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r}m`;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/** 1234.5 -> "1,234.5 g"; kilos past 10 kg. */
export function fmtGrams(g) {
  const v = Number(g) || 0;
  if (v >= 10000) return `${(v / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} kg`;
  return `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })} g`;
}
