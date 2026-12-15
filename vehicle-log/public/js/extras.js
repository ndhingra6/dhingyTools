// Recalls and warranties, the printable glovebox page, the yearly cost
// report and sharing with family.
import { store, today, money, go, vehicleInfo } from './ctx.js';
import { h, icon, button, linkButton, openDialog, dialogHead, field, toast, plural, downloadFile, confirmDialog } from './ui.js';
import { GLOVEBOX_FIELDS, FUELS } from './store.js';
import { distLabel, volLabel, economyLabel, byUrgency } from './calc.js';
import { recallKey, fetchRecalls, nhtsaPage, warrantyStatus, niceComponent } from './recalls.js';
import { yearReport, costliest, monthlyFuelPrice } from './report.js';
import { sharePayload, encodeShare, decodeShare } from './sync.js';
import { lineChart } from './chart.js';
import { numberBox } from './forms.js';

const S = () => store.state.settings;
const fmtNum = (n, d = 0) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d });
const fmtDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const read = (form, name) => form.elements[name]?.value ?? '';
const subtitle = v => [v.year, v.make, v.model].filter(Boolean).join(' ');
const dot = colour => h('span', { class: 'car-dot', vars: { '--c': colour }, 'aria-hidden': 'true' });
const ctxFor = (v, info) => ({ today: today(), odometer: info.odometer, soonDist: S().soonDist, soonDays: S().soonDays });

// ---------- Recalls and warranties ----------

export const openRecalls = v => v.recalls.items.filter(r => !v.recalls.fixed[r.id]);

/** Overview rows for open recalls and warranties about to end. */
export function alertRows(vehicles) {
  const rows = [];
  for (const v of vehicles) {
    const open = openRecalls(v);
    if (open.length) {
      rows.push(h('li', { class: 'rem-row overdue' }, dot(v.colour),
        h('div', { class: 'rem-main' },
          h('div', { class: 'rem-title' }, h('a', { href: `#/car/${v.id}`, class: 'rem-car' }, v.name),
            h('a', { href: `#/car/${v.id}`, class: 'name-link' }, open.length === 1 ? `Recall: ${niceComponent(open[0].component) || open[0].id}` : `${open.length} open recalls`),
            h('span', { class: 'tag warn' }, icon('alert'), 'Recall')),
          h('span', { class: 'muted small' }, open.some(r => r.parkIt) ? 'NHTSA advises not driving it until fixed. Call a dealer.' : 'Free to fix at a dealer. Mark it fixed once done.')),
        h('div', { class: 'rem-acts' }, linkButton('View', `#/car/${v.id}`, { kind: 'small soft' }))));
    }
    const info = vehicleInfo(v);
    for (const w of v.warranties) {
      const st = warrantyStatus(w, ctxFor(v, info));
      if (st.state !== 'ending') continue;
      rows.push(h('li', { class: 'rem-row soon' }, dot(v.colour),
        h('div', { class: 'rem-main' },
          h('div', { class: 'rem-title' }, h('a', { href: `#/car/${v.id}`, class: 'rem-car' }, v.name),
            h('span', { class: 'name-link' }, `${w.name} warranty`), h('span', { class: 'tag soon' }, icon('clock'), 'Ending')),
          h('span', { class: 'muted small' }, `Ends ${warrantyLeft(st)}. Get anything covered looked at before then.`)),
        h('div', { class: 'rem-acts' }, linkButton('View', `#/car/${v.id}`, { kind: 'small' }))));
    }
  }
  return rows;
}

function warrantyLeft(st) {
  const d = distLabel(S());
  const parts = [];
  if (st.distLeft != null) parts.push(`in ${fmtNum(Math.abs(st.distLeft))} ${d}`);
  if (st.daysLeft != null) parts.push(st.daysLeft === 0 ? 'today' : `in ${plural(st.daysLeft, 'day')}`);
  return parts.join(' or ') + (parts.length > 1 ? ', whichever comes first' : '');
}

