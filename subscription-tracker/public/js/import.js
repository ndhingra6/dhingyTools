// Import a bank or card statement (CSV) and turn the charges that repeat
// into subscriptions. The file is read here, in the browser; nothing is sent.
import { store, today, money } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, segmented, toast, plural } from './ui.js';
import { parseCSV, readStatement, findRecurring, matchExisting, sampleStatement } from './detect.js';
import { CATEGORIES } from './store.js';
import { cycleLabel, cycleShort } from './billing.js';
import { fmtDate, fmtMonthOf } from './dates.js';
import { methodSelect } from './forms.js';

const MAX_BYTES = 15 * 1024 * 1024;

/** What to do with each plan found: 'add', 'skip' or 'update' (the price of the one already tracked). */
function plan(c, subs) {
  const match = matchExisting(c, subs);
  const sameCycle = match && match.every === c.every && match.unit === c.unit;
  // Don't offer to go back to an old price when a newer change is already recorded.
  const knownLater = (match?.priceChanges?.at(-1)?.date || '') > c.last;
  const newPrice = !!(sameCycle && !c.varies && !knownLater && Math.abs(match.amount - c.amount) >= 0.01);
  return { name: c.name, category: c.category, match, newPrice, action: match ? (newPrice && !c.stale ? 'update' : 'skip') : c.stale ? 'skip' : 'add' };
}

