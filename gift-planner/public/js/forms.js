// Add/edit dialogs for people, occasions and gifts, plus Settings.
import { h, icon, button, field, openDialog, dialogHead, confirmDialog, chipInput, segmented, toast, money, avatar, downloadFile, deliveryText } from './ui.js';
import { store, go, now } from './ctx.js';
import { STATUSES, STATUS_LABEL, PERSON_COLORS, nextOccasionFor, budgetFor, deliveryInfo, leadDaysFor } from './store.js';
import { OCCASION_TYPES, occasionType, nextOccasionDate, monthName, todayISO, nextBirthday, formatDate, daysUntil } from './dates.js';
import { REGIONS, region as getRegion, safeUrl } from './shop.js';
import { getKey, setKey } from './live.js';
import { calendarSection, installSection, atlasSection, atlasFriend, addressBlock } from './connect.js';
import { applyTheme, getPref, setPref, PALETTES } from './theme.js';
import { similarPastGifts, ageOn } from './history.js';
import { evenSplit, myCost, othersTotal } from './spending.js';

const RELATIONSHIPS = ['Partner', 'Spouse', 'Mom', 'Dad', 'Sister', 'Brother', 'Daughter', 'Son', 'Grandmother', 'Grandfather',
  'Aunt', 'Uncle', 'Cousin', 'Niece', 'Nephew', 'Friend', 'Best friend', 'Coworker', 'Boss', 'Neighbour', 'Teacher', 'In-law'];

const numberInput = (value, attrs = {}) => h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', value: value ?? '', ...attrs });

// ---------- Person ----------

export function personDialog(person = null) {
  const isNew = !person;
  const p = person || { name: '', relationship: '', birthday: '', interests: [], budget: null, notes: '', color: PERSON_COLORS[store.state.people.length % PERSON_COLORS.length] };
  return openDialog(close => {
    const name = h('input', { type: 'text', required: true, maxlength: 80, value: p.name, autofocus: true, autocomplete: 'off' });
    const rel = h('input', { type: 'text', maxlength: 60, value: p.relationship, list: 'rel-list', placeholder: 'e.g. Sister, Friend' });
    const relList = h('datalist', { id: 'rel-list' }, RELATIONSHIPS.map(r => h('option', { value: r })));
    const [bm, bd] = p.birthday ? p.birthday.split('-') : ['', ''];
    const month = h('select', { 'aria-label': 'Birthday month' }, h('option', { value: '' }, 'Month'),
      Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1).padStart(2, '0'), selected: +bm === i + 1 }, monthName(i + 1))));
    const day = h('select', { 'aria-label': 'Birthday day' }, h('option', { value: '' }, 'Day'),
      Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1).padStart(2, '0'), selected: +bd === i + 1 }, i + 1)));
    const budget = numberInput(p.budget, { placeholder: 'e.g. 75' });
    const thisYear = now().getFullYear();
    const byear = h('input', { type: 'number', inputmode: 'numeric', min: 1900, max: thisYear, step: 1, value: p.birthYear ?? '', placeholder: `e.g. ${thisYear - 8}` });
    const ageHint = h('span', { class: 'field-hint' });
    const drawAge = () => {
      const y = +byear.value;
      const birthday = month.value && day.value ? `${month.value}-${day.value}` : '';
      const date = birthday ? nextBirthday(birthday, now()) : `${thisYear}-12-31`;
      const age = y >= 1900 && y <= thisYear ? ageOn(y, birthday, date) : null;
      ageHint.textContent = age != null && age < 18 ? (birthday ? `Turning ${age} on their next birthday. Suggestions will suit that age.` : `Turns ${age} this year. Suggestions will suit that age.`)
        : 'Optional. For children, so gift ideas match their age.';
    };
    byear.addEventListener('input', drawAge);
    month.addEventListener('change', drawAge);
    day.addEventListener('change', drawAge);
    drawAge();
    const interests = chipInput(p.interests, { placeholder: 'Type an interest and press Enter' });
    const notes = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Sizes, favourite colours, things to avoid…' }, p.notes);
    let color = p.color;
    const swatches = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colour' });
    const drawSwatches = () => swatches.replaceChildren(...PERSON_COLORS.map(c => h('button', {
      type: 'button', class: 'swatch', role: 'radio', 'aria-checked': String(c === color), 'aria-label': c, vars: { '--c': c },
      onclick: () => { color = c; drawSwatches(); },
    })));
    drawSwatches();

    const submit = e => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      const birthday = month.value && day.value ? `${month.value}-${day.value}` : '';
      const saved = store.savePerson({ ...p, name: name.value, relationship: rel.value, birthday, birthYear: byear.value, budget: budget.value, interests: interests.values, notes: notes.value, color });
      toast(isNew ? `Added ${saved.name}` : 'Saved');
      close(saved);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(isNew ? 'Add a person' : `Edit ${p.name}`, close, 'user'),
      h('div', { class: 'grid2' },
        field('Name', name),
        field('Relationship', h('div', null, rel, relList))),
      h('div', { class: 'grid2' },
        field('Birthday', h('div', { class: 'inline' }, month, day), 'Optional. Shows up in “Coming up”.'),
        field('Usual budget', budget, 'Per occasion. You can change it for each occasion.')),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Birth year'), byear, ageHint),
      field('Interests', interests.el, 'Used to suggest gifts. Hobbies, favourite things, fandoms…'),
      field('Notes', notes),
      field('Colour', swatches),
      h('div', { class: 'dlg-actions' },
        !isNew ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          const n = store.state.gifts.filter(g => g.personId === p.id).length;
          if (await confirmDialog(`Delete ${p.name}${n ? ` and their ${n} saved gift${n === 1 ? '' : 's'}` : ''}? This can't be undone.`)) {
            store.removePerson(p.id); close(null); toast(`Deleted ${p.name}`); go('/people');
          }
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Add person' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'Add a person' : 'Edit person' });
}

