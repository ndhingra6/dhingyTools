// The maths: dates, units, fuel economy, driving rate and when each reminder
// is due (by distance or by months, whichever comes first). No DOM here, so
// it is unit-tested.

export const MI_PER_KM = 0.621371192;
export const KM_PER_MI = 1.609344;
export const L_PER_GAL = 3.785411784;

// ---------- Dates (ISO 'YYYY-MM-DD', local calendar days) ----------

export const isISO = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const toUTC = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fromUTC = t => new Date(t).toISOString().slice(0, 10);

/** Whole days from a to b (b − a). */
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 864e5);
/** Adds months, keeping the day but clamping to the month's end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso, n) {
  const y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return fromUTC(Date.UTC(y, m, Math.min(d, last)));
}
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// ---------- Units ----------

export const distLabel = s => (s.distanceUnit === 'km' ? 'km' : 'mi');
export const volLabel = (s, vehicle) => (vehicle?.fuel === 'electric' ? 'kWh' : s.volumeUnit === 'L' ? 'L' : 'gal');

/** The fuel economy unit for a vehicle: mpg, km/L, L/100 km, mi/kWh, kWh/100 km… */
export function economyLabel(s, vehicle) {
  const d = distLabel(s), v = volLabel(s, vehicle);
  if (s.economy === 'per100') return `${v}/100 ${d}`;
  if (d === 'mi' && v === 'gal') return 'mpg';
  return `${d}/${v}`;
}

/** Economy from a distance and the fuel it took, in the chosen style (null if it can't be worked out). */
export function economy(dist, volume, s) {
  if (!(dist > 0) || !(volume > 0)) return null;
  return s.economy === 'per100' ? (volume / dist) * 100 : dist / volume;
}

// ---------- Fuel economy ----------

/**
 * Full-to-full fuel economy. Each full fill-up closes a stretch that started
 * at the previous full fill-up; the fuel for that stretch is everything
 * bought after it, up to and including this one (so partial top-ups count).
 * A fill-up marked `missed` (one wasn't logged before it) breaks the stretch.
 * Returns the stretches, oldest first: { entryId, date, dist, volume }.
 */
export function fuelStretches(entries) {
  const fills = entries.filter(e => e.kind === 'fuel' && e.odometer != null)
    .sort((a, b) => a.odometer - b.odometer || a.date.localeCompare(b.date));
  const out = [];
  let start = null, vol = 0, broken = false;
  for (const f of fills) {
    if (!start) { if (f.full) start = f; continue; }
    vol += f.volume || 0;
    if (f.missed) broken = true;
    if (f.full) {
      const dist = f.odometer - start.odometer;
      if (!broken && dist > 0 && vol > 0) out.push({ entryId: f.id, date: f.date, dist, volume: vol });
      start = f; vol = 0; broken = false;
    }
  }
  return out;
}

/** Average economy over all stretches (total distance ÷ total fuel, not an average of averages). */
export function averageEconomy(stretches, s) {
  const dist = stretches.reduce((t, x) => t + x.dist, 0);
  const vol = stretches.reduce((t, x) => t + x.volume, 0);
  return economy(dist, vol, s);
}

// ---------- Odometer and driving rate ----------

/** Every known odometer reading, oldest first: entries plus the vehicle's starting reading. */
export function readings(vehicle, entries) {
  const pts = entries.filter(e => e.odometer != null).map(e => ({ date: e.date, odo: e.odometer }));
  if (vehicle?.startOdometer != null && vehicle.startDate) pts.push({ date: vehicle.startDate, odo: vehicle.startOdometer });
  for (const r of vehicle?.reminders || []) if (r.lastOdo != null && r.lastDate) pts.push({ date: r.lastDate, odo: r.lastOdo });
  return pts.sort((a, b) => a.date.localeCompare(b.date) || a.odo - b.odo);
}

/** The highest odometer reading we know of. */
export function currentOdometer(vehicle, entries) {
  return readings(vehicle, entries).reduce((m, p) => Math.max(m, p.odo), vehicle?.startOdometer ?? 0);
}

/**
 * How far the vehicle goes a day, from the readings of the last year (or all
 * of them when there's less than a month of history in that year). Null
 * until there are readings at least 14 days apart.
 */
export function distPerDay(vehicle, entries, today) {
  const all = readings(vehicle, entries).filter(p => p.date <= today);
  const from = addDays(today, -365);
  let pts = all.filter(p => p.date >= from);
  if (pts.length < 2 || daysBetween(pts[0].date, pts[pts.length - 1].date) < 30) pts = all;
  if (pts.length < 2) return null;
  const days = daysBetween(pts[0].date, pts[pts.length - 1].date);
  if (days < 14) return null;
  const dist = Math.max(...pts.map(p => p.odo)) - Math.min(...pts.map(p => p.odo));
  return dist > 0 ? dist / days : null;
}

// ---------- Reminders ----------

/** The most recent service entry that covered this reminder. */
export function lastDone(reminder, entries) {
  let best = null;
  for (const e of entries) {
    if (e.kind !== 'service' || !e.reminderIds?.includes(reminder.id)) continue;
    if (!best || e.date > best.date || (e.date === best.date && (e.odometer ?? 0) > (best.odometer ?? 0))) best = e;
  }
  return best;
}