export function recallsCard(v) {
  const info = vehicleInfo(v);
  const key = recallKey(v);
  const r = v.recalls;
  const stale = r.key && r.key !== key;
  const open = openRecalls(v);
  const status = h('p', { class: 'muted small' });
  let busy = false;
  const check = async btn => {
    if (busy) return;
    if (!key) { toast('Add the year, make and model first (Edit vehicle).'); return; }
    busy = true; btn.disabled = true; status.textContent = 'Checking NHTSA…';
    try {
      const items = await fetchRecalls(v);
      store.setRecalls(v.id, items, key);
      const fresh = store.vehicle(v.id);
      toast(items.length ? `${plural(items.length, 'recall')} found, ${openRecalls(fresh).length} not marked fixed` : 'No recalls found for this model');
    } catch (err) {
      status.textContent = err.message;
      busy = false; btn.disabled = false;
    }
  };
  const checkBtn = button(r.checkedAt ? 'Check again' : 'Check for recalls', { kind: `small ${r.checkedAt ? 'ghost' : ''}`.trim(), ico: 'search', onclick: e => check(e.currentTarget) });

  const recallList = r.items.length ? h('ul', { class: 'recalls' }, r.items.map(item => {
    const fixed = !!r.fixed[item.id];
    return h('li', { class: `recall${fixed ? ' fixed' : ''}` },
      h('details', null,
        h('summary', null,
          h('span', { class: `tag ${fixed ? 'ok' : 'warn'}` }, icon(fixed ? 'check' : 'alert'), fixed ? 'Fixed' : 'Open'),
          h('span', { class: 'recall-title' }, niceComponent(item.component) || 'Recall', h('small', { class: 'muted' }, ` · ${item.id}${item.date ? ` · ${fmtDate(item.date)}` : ''}`))),
        item.parkIt ? h('p', { class: 'field-hint warn' }, 'Don’t drive or park it near buildings until this is fixed.') : null,
        item.summary ? h('p', null, item.summary) : null,
        item.consequence ? h('p', null, h('strong', null, 'Risk: '), item.consequence) : null,
        item.remedy ? h('p', null, h('strong', null, 'Fix: '), item.remedy) : null),
      h('label', { class: 'check small' }, h('input', { type: 'checkbox', checked: fixed, onchange: e => store.setRecallFixed(v.id, item.id, e.target.checked) }), h('span', null, 'Fixed or doesn’t apply')));
  })) : null;

  const warranties = v.warranties.map(w => {
    const st = warrantyStatus(w, ctxFor(v, info));
    const label = { active: ['Active', 'check', 'ok'], ending: ['Ending', 'clock', 'soon'], expired: ['Ended', 'ban', 'muted'], unknown: ['No end set', 'flag', 'muted'] }[st.state];
    const ends = [w.untilDist != null ? `${fmtNum(w.untilDist)} ${distLabel(S())}` : '', w.untilDate ? fmtDate(w.untilDate) : ''].filter(Boolean).join(' or ');
    return h('li', { class: 'warranty' },
      h('button', { type: 'button', class: 'name-link', onclick: () => warrantyDialog(v, w) }, w.name),
      h('span', { class: `tag ${label[2]}` }, icon(label[1]), label[0]),
      h('span', { class: 'muted small' }, st.state === 'active' || st.state === 'ending' ? `Ends ${warrantyLeft(st)}` : ends ? `Until ${ends}` : ''));
  });

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', null, icon('alert'), 'Recalls & warranty'),
      open.length ? h('span', { class: 'count' }, open.length) : null),
    h('div', { class: 'row-actions' }, checkBtn,
      linkButton(v.vin ? 'Check this VIN at NHTSA' : 'NHTSA recall site', nhtsaPage(v.vin), { kind: 'small ghost', external: true })),
    status,
    !key ? h('p', { class: 'muted small' }, 'Recalls are looked up by year, make and model (US vehicles). Add them with Edit below.') : null,
    r.checkedAt ? h('p', { class: 'muted small' }, stale ? 'The year, make or model changed since the last check. Check again.' :
      r.items.length ? `${plural(r.items.length, 'recall')} for ${subtitle(v)}, checked ${fmtDate(r.checkedAt.slice(0, 10))}. Not every recall applies to every car; the VIN check tells you for sure.` :
        `No recalls for ${subtitle(v)}, checked ${fmtDate(r.checkedAt.slice(0, 10))}.`) : null,
    recallList,
    h('h3', { class: 'sub top-gap' }, 'Warranties'),
    warranties.length ? h('ul', { class: 'warranties' }, warranties) : h('p', { class: 'muted small' }, 'Add the factory or extended warranty to see when it runs out.'),
    h('div', { class: 'row-actions pad' }, button('Add warranty', { kind: 'small ghost', ico: 'plus', onclick: () => warrantyDialog(v) })));
}