// ---------- Occasion ----------

export function occasionDialog(occasion = null, defaults = {}) {
  const isNew = !occasion;
  const o = occasion || {
    name: defaults.name || '', type: defaults.type || 'christmas', date: defaults.date || '',
    notes: '', recipients: (defaults.personIds || []).map(personId => ({ personId, budget: null })),
  };
  if (isNew && !o.date) o.date = nextOccasionDate(o.type, now()) || '';
  if (isNew && !o.name) o.name = defaultName(o.type, o.date);
  return openDialog(close => {
    let nameTouched = !isNew || !!defaults.name;
    const type = h('select', null, OCCASION_TYPES.map(t => h('option', { value: t.id, selected: t.id === o.type }, t.label)));
    const name = h('input', { type: 'text', required: true, maxlength: 80, value: o.name, oninput: () => { nameTouched = true; } });
    const date = h('input', { type: 'date', required: true, value: o.date });
    const dateHint = h('span', { class: 'field-hint' });
    const showHint = () => {
      const t = occasionType(type.value);
      dateHint.textContent = t.date ? '' : `Pick the date${['diwali', 'eid', 'hanukkah', 'lunar-new-year'].includes(t.id) ? ' (it changes every year)' : ''}.`;
    };
    type.addEventListener('change', () => {
      const d = nextOccasionDate(type.value, now());
      if (d) date.value = d;
      if (!nameTouched) name.value = defaultName(type.value, date.value);
      showHint();
    });
    date.addEventListener('change', () => { if (!nameTouched) name.value = defaultName(type.value, date.value); });
    showHint();

    const rows = store.state.people.map(p => {
      const current = o.recipients.find(r => r.personId === p.id);
      const check = h('input', { type: 'checkbox', checked: !!current });
      const amt = numberInput(current?.budget, { placeholder: p.budget != null ? String(p.budget) : 'Budget', 'aria-label': `Budget for ${p.name}` });
      return { p, check, amt, el: h('label', { class: 'pick-row' }, check, avatar(p, 'sm'), h('span', { class: 'pick-name' }, p.name, p.relationship ? h('small', null, p.relationship) : null), h('span', { class: 'money-in' }, amt)) };
    });
    const notes = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Where, who’s hosting, gift-exchange rules…' }, o.notes);

    const submit = e => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      if (!date.value) { date.focus(); return; }
      const recipients = rows.filter(r => r.check.checked).map(r => ({ personId: r.p.id, budget: r.amt.value }));
      const saved = store.saveOccasion({ ...o, type: type.value, name: name.value, date: date.value, notes: notes.value, recipients });
      toast(isNew ? `Added ${saved.name}` : 'Saved');
      close(saved);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(isNew ? 'Add an occasion' : `Edit ${o.name}`, close, 'calendar'),
      h('div', { class: 'grid2' }, field('Kind', type), h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Date'), date, dateHint)),
      field('Name', name),
      h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, 'Who you’re giving to, and how much'),
        rows.length ? h('div', { class: 'pick-list' }, rows.map(r => r.el))
          : h('p', { class: 'muted small' }, 'Add people first, then pick them here.'),
        rows.length ? h('span', { class: 'field-hint' }, 'Leave a budget empty to use the person’s usual budget.') : null),
      field('Notes', notes),
      h('div', { class: 'dlg-actions' },
        !isNew ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          if (await confirmDialog(`Delete ${o.name}? Gifts planned for it stay on each person's list.`)) {
            store.removeOccasion(o.id); close(null); toast(`Deleted ${o.name}`); go('/occasions');
          }
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Add occasion' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'Add an occasion' : 'Edit occasion', wide: true });
}

function defaultName(typeId, date) {
  const t = occasionType(typeId);
  if (['christmas', 'hanukkah', 'diwali', 'eid', 'lunar-new-year'].includes(t.id) && date) return `${t.label} ${date.slice(0, 4)}`;
  return t.id === 'other' ? '' : t.label;
}

/** Turns an upcoming birthday into an occasion for that person. */
export function planBirthday(person) {
  const date = nextBirthday(person.birthday, now());
  return occasionDialog(null, { type: 'birthday', date, name: `${person.name}'s birthday`, personIds: [person.id] });
}

// ---------- Gift ----------

export function giftDialog(gift = null, defaults = {}) {
  const isNew = !gift?.id;
  const g = { title: '', url: '', price: null, estimate: null, notes: '', status: 'idea', personId: '', occasionId: null, store: '', givenOn: '', shares: [], paidBy: '', mySettled: false, ...defaults, ...(gift || {}) };
  if (defaults.status) g.status = defaults.status;
  const people = store.state.people;
  if (!people.length) { toast('Add a person first.'); return Promise.resolve(null); }
  return openDialog(close => {
    const title = h('input', { type: 'text', required: true, maxlength: 200, value: g.title, autofocus: !defaults.focus, placeholder: 'e.g. Pour-over coffee set' });
    const person = h('select', { required: true }, !g.personId ? h('option', { value: '' }, 'Choose…') : null,
      people.map(p => h('option', { value: p.id, selected: p.id === g.personId }, p.name)));
    const occasion = h('select');
    const fillOccasions = () => {
      const pid = person.value;
      const list = store.state.occasions
        .filter(o => o.id === g.occasionId || (o.recipients.some(r => r.personId === pid) && daysUntil(o.date, now()) >= -30))
        .sort((a, b) => a.date.localeCompare(b.date));
      occasion.replaceChildren(h('option', { value: '' }, 'Not decided yet'),
        ...list.map(o => h('option', { value: o.id, selected: o.id === g.occasionId }, `${o.name} · ${formatDate(o.date, { weekday: false })}`)));
    };
    let status = g.status;
    const statusSeg = segmented(STATUSES.map(s => [s, STATUS_LABEL[s]]), status, v => { status = v; drawTiming(); drawGiven(); }, { label: 'Status' });

    // Gift history: warn when this is close to something already given.
    const similarNote = h('div', { class: 'similar-note', role: 'status' });
    function drawSimilar() {
      const hits = similarPastGifts(store.state, person.value, title.value, { ignoreId: g.id, now: now() });
      const p = store.person(person.value);
      similarNote.replaceChildren(...(hits.length && p ? [icon('note'), h('span', null, `Close to what you gave ${p.name} before: `,
        hits.slice(0, 2).map((x, i) => [i ? '; ' : '', h('strong', null, x.gift.title), ` (${x.date.slice(0, 4)})`]))] : []));
      similarNote.hidden = !hits.length;
    }
    title.addEventListener('input', drawSimilar);
    person.addEventListener('change', drawSimilar);

    // When it was given, for gifts with no occasion (gift history needs a year).
    const givenOn = h('input', { type: 'date', value: g.givenOn || '' });
    const givenField = h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Given on'), givenOn,
      h('span', { class: 'field-hint' }, 'Puts it in the right year of their gift history. Leave empty for today.'));
    function drawGiven() { givenField.hidden = status !== 'given' || !!occasion.value; }
    occasion.addEventListener('change', drawGiven);
    const storeIn = h('input', { type: 'text', maxlength: 60, value: g.store, list: 'store-list', placeholder: 'e.g. Target, a local bookshop' });
    const storeList = h('datalist', { id: 'store-list' }, [...new Set(store.state.gifts.map(x => x.store).filter(Boolean))].sort().map(v => h('option', { value: v })));

    // Ordering: when an idea needs ordering, and when an ordered gift arrives.
    const arrives = h('input', { type: 'date', value: g.arrivesBy || '', autofocus: defaults.focus === 'arrives', oninput: () => drawTiming() });
    const lead = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 365, step: 1, value: g.leadDays ?? '', placeholder: String(leadDaysFor(store.state, {})), oninput: () => drawTiming() });
    const arrivesHint = h('span', { class: 'field-hint' });
    const leadHint = h('span', { class: 'field-hint' });
    const arrivesField = h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Expected arrival'), arrives, arrivesHint);
    const leadField = h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Days to arrive'), lead, leadHint);
    const hintFor = (el, info, fallback) => {
      el.textContent = info ? deliveryText(info, { long: true }) : fallback;
      el.className = `field-hint${info && info.level !== 'info' ? ` due-${info.level}` : ''}`;
    };
    function drawTiming() {
      arrivesField.hidden = status !== 'ordered';
      leadField.hidden = status !== 'idea';
      const draft = { status, occasionId: occasion.value || null, arrivesBy: arrives.value, leadDays: lead.value === '' ? null : Math.max(0, Math.round(+lead.value)) };
      const info = deliveryInfo(store.state, draft, now());
      if (status === 'ordered') hintFor(arrivesHint, info, arrives.value ? '' : 'From your order confirmation. You’ll get a warning if it won’t arrive in time.');
      if (status === 'idea') hintFor(leadHint, info, occasion.value ? '' : 'Pick an occasion to see when to order.');
    }
    person.addEventListener('change', () => { fillOccasions(); drawTiming(); });
    occasion.addEventListener('change', drawTiming);
    fillOccasions();
    drawTiming();
    const price = numberInput(g.price, { placeholder: g.estimate ? `about ${money(g.estimate[0])}–${money(g.estimate[1])}` : 'What it cost', autofocus: defaults.focus === 'price' });

    // Sharing the cost with others.
    let shares = (g.shares || []).map(x => ({ ...x }));
    let paidBy = g.paidBy || '';
    const shareBox = h('div', { class: 'share-box' });
    const shareSum = h('p', { class: 'small share-sum' });
    const names = h('datalist', { id: 'share-names' }, store.state.people.map(p => h('option', { value: p.name })));
    function drawShares() {
      const rows = shares.map((x, i) => h('div', { class: 'share-row' },
        h('input', { type: 'text', maxlength: 60, value: x.name, list: 'share-names', placeholder: 'Name, e.g. Dev', 'aria-label': 'Who is chipping in',
          oninput: e => { const was = x.name; x.name = e.target.value; if (paidBy && paidBy === was) paidBy = x.name; drawSum(); drawPaidBy(); } }),
        h('span', { class: 'money-in' }, numberInput(x.amount, { placeholder: 'Their share', 'aria-label': 'Their share', oninput: e => { x.amount = e.target.value === '' ? null : +e.target.value; drawSum(); } })),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove', onclick: () => { if (paidBy === x.name) paidBy = ''; shares.splice(i, 1); drawShares(); } }, icon('x'))));
      shareBox.replaceChildren(...rows,
        h('div', { class: 'row-actions' },
          button(shares.length ? 'Add someone' : 'Split with someone', { kind: 'small', ico: 'plus', onclick: () => { shares.push({ name: '', amount: null, settled: false }); drawShares(); shareBox.querySelector('.share-row:last-of-type input')?.focus(); } }),
          shares.length ? button('Split evenly', { kind: 'small ghost', onclick: () => {
            const total = parseFloat(price.value);
            if (!(total > 0)) { price.focus(); toast('Enter the full price first.'); return; }
            const { each } = evenSplit(total, shares.length);
            shares.forEach(x => { x.amount = each; });
            drawShares();
          } }) : null),
        shares.length ? paidBySel : null, shareSum);
      drawPaidBy();
      drawSum();
    }
    const paidBySel = h('label', { class: 'inline-field' }, h('span', null, 'Who paid the shop?'), h('select', { onchange: e => { paidBy = e.target.value; drawSum(); } }));
    function drawPaidBy() {
      const sel = paidBySel.querySelector('select');
      sel.replaceChildren(h('option', { value: '' }, 'I did'), ...shares.filter(x => x.name.trim()).map(x => h('option', { value: x.name, selected: x.name === paidBy }, x.name)));
    }
    function drawSum() {
      if (!shares.length) { shareSum.textContent = 'Price is the full price. Split it to track who owes what.'; return; }
      const total = parseFloat(price.value);
      const draft = { price: total > 0 ? total : null, shares: shares.map(x => ({ amount: x.amount || 0 })) };
      if (draft.price == null) { shareSum.textContent = 'Enter the full price to see your share.'; return; }
      const others = othersTotal(draft);
      const mine = myCost(draft);
      shareSum.textContent = others > total ? `The shares add up to more than the price (${money(others, { cents: true })}).`
        : `Your share: ${money(mine, { cents: true })}. ${paidBy ? `You owe ${paidBy} that.` : `Others owe you ${money(others, { cents: true })}.`} Budgets and spending count only your share.`;
    }
    price.addEventListener('input', drawSum);
    const url = h('input', { type: 'url', maxlength: 2000, value: g.url, placeholder: 'https://…' });
    const notes = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Size, colour, where you saw it…' }, g.notes);

    // Posting: show the person's Friend Atlas address when the gift has to be sent.
    const post = h('input', { type: 'checkbox', checked: g.post, onchange: () => drawPost() });
    const postInfo = h('div');
    function drawPost() {
      const p = store.person(person.value);
      const f = post.checked && p ? atlasFriend(p) : null;
      postInfo.replaceChildren(!post.checked || !p ? '' : f ? addressBlock(f, { label: 'Post to' })
        : h('p', { class: 'small muted' }, `No address for ${p.name}. Import them from Friend Atlas (in Settings) to see it here.`));
    }
    person.addEventListener('change', () => drawPost());
    drawPost();

    const submit = e => {
      e.preventDefault();
      if (!title.value.trim()) { title.focus(); return; }
      if (!person.value) { person.focus(); return; }
      if (url.value && !safeUrl(url.value)) { url.setCustomValidity('Use a link that starts with https://'); url.reportValidity(); return; }
      const cleanShares = shares.filter(x => x.name.trim());
      const saved = store.saveGift({ ...g, title: title.value, personId: person.value, occasionId: occasion.value || null, status, price: price.value, url: safeUrl(url.value), notes: notes.value,
        arrivesBy: arrives.value, leadDays: lead.value, post: post.checked, store: storeIn.value, givenOn: status === 'given' && !occasion.value ? givenOn.value : g.givenOn,
        shares: cleanShares, paidBy: cleanShares.some(x => x.name === paidBy) ? paidBy : '' });
      toast(isNew ? 'Gift saved' : 'Saved');
      close(saved);
    };
    url.addEventListener('input', () => url.setCustomValidity(''));
    drawSimilar();
    drawGiven();
    drawShares();
    return h('form', { class: 'dlg-body', onsubmit: submit, novalidate: true },
      dialogHead(isNew ? 'Add a gift idea' : 'Edit gift', close, 'gift'),
      field('Gift', title),
      similarNote,
      h('div', { class: 'grid2' }, field('For', person), field('Occasion', occasion)),
      field('Status', statusSeg),
      leadField, arrivesField, givenField,
      h('div', { class: 'grid2' }, field('Price', price, 'Counts toward the budget once ordered or bought.'), field('Link', url)),
      field('Store', h('div', null, storeIn, storeList), 'Groups your shopping list by shop.'),
      h('details', { class: 'field share', open: shares.length > 0 }, h('summary', { class: 'field-label' }, 'Split the cost', shares.length ? h('span', { class: 'count' }, shares.length) : null), names, shareBox),
      field('Notes', notes),
      h('label', { class: 'field toggle tight' }, post, h('span', null, h('span', { class: 'field-label' }, 'I need to post this'), h('span', { class: 'field-hint' }, 'Shows their address from Friend Atlas.'))),
      postInfo,
      h('div', { class: 'dlg-actions' },
        !isNew ? button('Delete', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
          if (await confirmDialog(`Delete “${g.title}”?`)) { store.removeGift(g.id); close(null); toast('Gift deleted'); }
        } }) : null,
        h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button(isNew ? 'Save idea' : 'Save', { kind: 'primary', type: 'submit' })));
  }, { label: isNew ? 'Add a gift idea' : 'Edit gift' });
}