/**
 * When a reminder is next due, by distance or by months, whichever comes first.
 * ctx: { today, odometer, rate (distance a day or null), soonDist, soonDays }.
 * state: 'overdue' | 'soon' | 'ok' | 'unknown' (never done and no "last done" given).
 * first: 'dist' or 'time', the limit that will be reached first.
 * dueOn: the date it's due: the months limit, or the date the distance limit
 *   should be reached at the current driving rate, whichever is earlier.
 */
export function reminderStatus(reminder, entries, ctx) {
  const last = lastDone(reminder, entries);
  const base = last
    ? { date: last.date, odo: last.odometer ?? null, entry: last }
    : (reminder.lastDate || reminder.lastOdo != null ? { date: reminder.lastDate || null, odo: reminder.lastOdo ?? null, entry: null } : null);
  const out = { state: 'unknown', base, dueOdo: null, dueDate: null, distLeft: null, daysLeft: null, estDate: null, first: null, dueOn: null, progress: 0 };
  if (!base) return out;

  if (reminder.everyDist > 0 && base.odo != null) {
    out.dueOdo = base.odo + reminder.everyDist;
    out.distLeft = out.dueOdo - ctx.odometer;
    out.progress = Math.max(out.progress, (ctx.odometer - base.odo) / reminder.everyDist);
    if (ctx.rate > 0) out.estDate = addDays(ctx.today, Math.ceil(out.distLeft / ctx.rate));
  }
  if (reminder.everyMonths > 0 && base.date) {
    out.dueDate = addMonths(base.date, reminder.everyMonths);
    out.daysLeft = daysBetween(ctx.today, out.dueDate);
    const span = daysBetween(base.date, out.dueDate);
    out.progress = Math.max(out.progress, span > 0 ? daysBetween(base.date, ctx.today) / span : 1);
  }
  if (out.dueOdo == null && out.dueDate == null) return out;

  const distOver = out.distLeft != null && out.distLeft <= 0;
  const timeOver = out.daysLeft != null && out.daysLeft <= 0;
  // Which limit comes first? Compare in days when we know the driving rate.
  const daysByDist = out.estDate ? daysBetween(ctx.today, out.estDate) : null;
  if (out.dueDate == null) out.first = 'dist';
  else if (out.dueOdo == null) out.first = 'time';
  else if (distOver && !timeOver) out.first = 'dist';
  else if (timeOver && !distOver) out.first = 'time';
  else if (distOver && timeOver) out.first = (-out.distLeft / (ctx.rate || 1)) > -out.daysLeft ? 'dist' : 'time';
  else if (daysByDist != null) out.first = daysByDist < out.daysLeft ? 'dist' : 'time';
  else out.first = out.distLeft / reminder.everyDist < out.daysLeft / Math.max(1, daysBetween(base.date || ctx.today, out.dueDate)) ? 'dist' : 'time';

  const dates = [out.dueDate, out.estDate].filter(Boolean).sort();
  out.dueOn = dates[0] || null;

  if (distOver || timeOver) out.state = 'overdue';
  else if ((out.distLeft != null && out.distLeft <= ctx.soonDist)
    || (out.daysLeft != null && out.daysLeft <= ctx.soonDays)
    || (daysByDist != null && daysByDist <= ctx.soonDays)) out.state = 'soon';
  else out.state = 'ok';
  return out;
}

const RANK = { overdue: 0, soon: 1, unknown: 2, ok: 3 };
/** Sorts statuses most urgent first. */
export function byUrgency(a, b) {
  return RANK[a.status.state] - RANK[b.status.state]
    || (a.status.dueOn || '9999').localeCompare(b.status.dueOn || '9999')
    || (a.status.distLeft ?? Infinity) - (b.status.distLeft ?? Infinity);
}

// ---------- Spending ----------

/** Fuel and service spending, optionally from a date on. */
export function spending(entries, from = '') {
  let fuel = 0, service = 0;
  for (const e of entries) {
    if (from && e.date < from) continue;
    if (e.kind === 'fuel') fuel += e.cost || 0;
    else if (e.kind === 'service') service += e.cost || 0;
  }
  return { fuel, service, total: fuel + service };
}

/**
 * Running cost per mile (or km): everything spent ÷ the distance between the
 * lowest and highest readings. Like fuel economy, the fill-up at the lowest
 * reading is left out: the fuel used over that distance is what was bought
 * after it.
 */
export function costPerDist(vehicle, entries) {
  const pts = entries.filter(e => e.odometer != null);
  if (pts.length < 2) return null;
  const odos = pts.map(e => e.odometer);
  const dist = Math.max(...odos) - Math.min(...odos);
  if (!(dist > 0)) return null;
  const first = [...pts].sort((a, b) => a.odometer - b.odometer)[0];
  const spent = entries.reduce((t, e) => t + (e === first && e.kind === 'fuel' ? 0 : e.cost || 0), 0);
  return spent / dist;
}