export function warrantyDialog(v, existing = null) {
  return openDialog(close => {
    const d = distLabel(S());
    const w = existing || {};
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      if (!read(form, 'untilDate') && !read(form, 'untilDist')) { toast('Set when it ends: a date, a reading, or both.'); return; }
      store.saveWarranty(v.id, { id: existing?.id, name: read(form, 'name'), untilDate: read(form, 'untilDate'), untilDist: read(form, 'untilDist'), note: read(form, 'note') });
      toast(existing ? 'Warranty saved' : 'Warranty added');
      close(true);
    } },
    dialogHead(existing ? 'Edit warranty' : 'Add a warranty', close, h('span', { class: 'dlg-ico' }, icon('file'))),
    field('Which', h('input', { type: 'text', name: 'name', required: true, maxlength: 60, value: w.name || '', placeholder: 'e.g. Bumper to bumper, Powertrain, Extended', autocomplete: 'off', autofocus: true })),
    h('div', { class: 'grid2' },
      field('Ends on', h('input', { type: 'date', name: 'untilDate', value: w.untilDate || '' })),
      field('Or at', numberBox('untilDist', w.untilDist ?? '', { unit: d, placeholder: 'e.g. 36,000' }))),
    h('p', { class: 'field-hint pad-x' }, 'With both, it ends at whichever comes first. A 3-year warranty on a car bought in March 2024 ends in March 2027.'),
    field('Notes', h('input', { type: 'text', name: 'note', maxlength: 200, value: w.note || '', placeholder: 'Phone number, contract number…', autocomplete: 'off' })),
    h('div', { class: 'dlg-actions' },
      existing ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: () => { store.removeWarranty(v.id, existing.id); close(); toast('Warranty deleted'); } }) : null,
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button(existing ? 'Save' : 'Add warranty', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Warranty' });
}

// ---------- Glovebox ----------

export function gloveboxDialog(v) {
  return openDialog(close => {
    const g = v.glovebox;
    const box = (k, ph = '') => field(GLOVEBOX_FIELDS[k], h('input', { type: 'text', name: k, maxlength: 80, value: g[k], placeholder: ph, autocomplete: 'off' }));
    const form = h('form', { class: 'dlg-body', onsubmit: e => {
      e.preventDefault();
      const next = {};
      for (const k of Object.keys(GLOVEBOX_FIELDS)) next[k] = read(form, k);
      store.saveVehicle({ id: v.id, glovebox: next, vin: read(form, 'vin') });
      toast('Glovebox details saved');
      close(true);
    } },
    dialogHead('Glovebox details', close, h('span', { class: 'dlg-ico' }, icon('file'))),
    h('h3', { class: 'sub' }, 'Insurance'),
    h('div', { class: 'grid2' }, box('insurer', 'e.g. State Farm'), box('policy')),
    box('insurerPhone', 'e.g. 1-800-…'),
    h('h3', { class: 'sub' }, 'Roadside help'),
    h('div', { class: 'grid2' }, box('roadside', 'e.g. AAA'), box('roadsidePhone')),
    box('memberNo'),
    h('h3', { class: 'sub' }, 'The car'),
    h('div', { class: 'grid2' }, box('tireFront', 'e.g. 35 psi'), box('tireRear', 'e.g. 33 psi')),
    h('div', { class: 'grid2' }, box('tireSize', 'e.g. 215/55R16'), box('oilType', 'e.g. 0W-20 synthetic')),
    h('div', { class: 'grid2' }, box('oilCapacity', 'e.g. 4.4 qt with filter'), box('fuelGrade', 'e.g. Regular 87')),
    field('VIN', h('input', { type: 'text', name: 'vin', maxlength: 17, value: v.vin, placeholder: '17 characters, on the dash or door frame', autocomplete: 'off', style: { textTransform: 'uppercase' } })),
    h('h3', { class: 'sub' }, 'Other'),
    box('emergency', 'Name and phone'),
    field(GLOVEBOX_FIELDS.extra, h('textarea', { name: 'extra', rows: 2, maxlength: 400, placeholder: 'Jack and spare location, lock nut key, gate code…' }, g.extra)),
    h('div', { class: 'dlg-actions' },
      h('span', { class: 'spacer' }),
      button('Cancel', { onclick: () => close() }),
      button('Save', { kind: 'primary', type: 'submit' })));
    return form;
  }, { label: 'Glovebox details' });
}

