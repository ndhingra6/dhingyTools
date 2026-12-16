// Import a bank or card statement (CSV): read it in the browser, guess a
// category for each line, let the user check them, and add the ones ticked.
import { store, today, money } from './ctx.js';
import { h, icon, button, openDialog, dialogHead, segmented, toast, plural } from './ui.js';
import { readTransactions, guessCategory, learnCategories, isDuplicate, isTransfer, prettyName, sampleStatement } from './statement.js';
import { fmtDate } from './dates.js';
import { sourceOf, readSource, sourceCurrency, splitterMatch } from './links.js';

/** Why Bill Splitter left a statement line unticked. */
function splitNote(m) {
  if (m.type === 'payback') return `Looks like ${m.who ? `${m.who} paying you back` : 'a payback'} (Bill Splitter), so not income`;
  if (m.type === 'settle') return `Looks like paying ${m.who || 'a friend'} back (Bill Splitter); your shares already count`;
  if (m.type === 'lent') return `Bought for ${m.who || 'a friend'}, who owes you for it (Bill Splitter), so not your spending`;
  if (!m.share) return 'A bill you paid for friends in Bill Splitter, so not your spending';
  return `A bill you split in Bill Splitter; your ${money(m.share)} share already counts`;
}

export function importDialog() {
  return openDialog(close => {
    const body = h('div', { class: 'dlg-body imp' });
    let fileName = '', text = '', opts = {};

    const pickFile = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', hidden: true, onchange: async e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (f) load(f.name, await f.text());
    } });

    function load(name, content) {
      fileName = name; text = content; opts = {};
      review();
    }

    function start() {
      const drop = h('button', { type: 'button', class: 'drop', onclick: () => pickFile.click() },
        icon('upload'), h('strong', null, 'Choose a CSV file'), h('span', { class: 'muted small' }, 'or drop it here'));
      drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', async e => {
        e.preventDefault(); drop.classList.remove('over');
        const f = e.dataTransfer.files?.[0];
        if (f) load(f.name, await f.text());
      });
      body.replaceChildren(
        dialogHead('Import a bank statement', close, h('span', { class: 'dlg-ico' }, icon('file'))),
        h('p', { class: 'lead-sm' }, 'Download your transactions as a CSV file from your bank’s or card’s website, then open it here. Each line gets a category, and you choose which to add.'),
        drop, pickFile,
        h('ul', { class: 'tips' },
          h('li', null, icon('check'), 'The file is read in this browser and never uploaded.'),
          h('li', null, icon('sparkle'), 'Categories are guessed from the description, and learn from the ones you’ve set before.'),
          h('li', null, icon('repeat'), 'Lines you’ve already added are spotted and left unticked.')),
        h('div', { class: 'dlg-actions' },
          button('Try a sample statement', { kind: 'ghost', onclick: () => load('sample-statement.csv', sampleStatement(today())) }),
          h('span', { class: 'spacer' }),
          button('Cancel', { onclick: () => close() })));
    }

    function review() {
      let read;
      try { read = readTransactions(text, opts); } catch { read = null; }
      const head = dialogHead('Check and add', close, h('span', { class: 'dlg-ico' }, icon('file')));
      const fileRow = h('div', { class: 'imp-file' }, icon('file'), h('span', { class: 'grow' }, fileName),
        button('Choose another', { kind: 'small ghost', onclick: () => pickFile.click() }), pickFile);
      if (!read || !read.txns.length) {
        body.replaceChildren(head, fileRow, h('div', { class: 'imp-empty' },
          h('strong', null, 'No transactions found in this file.'),
          h('span', { class: 'muted small' }, 'Check that it’s a CSV export with a date, a description and an amount on each line.')),
        h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Back', { onclick: start })));
        return;
      }
      const cats = store.state.categories;
      const learned = learnCategories(store.state.txns);
      // With Bill Splitter linked, paybacks, settling up and bills you split are explained there.
      const splitLink = store.state.links['bill-splitter'];
      const splitSrc = sourceOf('bill-splitter');
      let splits = splitLink.on ? readSource(splitSrc) : null;
      if (splits && sourceCurrency(splitSrc, splits) !== store.state.settings.currency) splits = null;
      const lines = read.txns.map(l => {
        const dup = isDuplicate(l, store.state.txns);
        const transfer = isTransfer(l.desc);
        const split = !dup && !transfer ? splitterMatch(l, splits, splitLink) : null;
        return { ...l, dup, transfer, split, on: !dup && !transfer && !split, note: prettyName(l.desc), categoryId: guessCategory(l.desc, l.kind, cats, learned) };
      });

      const list = h('ul', { class: 'imp-lines' });
      const addBtn = button('Add', { kind: 'primary' });
      const count = () => {
        const n = lines.filter(l => l.on).length;
        addBtn.querySelector('span').textContent = n ? `Add ${plural(n, 'transaction')}` : 'Add';
        addBtn.disabled = !n;
      };
      const catOptions = (kind, v) => [h('option', { value: '' }, 'No category'),
        ...cats.filter(c => c.kind === kind && !c.archived).map(c => h('option', { value: c.id, selected: c.id === v }, `${c.emoji}  ${c.name}`))];
      list.append(...lines.map(l => {
        const li = h('li', { class: `imp-line${l.on ? ' on' : ''}` });
        li.append(
          h('input', { type: 'checkbox', checked: l.on, 'aria-label': `Add ${l.desc}`, onchange: e => { l.on = e.target.checked; li.classList.toggle('on', l.on); count(); } }),
          h('span', { class: 'imp-main' },
            h('input', { type: 'text', value: l.note, 'aria-label': 'Note', maxlength: 120, oninput: e => { l.note = e.target.value; } }),
            h('span', { class: 'muted small desc', title: l.desc }, `${fmtDate(l.date, today())} · ${l.desc}`),
            l.dup ? h('span', { class: 'note matched small' }, icon('check'), 'Already added') : null,
            l.transfer ? h('span', { class: 'note up small' }, icon('repeat'), 'Looks like a transfer between your accounts') : null,
            l.split ? h('span', { class: 'note up small' }, icon('users'), splitNote(l.split)) : null),
          h('span', { class: 'imp-side' },
            h('strong', { class: `num ${l.kind}` }, `${l.kind === 'income' ? '+' : '−'}${money(l.amount)}`),
            h('select', { 'aria-label': 'Category', onchange: e => { l.categoryId = e.target.value; } }, catOptions(l.kind, l.categoryId))));
        return li;
      }));
      addBtn.addEventListener('click', () => {
        const chosen = lines.filter(l => l.on);
        store.addTxns(chosen.map(l => ({ date: l.date, amount: l.amount, kind: l.kind, categoryId: l.categoryId, note: l.note, desc: l.desc })));
        close(chosen.length);
        toast(`${plural(chosen.length, 'transaction')} added`);
      });
      count();

      const sortedNone = lines.filter(l => l.on && !l.categoryId).length;
      body.replaceChildren(head, fileRow,
        h('details', { class: 'how' },
          h('summary', null, icon('edit'), 'How the file was read'),
          h('p', { class: 'muted small' }, `${plural(read.txns.length, 'transaction')} from ${fmtDate(read.first, today())} to ${fmtDate(read.last, today())}${read.skipped ? `; ${plural(read.skipped, 'line')} skipped` : ''}.`),
          h('div', { class: 'grid2' },
            h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Dates like 03/04'),
              segmented([['mdy', 'March 4'], ['dmy', '3 April']], read.dateOrder, v => { opts.dateOrder = v; review(); }, { small: true, label: 'Date order' })),
            read.columns.amount >= 0 ? h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Spending is shown as'),
              segmented([['negative', 'Minus amounts'], ['positive', 'Plus amounts']], read.sign, v => { opts.sign = v; review(); }, { small: true, label: 'Spending sign' })) : null)),
        h('p', { class: 'muted small' }, `${plural(lines.filter(l => l.on).length, 'line')} ticked.`,
          sortedNone ? ` ${sortedNone} couldn’t be matched to a category; pick one, or add them and sort them later.` : ' Check the categories, then add them.'),
        list,
        h('div', { class: 'dlg-actions' }, button('Back', { kind: 'ghost', onclick: start }), h('span', { class: 'spacer' }), button('Cancel', { onclick: () => close() }), addBtn));
    }

    start();
    return body;
  }, { wide: true, label: 'Import a bank statement' });
}

