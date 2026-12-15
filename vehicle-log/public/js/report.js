// The yearly cost report: what each vehicle cost to run in a year, how far it
// went, and fuel prices month by month. No DOM here, so it is unit-tested.
import { readings, fuelStretches, averageEconomy } from './calc.js';

/** How far a vehicle went in a year: from the last reading before it (or its first in it) to its last in it. */
export function distanceInYear(vehicle, entries, year) {
  const pts = readings(vehicle, entries);
  const start = `${year}-01-01`, end = `${year}-12-31`;
  const before = pts.filter(p => p.date < start).reduce((m, p) => Math.max(m, p.odo), -1);
  const inYear = pts.filter(p => p.date >= start && p.date <= end).map(p => p.odo);
  if (!inYear.length) return 0;
  const from = before >= 0 ? before : Math.min(...inYear);
  return Math.max(0, Math.max(...inYear) - from);
}

/** One row per vehicle with any activity in the year, most expensive first. */
export function yearReport(state, year) {
  const s = state.settings;
  const rows = [];
  for (const v of state.vehicles) {
    const all = state.entries.filter(e => e.vehicleId === v.id);
    const inYear = all.filter(e => e.date.startsWith(String(year)));
    if (!inYear.length) continue;
    const fuel = inYear.filter(e => e.kind === 'fuel');
    const fuelCost = fuel.reduce((t, e) => t + (e.cost || 0), 0);
    const serviceCost = inYear.filter(e => e.kind === 'service').reduce((t, e) => t + (e.cost || 0), 0);
    const volume = fuel.reduce((t, e) => t + (e.volume || 0), 0);
    const dist = distanceInYear(v, all, year);
    const total = fuelCost + serviceCost;
    rows.push({
      vehicle: v, fuelCost, serviceCost, total, volume, dist,
      fills: fuel.length, services: inYear.filter(e => e.kind === 'service').length,
      costPerDist: dist > 0 ? total / dist : null,
      pricePerUnit: volume > 0 && fuelCost > 0 ? fuelCost / volume : null,
      economy: averageEconomy(fuelStretches(all).filter(x => x.date.startsWith(String(year))), s),
    });
  }
  return rows.sort((a, b) => b.total - a.total);
}

/** The vehicle that costs most per mile (or km) to run, among rows with a distance. */
export function costliest(rows) {
  return rows.filter(r => r.costPerDist != null).sort((a, b) => b.costPerDist - a.costPerDist)[0] || null;
}

/**
 * Average fuel price per gallon (or litre) for each month with fill-ups,
 * oldest first: total paid ÷ total fuel. Electric charging is left out.
 * from/to: 'YYYY-MM' bounds (inclusive).
 */
export function monthlyFuelPrice(state, { from = '', to = '9999-12', vehicleId = '' } = {}) {
  const electric = new Set(state.vehicles.filter(v => v.fuel === 'electric').map(v => v.id));
  const months = new Map();
  for (const e of state.entries) {
    if (e.kind !== 'fuel' || electric.has(e.vehicleId) || !(e.volume > 0) || !(e.cost > 0)) continue;
    if (vehicleId && e.vehicleId !== vehicleId) continue;
    const m = e.date.slice(0, 7);
    if (m < from || m > to) continue;
    const x = months.get(m) || { cost: 0, volume: 0, fills: 0 };
    x.cost += e.cost; x.volume += e.volume; x.fills++;
    months.set(m, x);
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([month, x]) => ({ month, price: x.cost / x.volume, fills: x.fills }));
}