const NEXT = { idea: 'ordered', ordered: 'bought', bought: 'wrapped', wrapped: 'given' };
export const nextStatus = s => NEXT[s] || null;
export const advanceLabel = s => ({ idea: 'Mark ordered', ordered: 'Mark arrived', bought: 'Mark wrapped', wrapped: 'Mark given' })[s];

/**
 * Moves a gift to its next status. Asks for the price when it's first paid
 * for, and for the expected arrival date when it's ordered.
 */
export function advanceGift(g, to = nextStatus(g.status)) {
  if (!to) return;
  if (to === 'ordered' && !g.arrivesBy) { giftDialog(g, { status: to, focus: g.price == null ? 'price' : 'arrives' }); return; }
  if (to !== 'idea' && g.status === 'idea' && g.price == null) { giftDialog(g, { status: to, focus: 'price' }); return; }
  store.setStatus(g.id, to);
  toast(`${g.title}: ${STATUS_LABEL[to].toLowerCase()}`, { action: 'Undo', onAction: () => store.setStatus(g.id, g.status) });
}

/** Default occasion and budget to plan a person's gifts against. */
export function planningContext(personId) {
  const occ = nextOccasionFor(store.state, personId, now());
  const person = store.person(personId);
  return { occasion: occ, budget: occ ? budgetFor(store.state, occ, personId) : person?.budget ?? null };
}