/** The printable glovebox sheet for one vehicle (or all of them). */
export function glovebox(id) {
  const list = id ? [store.vehicle(id)].filter(Boolean) : store.state.vehicles.filter(v => !v.archived);
  if (!list.length) return h('div', { class: 'card empty' }, h('h2', null, 'Nothing to print yet'), h('a', { class: 'btn', href: '#/' }, 'Overview'));
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head no-print' },
      h('div', null,
        id ? h('a', { href: `#/car/${id}`, class: 'back' }, icon('left'), list[0].name) : h('a', { href: '#/', class: 'back' }, icon('left'), 'All vehicles'),
        h('h1', null, 'Glovebox page'),
        h('p', { class: 'muted' }, 'Print it, fold it and keep it with the registration. One page per vehicle.')),
      h('div', { class: 'row-actions' },
        id ? button('Edit details', { ico: 'edit', onclick: () => gloveboxDialog(list[0]) }) : null,
        button('Print', { kind: 'primary', ico: 'file', onclick: () => print() }))),
    list.map(gloveSheet));
}

function gloveSheet(v) {
  const g = v.glovebox;
  const s = S();
  const info = vehicleInfo(v);
  const row = (label, value, cls = '') => (value ? h('div', { class: `g-row ${cls}`.trim() }, h('dt', null, label), h('dd', null, value)) : null);
  const tel = n => (n ? h('a', { href: `tel:${n.replace(/[^\d+]/g, '')}` }, n) : null);
  const due = [...info.reminders].filter(r => r.status.state !== 'unknown').sort(byUrgency).slice(0, 5);
  const open = openRecalls(v);
  const warranties = v.warranties.map(w => ({ w, st: warrantyStatus(w, ctxFor(v, info)) })).filter(x => x.st.state !== 'expired');
  const empty = !Object.values(g).some(Boolean);
  return h('article', { class: 'card glove', vars: { '--c': v.colour } },
    h('header', { class: 'glove-head' },
      h('div', null, h('h2', null, v.name), h('p', { class: 'muted' }, [subtitle(v), v.plate ? `Plate ${v.plate}` : '', v.vin ? `VIN ${v.vin}` : ''].filter(Boolean).join(' · '))),
      h('span', { class: 'muted small' }, `Printed ${fmtDate(today())}`)),
    empty ? h('p', { class: 'field-hint warn no-print' }, 'No glovebox details yet. ', h('button', { type: 'button', class: 'linkish', onclick: () => gloveboxDialog(v) }, 'Add insurance, roadside and tire details')) : null,
    h('div', { class: 'glove-grid' },
      h('section', null, h('h3', null, 'If something happens'),
        h('dl', null,
          row('Insurance', [g.insurer, g.policy ? `Policy ${g.policy}` : ''].filter(Boolean).join(' · ')),
          row('Claims phone', tel(g.insurerPhone), 'big'),
          row('Roadside', [g.roadside, g.memberNo ? `Member ${g.memberNo}` : ''].filter(Boolean).join(' · ')),
          row('Roadside phone', tel(g.roadsidePhone), 'big'),
          row('Emergency contact', g.emergency))),
      h('section', null, h('h3', null, 'At the pump and the shop'),
        h('dl', null,
          row('Tire pressure', [g.tireFront ? `Front ${g.tireFront}` : '', g.tireRear ? `Rear ${g.tireRear}` : ''].filter(Boolean).join(' · '), 'big'),
          row('Tire size', g.tireSize),
          row('Oil', [g.oilType, g.oilCapacity].filter(Boolean).join(' · ')),
          row('Fuel', g.fuelGrade || FUELS[v.fuel]),
          row('Odometer', info.odometer ? `${fmtNum(info.odometer)} ${distLabel(s)} on ${fmtDate(today())}` : '')))),
    due.length ? h('section', null, h('h3', null, 'Next services'),
      h('ul', { class: 'glove-due' }, due.map(r => h('li', null, h('strong', null, r.reminder.name), ' ',
        [r.status.dueOdo != null ? `${fmtNum(r.status.dueOdo)} ${distLabel(s)}` : '', r.status.dueDate ? fmtDate(r.status.dueDate) : ''].filter(Boolean).join(' or '),
        r.status.state === 'overdue' ? h('span', { class: 'tag warn' }, 'Overdue') : null)))) : null,
    warranties.length || open.length ? h('section', null, h('h3', null, 'Warranty and recalls'),
      h('ul', { class: 'glove-due' },
        warranties.map(({ w }) => h('li', null, h('strong', null, `${w.name} warranty`), ' until ',
          [w.untilDist != null ? `${fmtNum(w.untilDist)} ${distLabel(s)}` : '', w.untilDate ? fmtDate(w.untilDate) : ''].filter(Boolean).join(' or '), w.note ? ` · ${w.note}` : '')),
        open.map(r => h('li', null, h('strong', null, 'Open recall '), `${r.id}: ${niceComponent(r.component)}`)))) : null,
    g.extra ? h('section', null, h('h3', null, 'Notes'), h('p', { class: 'pre' }, g.extra)) : null);
}