export function importDialog() {
  const t = today();
  let text = '';
  let fileName = '';
  let opts = {};
  let read = null;
  let rows = [];
  let found = [];
  let plans = new Map();
  let methodId = '';
  let howOpen = false;

  return openDialog(close => {
    const body = h('div', { class: 'imp' });
    const fileIn = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain', hidden: true, onchange: e => { load(e.target.files?.[0]); e.target.value = ''; } });

    async function load(file) {
      if (!file) return;
      if (file.size > MAX_BYTES) { toast('That file is too big to be a statement (over 15 MB).'); return; }
      try {
        text = await file.text();
      } catch { toast('That file couldn’t be read.'); return; }
      fileName = file.name;
      opts = {};
      analyse();
    }
    function loadSample() {
      text = sampleStatement(t);
      fileName = 'sample-statement.csv';
      opts = {};
      analyse();
    }
    function analyse() {
      rows = parseCSV(text);
      read = readStatement(text, opts);
      found = findRecurring(read.charges, { statementEnd: read.last });
      plans = new Map(found.map(c => [c, plan(c, store.state.subs)]));
      draw();
    }
    const draw = () => body.replaceChildren(read ? results() : start());

    // ---------- Step 1: choose a file ----------
    function start() {
      const drop = h('button', { type: 'button', class: 'drop', onclick: () => fileIn.click() },
        icon('upload'), h('strong', null, 'Choose a CSV file'), h('span', { class: 'muted small' }, 'or drop it here'));
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer?.files?.[0]); });
      return h('div', { class: 'stack-sm' },
        h('p', { class: 'lead-sm' }, 'Find the subscriptions you’ve forgotten about. Download a statement from your bank or card as a CSV file, and the charges that repeat will be listed for you to add.'),
        drop,
        h('ul', { class: 'tips' },
          h('li', null, icon('calendar'), 'Three months or more works; a year or two also finds yearly plans.'),
          h('li', null, icon('check'), 'Most bank formats work: one amount column or separate money in and out, any date style.'),
          h('li', null, icon('ban'), 'The file is read in this browser. Nothing is uploaded or kept.')),
        h('p', { class: 'muted small' }, 'No statement to hand? ',
          h('button', { type: 'button', class: 'linkish', onclick: loadSample }, 'Try it with a sample one'), '.'));
    }

    // ---------- Step 2: what was found ----------
    function results() {
      const live = found.filter(c => !c.stale);
      const stale = found.filter(c => c.stale);
      const nothingRead = !read.charges.length;
      return h('div', { class: 'stack-sm' },
        h('div', { class: 'imp-file' },
          icon('file'),
          h('div', { class: 'grow' },
            h('strong', null, fileName),
            h('span', { class: 'muted small' }, read.transactions
              ? ` ${plural(read.transactions, 'transaction')}, ${fmtDate(read.first, t, { weekday: false, year: true })} to ${fmtDate(read.last, t, { weekday: false, year: true })}`
              : ' No transactions could be read')),
          button('Another file', { kind: 'small ghost', onclick: () => fileIn.click() })),
        howRead(nothingRead),
        nothingRead ? null : found.length
          ? [
            h('h3', { class: 'imp-h' }, live.length ? `Found ${plural(live.length, 'recurring charge')}` : 'No current recurring charges found'),
            live.length ? h('p', { class: 'muted small' }, 'Tick the ones to add. Names and categories can be changed now or later.') : null,
            live.length ? h('ul', { class: 'cands' }, live.map(candRow)) : null,
            stale.length ? h('details', { class: 'stale-box', open: !live.length },
              h('summary', null, `${plural(stale.length, 'charge')} that seem to have stopped`),
              h('p', { class: 'muted small' }, 'These repeated, then weren’t charged for a while: already cancelled, or now billed some other way.'),
              h('ul', { class: 'cands' }, stale.map(candRow))) : null,
          ]
          : h('div', { class: 'imp-empty' },
            h('p', null, h('strong', null, `No repeating charges in ${plural(read.charges.length, 'payment')}.`)),
            h('p', { class: 'muted small' }, 'A plan needs at least 3 payments at a steady interval (2 for yearly ones). A longer statement finds more. If the dates or amounts look wrong, check “How the file was read”.')),
        footer());
    }

    function candRow(c) {
      const p = plans.get(c);
      const per = cycleShort(c.every, c.unit);
      const meta = [cycleLabel(c.every, c.unit), `${plural(c.count, 'payment')} since ${fmtMonthOf(c.first, t)}`,
        c.stale ? `last ${fmtDate(c.last, t, { weekday: false })}` : `next ${fmtDate(c.next, t, { weekday: false })}`].join(' · ');
      const change = c.priceChanges.at(-1);
      const nameIn = h('input', { type: 'text', value: p.name, maxlength: 80, 'aria-label': 'Name', oninput: e => { p.name = e.target.value; } });
      const cat = h('select', { 'aria-label': 'Category', onchange: e => { p.category = e.target.value; } },
        Object.entries(CATEGORIES).map(([k, label]) => h('option', { value: k, selected: k === p.category }, label)));
      const row = h('li', { class: `cand${p.action === 'add' || p.action === 'update' ? ' on' : ''}${p.match ? ' matched' : ''}` });
      const setAction = a => { p.action = a; row.classList.toggle('on', a !== 'skip'); drawFooter(); };

      let pick;
      if (p.match) {
        pick = h('select', { class: 'cand-action', 'aria-label': `What to do with ${c.name}`, onchange: e => setAction(e.target.value) },
          h('option', { value: 'skip', selected: p.action === 'skip' }, 'Skip: already tracked'),
          p.newPrice ? h('option', { value: 'update', selected: p.action === 'update' }, `Update ${p.match.name} to ${money(c.amount)}`) : null,
          h('option', { value: 'add', selected: p.action === 'add' }, 'Add as a new subscription'));
      } else {
        pick = h('input', { type: 'checkbox', checked: p.action === 'add', 'aria-label': `Add ${c.name}`, onchange: e => setAction(e.target.checked ? 'add' : 'skip') });
      }

      row.append(
        h('span', { class: 'cand-pick' }, p.match ? null : pick),
        h('div', { class: 'cand-main' },
          nameIn,
          h('span', { class: 'muted small' }, meta),
          c.descriptions.length ? h('span', { class: 'muted small desc', title: c.descriptions.join('\n') }, `On your statement as “${c.descriptions.at(-1)}”`) : null,
          change ? h('span', { class: `small note ${change.to > change.from ? 'up' : ''}` }, icon('up'),
            `${change.to > change.from ? 'Went up' : 'Went down'} from ${money(change.from)} to ${money(change.to)} in ${fmtMonthOf(change.date, t)}`) : null,
          c.varies ? h('span', { class: 'small note' }, `The amount changes: ${money(c.min)} to ${money(c.max)}. Saved as ${money(c.amount)}, the recent typical amount.`) : null,
          c.approx && !c.varies ? h('span', { class: 'muted small' }, `Varies a little: ${money(c.min)} to ${money(c.max)}.`) : null,
          p.match ? h('span', { class: 'small note matched' }, icon('check'),
            `Looks like ${p.match.name}, which you track at ${money(p.match.amount)}${cycleShort(p.match.every, p.match.unit)}.`) : null,
          p.match ? pick : null),
        h('div', { class: 'cand-side' },
          h('strong', { class: 'num' }, `${c.varies ? '~' : ''}${money(c.amount)}`, h('span', { class: 'muted per' }, per)),
          c.confidence === 'high' ? null : h('span', { class: 'tag', title: 'Fewer payments, or not quite regular: check it' }, 'Check'),
          cat));
      return row;
    }

    // How the file was read: columns, date order and sign, with a preview.
    function howRead(open) {
      const cols = read.columns;
      const width = Math.max(0, ...rows.map(r => r.length));
      const sample = rows[cols.header + 1] || [];
      const colName = i => {
        const head = cols.header >= 0 ? rows[cols.header][i] : '';
        const val = String(sample[i] ?? '').slice(0, 24);
        return `${head || `Column ${i + 1}`}${val ? ` (${val})` : ''}`;
      };
      const colSelect = (key, label, { none } = {}) => h('label', { class: 'field' }, h('span', { class: 'field-label' }, label),
        h('select', { onchange: e => { opts.columns = { ...read.columns, ...(opts.columns || {}), [key]: Number(e.target.value) }; analyse(); } },
          none ? h('option', { value: -1, selected: cols[key] < 0 }, 'None') : null,
          Array.from({ length: width }, (_, i) => h('option', { value: i, selected: cols[key] === i }, colName(i)))));
      const split = cols.amount < 0;
      const setSplit = v => {
        const c = { ...read.columns };
        if (v) { c.debit = c.debit >= 0 ? c.debit : Math.max(0, c.amount); c.credit = c.credit >= 0 && c.credit !== c.debit ? c.credit : -1; c.amount = -1; }
        else { c.amount = c.debit >= 0 ? c.debit : 0; }
        opts.columns = c;
        analyse();
      };
      const preview = read.charges.slice(-3).reverse();
      const warn = !read.dateOrderSure;
      return h('details', { class: 'how', open: open || howOpen || undefined, ontoggle: e => { howOpen = e.target.open; } },
        h('summary', null, 'How the file was read', warn ? h('span', { class: 'tag soon' }, 'Check the date format') : null),
        h('div', { class: 'grid3' },
          colSelect('date', 'Date'),
          colSelect('desc', 'Description'),
          split ? null : colSelect('amount', 'Amount')),
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Amounts are in'),
          segmented([[false, 'One column'], [true, 'Separate money out and money in']], split, setSplit, { small: true, label: 'Amounts are in' })),
        split ? h('div', { class: 'grid2' }, colSelect('debit', 'Money out'), colSelect('credit', 'Money in', { none: true })) : null,
        h('div', { class: 'grid2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Dates like 03/04'),
            segmented([['mdy', 'Month first (US)'], ['dmy', 'Day first']], read.dateOrder, v => { opts.dateOrder = v; analyse(); }, { small: true, label: 'Date order' })),
          split ? null : h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Payments show as'),
            segmented([['negative', 'Minus amounts'], ['positive', 'Plus amounts']], read.sign, v => { opts.sign = v; analyse(); }, { small: true, label: 'Payments show as' }))),
        h('p', { class: 'muted small' }, preview.length ? 'The latest payments, as read:' : 'No payments were read: try other columns, or the other sign.'),
        preview.length ? h('ul', { class: 'how-preview' }, preview.map(c => h('li', null,
          h('span', { class: 'num' }, fmtDate(c.date, t, { weekday: false, year: true })),
          h('span', { class: 'grow' }, c.desc),
          h('span', { class: 'num' }, money(c.amount))))) : null,
        read.skipped ? h('p', { class: 'muted small' }, `${plural(read.skipped, 'row')} skipped (no date, description or amount).`) : null);
    }

    const addBtn = button('Add', { kind: 'primary', type: 'button', onclick: commit });
    function drawFooter() {
      const n = [...plans.values()].filter(p => p.action === 'add').length;
      const u = [...plans.values()].filter(p => p.action === 'update').length;
      addBtn.querySelector('span').textContent = n && u ? `Add ${n}, update ${u}` : u ? `Update ${plural(u, 'price')}` : `Add ${n || ''}`.trim();
      addBtn.disabled = !n && !u;
    }
    function footer() {
      drawFooter();
      return h('div', { class: 'dlg-actions' },
        found.length ? h('label', { class: 'inline-select' }, h('span', { class: 'muted small' }, 'Paid with'),
          methodSelect(methodId, id => { methodId = id; }, { t })) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        found.length ? addBtn : null);
    }

    function commit() {
      const chosen = [...plans].filter(([, p]) => p.action === 'add');
      const updates = [...plans].filter(([, p]) => p.action === 'update' && store.sub(p.match.id));
      const before = updates.map(([, p]) => structuredClone(store.sub(p.match.id)));
      const added = store.addSubs(chosen.map(([c, p]) => ({
        name: p.name.trim() || c.name, amount: c.amount, every: c.every, unit: c.unit,
        anchor: c.last, started: c.first, status: 'active', category: p.category, methodId,
        priceChanges: c.varies ? [] : c.priceChanges,
        notes: `Found in a bank statement as “${c.descriptions.at(-1)}”.${c.varies ? ` The amount changes: ${money(c.min)} to ${money(c.max)}.` : ''}`,
      })), t);
      for (const [c, p] of updates) store.changePrice(p.match.id, c.amount, c.priceChanges.at(-1)?.date || c.first);
      close(true);
      const parts = [added.length ? `Added ${plural(added.length, 'subscription')}` : '', updates.length ? `updated ${plural(updates.length, 'price')}` : ''].filter(Boolean);
      const msg = parts.join(', ');
      toast(msg.charAt(0).toUpperCase() + msg.slice(1), {
        action: 'Undo',
        onAction: () => { added.forEach(s => store.removeSub(s.id)); before.forEach(b => store.saveSub(b)); },
      });
    }

    draw();
    return h('div', { class: 'dlg-body' }, dialogHead('Import a bank statement', close, h('span', { class: 'dlg-ico' }, icon('file'))), body, fileIn);
  }, { wide: true, label: 'Import a bank statement' });
}