// ---------- Settings ----------

export function settingsDialog() {
  return openDialog(close => {
    const s = store.state;
    const palette = h('div', { class: 'palettes', role: 'radiogroup', 'aria-label': 'Colour theme' });
    const drawPalettes = () => palette.replaceChildren(...Object.entries(PALETTES).map(([key, p]) => h('button', {
      type: 'button', role: 'radio', class: 'palette', 'aria-checked': String(getPref('palette') === key),
      onclick: () => { setPref('palette', key); applyTheme(); drawPalettes(); },
    }, h('span', { class: 'palette-dots' }, p.dots.map(c => h('i', { vars: { '--c': c } }))), p.label)));
    drawPalettes();
    const mode = segmented([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], getPref('mode'), v => { setPref('mode', v); applyTheme(); }, { label: 'Light or dark' });
    const decor = h('input', { type: 'checkbox', checked: getPref('decor') !== 'off', onchange: e => { setPref('decor', e.target.checked ? 'on' : 'off'); applyTheme(); } });
    const regionSel = h('select', { onchange: e => { store.setRegion(e.target.value); toast(`Prices in ${getRegion(e.target.value).currency}`); } },
      Object.entries(REGIONS).map(([k, r]) => h('option', { value: k, selected: k === s.settings.region }, `${r.label} (${r.amazon.replace('www.', '')}, ${r.currency})`)));

    const keyInput = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: getKey() ? 'Saved — paste a new key to replace it' : 'sk-ant-…', 'aria-label': 'Anthropic API key' });
    const keyState = h('span', { class: 'field-hint' });
    const drawKeyState = () => { keyState.textContent = getKey() ? 'A key is saved in this browser.' : 'No key saved. Live search is off.'; };
    drawKeyState();
    const saveKey = () => {
      const v = keyInput.value.trim();
      if (!v) return;
      if (!/^sk-ant-/.test(v)) { toast('That doesn’t look like an Anthropic API key (they start with sk-ant-).'); return; }
      setKey(v); keyInput.value = ''; keyInput.placeholder = 'Saved — paste a new key to replace it'; drawKeyState(); toast('API key saved. Live search is on.');
    };

    const fileInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!store.isEmpty() && !(await confirmDialog('Importing replaces everything on this list with the file’s contents.', { title: 'Replace your list?', ok: 'Replace' }))) return;
      try {
        const c = store.importJSON(await file.text());
        toast(`Imported ${c.people} people, ${c.occasions} occasions and ${c.gifts} gifts`);
        close(); go('/');
      } catch (err) { toast(err instanceof SyntaxError ? 'That file isn’t valid JSON.' : err.message); }
    } });

    return h('div', { class: 'dlg-body' },
      dialogHead('Settings', close, 'sliders'),
      h('section', { class: 'set' }, h('h3', null, 'Look'),
        field('Colours', palette),
        h('div', { class: 'grid2' }, field('Light or dark', mode),
          h('label', { class: 'field toggle' }, decor, h('span', null, h('span', { class: 'field-label' }, 'Lights and snow'), h('span', { class: 'field-hint' }, 'Snow stays still if your device asks for reduced motion.'))))),
      h('section', { class: 'set' }, h('h3', null, 'Shopping'),
        field('Store and currency', regionSel, 'Which Amazon and Google site searches open, and the currency for budgets.'),
        field('Days for a gift to arrive', h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 365, step: 1, value: s.settings.leadDays,
          onchange: e => { store.setLeadDays(e.target.value); e.target.value = store.state.settings.leadDays; } }),
        'Gift Planner reminds you to order this many days before each occasion. You can set a different time on any gift.')),
      calendarSection(),
      installSection(),
      atlasSection({ beforeImport: () => close() }),
      h('section', { class: 'set' }, h('h3', null, icon('sparkle'), ' Live search (optional)'),
        h('p', { class: 'small' }, h('strong', null, 'Off unless you add a key. It costs money: '), 'each search is charged to your own Anthropic account, usually about 10–30¢. Without a key, Gift Planner is free and never contacts Anthropic.'),
        h('p', { class: 'small muted' }, 'With your own Anthropic API key, “Find gifts” can ask Claude to search the web and bring back real products with prices and links. ',
          'It sends the person’s interests, relationship and budget to Anthropic (not their name or notes).'),
        h('div', { class: 'key-row' }, keyInput, button('Save key', { kind: 'primary', onclick: saveKey }),
          button('Remove', { onclick: () => { setKey(''); keyInput.placeholder = 'sk-ant-…'; drawKeyState(); toast('API key removed'); } })),
        keyState,
        h('p', { class: 'small muted' }, 'Get a key at console.anthropic.com → API keys. It is kept only in this browser and is never included in backups. Anyone using this browser profile could use it, so only save it on your own device.')),
      h('section', { class: 'set' }, h('h3', null, 'Your list'),
        h('p', { class: 'small muted' }, 'Everything is saved in this browser only. Back up now and then, and use the file to move your list to another device.'),
        h('div', { class: 'row-actions' },
          button('Back up (download)', { ico: 'download', onclick: () => { downloadFile(`gift-planner-${todayISO(now())}.json`, store.exportJSON()); toast('Backup downloaded'); } }),
          button('Restore from file', { ico: 'upload', onclick: () => fileInput.click() }), fileInput,
          button('Load sample list', { onclick: async () => {
            if (!store.isEmpty() && !(await confirmDialog('The sample list replaces everything on your list.', { title: 'Replace your list?', ok: 'Replace' }))) return;
            store.loadSample(now()); close(); toast('Sample list loaded'); go('/');
          } }),
          button('Erase everything', { kind: 'ghost danger-text', ico: 'trash', onclick: async () => {
            if (await confirmDialog('Erase every person, occasion and gift from this browser? Download a backup first if you might want them back.', { title: 'Erase everything?', ok: 'Erase' })) {
              store.clear(); close(); toast('List erased'); go('/');
            }
          } }))),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }), button('Done', { kind: 'primary', onclick: () => close() })));
  }, { label: 'Settings', wide: true });
}