// ---------- Yearly cost report ----------

let reportYear = '';

export function report() {
  const st = store.state;
  const s = S();
  const years = [...new Set(st.entries.map(e => e.date.slice(0, 4)))].sort().reverse();
  if (!years.length) {
    return h('div', { class: 'card empty' }, h('h2', null, 'Nothing to report yet'), h('p', null, 'Log some fill-ups and services and the yearly report appears here.'), h('a', { class: 'btn', href: '#/' }, 'Overview'));
  }
  if (!years.includes(reportYear)) reportYear = years[0];
  const rows = yearReport(st, reportYear);
  const total = rows.reduce((t, r) => t + r.total, 0);
  const fuel = rows.reduce((t, r) => t + r.fuelCost, 0);
  const dist = rows.reduce((t, r) => t + r.dist, 0);
  const worst = costliest(rows);
  const d = distLabel(s);
  const volName = s.volumeUnit === 'L' ? 'litre' : 'gallon';
  const max = Math.max(...rows.map(r => r.total), 1);

  // Fuel price: the chosen year plus the one before, for context.
  const prices = monthlyFuelPrice(st, { from: `${+reportYear - 1}-01`, to: `${reportYear}-12` });
  const monthName = m => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  const avgPrice = (() => { const ps = prices.filter(p => p.month.startsWith(reportYear)); return ps.length ? ps.reduce((t, p) => t + p.price * p.fills, 0) / ps.reduce((t, p) => t + p.fills, 0) : null; })();

  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' },
      h('div', null, h('h1', null, 'Yearly cost report'), h('p', { class: 'muted' }, 'What each vehicle cost to run, and what you paid for fuel.')),
      h('div', { class: 'row-actions' },
        h('select', { 'aria-label': 'Year', class: 'inline', onchange: e => { reportYear = e.target.value; document.dispatchEvent(new Event('vl-render')); } },
          years.map(y => h('option', { value: y, selected: y === reportYear }, y))),
        button('Print', { ico: 'file', onclick: () => print() }))),
    h('section', { class: 'card stats' },
      h('div', { class: 'stat' }, h('span', { class: 'label' }, `Spent in ${reportYear}`), h('span', { class: 'stat-val num' }, money(total, { round: true })), h('span', { class: 'muted small' }, `${money(fuel, { round: true })} fuel · ${money(total - fuel, { round: true })} service`)),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Distance'), h('span', { class: 'stat-val num' }, dist ? fmtNum(dist) : '—'), h('span', { class: 'muted small' }, `${d}, all vehicles`)),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, `Cost per ${d === 'mi' ? 'mile' : 'km'}`), h('span', { class: 'stat-val num' }, dist ? money(total / dist) : '—'), h('span', { class: 'muted small' }, 'all vehicles together')),
      h('div', { class: 'stat' }, h('span', { class: 'label' }, 'Average fuel price'), h('span', { class: 'stat-val num' }, avgPrice ? money(avgPrice) : '—'), h('span', { class: 'muted small' }, `a ${volName}`))),
    worst && rows.length > 1 ? h('p', { class: 'callout' }, icon('up'),
      h('span', null, h('strong', null, worst.vehicle.name), ` cost the most to run in ${reportYear}: ${money(worst.costPerDist)} a ${d === 'mi' ? 'mile' : 'km'}`,
        worst.serviceCost > worst.fuelCost ? ', mostly from service.' : ', mostly fuel.')) : null,
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('chart'), 'Cost per vehicle')),
      h('ul', { class: 'hbars' }, rows.map(r => h('li', null,
        h('span', { class: 'hbar-name' }, dot(r.vehicle.colour), r.vehicle.name),
        h('span', { class: 'hbar-track' }, h('span', { class: 'hbar', vars: { '--w': `${(r.total / max) * 100}%` } })),
        h('span', { class: 'hbar-val num' }, money(r.total, { round: true }))))),
      h('div', { class: 'table-wrap' }, h('table', { class: 'report' },
        h('thead', null, h('tr', null, ['Vehicle', 'Fuel', 'Service', 'Total', `Distance (${d})`, `Per ${d}`, 'Economy', `Price/${volName === 'gallon' ? 'gal' : 'L'}`].map((t, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
        h('tbody', null, rows.map(r => h('tr', { class: worst === r && rows.length > 1 ? 'worst' : '' },
          h('th', { scope: 'row' }, h('a', { href: `#/car/${r.vehicle.id}` }, r.vehicle.name)),
          h('td', { class: 'num' }, money(r.fuelCost, { round: true })),
          h('td', { class: 'num' }, money(r.serviceCost, { round: true })),
          h('td', { class: 'num strong' }, money(r.total, { round: true })),
          h('td', { class: 'num' }, r.dist ? fmtNum(r.dist) : '—'),
          h('td', { class: 'num' }, r.costPerDist != null ? money(r.costPerDist) : '—'),
          h('td', { class: 'num' }, r.economy ? `${fmtNum(r.economy, 1)} ${economyLabel(s, r.vehicle)}` : '—'),
          h('td', { class: 'num' }, r.pricePerUnit && r.vehicle.fuel !== 'electric' ? money(r.pricePerUnit) : r.pricePerUnit ? `${money(r.pricePerUnit)}/kWh` : '—'))))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, icon('fuel'), 'Fuel price'), h('span', { class: 'muted small' }, `average per ${volName}, each month, ${+reportYear - 1}–${reportYear}`)),
      prices.length >= 2
        ? lineChart(prices.map(p => ({ ...p, value: p.price })), {
          avg: avgPrice, fmtVal: n => money(n), xLabel: p => monthName(p.month), width: 960, height: 260, avgLabel: `${reportYear} average`,
          label: `Average fuel price by month, from ${money(prices[0].price)} in ${monthName(prices[0].month)} to ${money(prices.at(-1).price)} in ${monthName(prices.at(-1).month)}.`,
          tip: p => [h('strong', null, `${money(p.price)} a ${volName}`), h('span', null, monthName(p.month)), h('span', { class: 'muted' }, plural(p.fills, 'fill-up'))],
        })
        : h('p', { class: 'muted' }, 'Log fill-ups with the total paid in at least two months to see prices over time.')));
}

// ---------- Sharing with family ----------

export function shareDialog() {
  const st = store.state;
  if (!st.vehicles.length) { toast('Add a vehicle first'); return; }
  return openDialog(close => {
    const picked = new Set(st.vehicles.map(v => v.id));
    const linkOut = h('div', { class: 'share-out' });
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || !Array.isArray(data.vehicles) || !Array.isArray(data.entries)) throw new Error('That file isn’t a Vehicle Log sync file or backup.');
        close();
        await mergeDialog(data);
      } catch (err) { toast(err instanceof SyntaxError ? 'That file isn’t a sync file (it isn’t valid JSON).' : err.message); }
    } });
    const payload = () => sharePayload(store.state, [...picked]);
    const makeLink = async () => {
      if (!picked.size) { toast('Pick at least one vehicle'); return; }
      const code = await encodeShare(payload());
      const url = `${location.origin}${location.pathname}#/share/${code}`;
      const box = h('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Share link', onfocus: e => e.target.select() });
      const copy = async () => {
        try { await navigator.clipboard.writeText(url); toast('Link copied. Paste it into a text or email.'); } catch { box.focus(); toast('Select the link and copy it'); }
      };
      linkOut.replaceChildren(box, h('div', { class: 'row-actions' },
        button('Copy link', { kind: 'small primary', ico: 'copy', onclick: copy }),
        navigator.share ? button('Send…', { kind: 'small', ico: 'external', onclick: () => navigator.share({ title: 'Vehicle Log', text: 'Our cars in Vehicle Log', url }).catch(() => {}) }) : null,
        h('span', { class: 'muted small' }, `${fmtNum(url.length / 1024, 1)} KB link${url.length > 60000 ? ' · long, so a sync file may work better' : ''}`)));
      box.focus();
    };
    return h('div', { class: 'dlg-body' },
      dialogHead('Share with family', close, h('span', { class: 'dlg-ico' }, icon('users'))),
      h('p', { class: 'dlg-text' }, 'Each phone keeps its own copy. Send yours to someone and opening it merges it into theirs: new fill-ups and services are added and the latest change wins. When they log something, they send theirs back the same way.'),
      h('fieldset', { class: 'field checks' }, h('legend', { class: 'field-label' }, 'Vehicles to share'),
        h('div', { class: 'check-grid' }, st.vehicles.map(v => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: true, onchange: e => { (e.target.checked ? picked.add(v.id) : picked.delete(v.id)); linkOut.replaceChildren(); } }),
          h('span', null, dot(v.colour), ' ', v.name))))),
      h('section', { class: 'set' },
        h('h3', null, icon('external'), 'A link'),
        h('p', { class: 'muted small' }, 'The log travels inside the link itself, after the #, so it isn’t uploaded anywhere. Anyone with the link can see what’s in it.'),
        h('div', { class: 'row-actions' }, button('Make a share link', { kind: 'small', ico: 'copy', onclick: makeLink })),
        linkOut),
      h('section', { class: 'set' },
        h('h3', null, icon('file'), 'A sync file'),
        h('p', { class: 'muted small' }, 'For a long history, or to keep in a shared Google Drive, iCloud or Dropbox folder: download a sync file, and the other person merges it.'),
        h('div', { class: 'row-actions' },
          button('Download sync file', { kind: 'small', ico: 'download', onclick: () => {
            if (!picked.size) { toast('Pick at least one vehicle'); return; }
            downloadFile(`vehicle-log-sync-${today()}.json`, JSON.stringify(payload(), null, 1));
            toast('Sync file downloaded');
          } }),
          button('Merge a sync file', { kind: 'small', ico: 'upload', onclick: () => fileIn.click() }), fileIn)),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { onclick: () => close() })));
  }, { label: 'Share with family' });
}

/** Shows what a link or file holds and merges it on OK. */
export async function mergeDialog(data) {
  const vehicles = Array.isArray(data.vehicles) ? data.vehicles : [];
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const mine = new Set(store.state.vehicles.map(v => v.id));
  const names = vehicles.map(v => v.name || 'A vehicle').join(', ');
  const fresh = vehicles.filter(v => !mine.has(v.id)).length;
  const ok = await confirmDialog(`It has ${plural(vehicles.length, 'vehicle')} (${names}) and ${plural(entries.length, 'log entry', 'log entries')}.${fresh ? ` ${fresh === vehicles.length ? (fresh === 1 ? 'It’s' : 'All are') : `${fresh} of them ${fresh === 1 ? 'is' : 'are'}`} new to this phone.` : ''} Merging adds what’s new and keeps the latest version of anything changed on both phones. Nothing of yours is lost unless it was deleted there.`,
    { title: 'Merge shared vehicles?', ok: 'Merge', danger: false });
  if (!ok) return false;
  const c = store.merge(data);
  const parts = [c.vehicles ? plural(c.vehicles, 'vehicle') + ' added or updated' : '', c.entries ? plural(c.entries, 'entry', 'entries') + ' added or updated' : '', c.removed ? `${c.removed} removed` : ''].filter(Boolean);
  toast(parts.length ? `Merged: ${parts.join(', ')}` : 'Already up to date: nothing new in it');
  return true;
}

/** The #/share/… page: decode, ask, merge, then go to the overview. */
let handledCode = '';
export function shareImport(code) {
  if (code === handledCode) return h('div', { class: 'card empty' }, h('h2', null, 'Opening shared vehicles…'));
  handledCode = code;
  const node = h('div', { class: 'card empty' }, h('h2', null, 'Opening shared vehicles…'));
  decodeShare(code).then(async data => {
    const merged = await mergeDialog(data);
    history.replaceState(null, '', `${location.pathname}#/`);
    go('/');
    if (!merged) toast('Nothing merged');
  }).catch(err => {
    node.replaceChildren(h('h2', null, 'That share link didn’t work'),
      h('p', null, err.message?.startsWith('This link') ? err.message : 'It may have been cut off when it was copied. Ask for a new link, or use a sync file instead.'),
      h('a', { class: 'btn', href: '#/' }, 'Overview'));
  });
  return node;
}
