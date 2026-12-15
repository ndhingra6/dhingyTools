// Group Availability: pages and routing.
//   #/            your events
//   #/new         make an event
//   #/edit/<id>   change an event (organiser)
//   #/e/<id>      an event: mark when you're free, see everyone, RSVP
//   #i=<code>     an invite link (link mode): saves the event, then shows it
//   #r=<code>     a friend's reply link (link mode): adds their answer
import {
  validateEvent, slotsPerDay, slotInfo, tally, whoIsFree, bestTimes, rsvpSummary, RSVP, LIMITS, STEPS,
  fmtDate, fmtTime, fmtWhen, addDays, weekday, tzAbbr, localTimeZone, eventIcs, googleCalendarLink,
} from './lib/event.js';
import {
  local, detectBackend, sessionFor, createServerEvent, createLinkEvent, openInvite, peekReply, eventLink, ApiError,
} from './store.js';
import { drawGrid } from './grid.js';
import { CONFIG } from './config.js';

const view = document.getElementById('view');
const dialog = document.getElementById('dialog');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const tzName = (tz) => (tz === 'UTC' ? 'UTC' : tz.split('/').pop().replace(/_/g, ' '));
const listNames = (names) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

const ICONS = {
  share: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
  edit: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  cal: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="16" rx="3"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/></svg>',
  check: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  trash: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
};

// ---------- Small helpers ----------

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

function openDialog(html, bind) {
  dialog.innerHTML = `<form method="dialog" class="dlg">${html}</form>`;
  bind?.(dialog);
  dialog.showModal();
}
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/** A link with Copy and (on phones) Share buttons. */
function linkDialog({ title, lead, link, shareText, after = '' }) {
  openDialog(`
    <h2>${esc(title)}</h2>
    <p class="muted">${lead}</p>
    <label class="field"><span class="field-label">Link</span><input class="input mono" readonly value="${esc(link)}"></label>
    ${link.length > 1800 ? '<p class="note warn">This link is long. Most messaging apps handle it, but if it arrives cut short, send it by email instead.</p>' : ''}
    ${after}
    <div class="dlg-actions">
      ${navigator.share ? '<button type="button" class="btn" data-act="share">Share…</button>' : ''}
      <button type="button" class="btn primary" data-act="copy">${ICONS.share}<span>Copy link</span></button>
      <button class="btn ghost" value="close">Done</button>
    </div>`, (d) => {
    const input = d.querySelector('input');
    input.addEventListener('focus', () => input.select());
    d.querySelector('[data-act="copy"]').addEventListener('click', async () => {
      if (await copy(link)) toast('Link copied'); else { input.focus(); input.select(); toast('Press Ctrl+C (or ⌘C) to copy'); }
    });
    d.querySelector('[data-act="share"]')?.addEventListener('click', () => navigator.share({ title, text: shareText, url: link }).catch(() => {}));
  });
}

function errorText(err) {
  if (err instanceof ApiError) return err.message;
  console.error(err);
  return err?.message || 'Something went wrong.';
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Routing ----------

let stopRefresh = () => {};
let justCreated = null;

async function route() {
  stopRefresh();
  stopRefresh = () => {};
  if (dialog.open) dialog.close();
  const hash = location.hash;
  try {
    if (hash.startsWith('#i=')) {
      const id = await openInvite(hash.slice(3));
      location.replace(`#/e/${id}`);
      return;
    }
    if (hash.startsWith('#r=')) return await showReply(hash.slice(3));
    const m = /^#\/(new|edit|e)(?:\/([A-Za-z0-9_-]+))?/.exec(hash);
    if (m?.[1] === 'new') return await showForm(null);
    if (m?.[1] === 'edit' && m[2]) return await showForm(await sessionFor(m[2]));
    if (m?.[1] === 'e' && m[2]) return await showEvent(m[2]);
    await showHome();
  } catch (err) {
    view.innerHTML = `<div class="wrap"><section class="card empty"><h2>That didn't open</h2><p>${esc(errorText(err))}</p><a class="btn" href="#/">Back to your events</a></section></div>`;
  }
}
window.addEventListener('hashchange', route);

document.getElementById('theme-btn').addEventListener('click', () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  try { localStorage.setItem('group-avail:mode', dark ? 'light' : 'dark'); } catch { /* blocked */ }
  window.gaApplyTheme?.();
});

// ---------- Home ----------

function modeBanner(backend) {
  if (backend.mode === 'server') {
    return `<p class="banner good">${ICONS.check}<span><strong>Live.</strong> Answers save to your server, so everyone sees new ones as they come in.</span></p>`;
  }
  const warn = backend.configured ? `<strong>Couldn't reach the server</strong> at ${esc(CONFIG.SERVER_URL)}, so new events will use links for now. ` : '';
  return `<p class="banner">${ICONS.share}<span>${warn}<strong>Link mode.</strong> There's no server here, so the invite link carries the event and each friend sends you back a reply link. Events are saved in this browser only.</span></p>`;
}

function whenLine(summary) {
  if (!summary) return '';
  if (summary.final) return `<strong>On ${esc(fmtWhen(summary.final))}</strong>`;
  const [a, b] = summary.dates;
  return a === b ? esc(fmtDate(a)) : `${esc(fmtDate(a))} – ${esc(fmtDate(b))}`;
}

async function showHome() {
  document.title = 'Group Availability';
  const backend = await detectBackend();
  const t = today();
  const events = local.all().sort((x, y) => {
    const dx = x.summary?.final?.date || x.summary?.dates?.[0] || '';
    const dy = y.summary?.final?.date || y.summary?.dates?.[0] || '';
    const px = (x.summary?.dates?.[1] || dx) < t;
    const py = (y.summary?.dates?.[1] || dy) < t;
    return px - py || (px ? dy.localeCompare(dx) : dx.localeCompare(dy));
  });

  const rows = events.map((r) => {
    const past = (r.summary?.final?.date || r.summary?.dates?.[1] || '9') < t;
    return `<li class="ev${past ? ' past' : ''}">
      <a class="ev-main" href="#/e/${esc(r.id)}">
        <span class="ev-title">${esc(r.title || 'Untitled event')}</span>
        <span class="ev-when">${whenLine(r.summary)}</span>
      </a>
      <span class="chips">
        <span class="chip">${r.role === 'organiser' ? 'You organised' : 'Invited'}</span>
        <span class="chip">${r.mode === 'server' ? 'Live' : 'Link'}</span>
        ${past ? '<span class="chip">Past</span>' : ''}
      </span>
      <button type="button" class="btn small ghost" data-forget="${esc(r.id)}" title="Remove from this list">Remove</button>
    </li>`;
  }).join('');

  view.innerHTML = `<div class="wrap">
    ${modeBanner(backend)}
    ${events.length ? `<section class="card"><div class="card-head"><h2>Your events</h2></div><ul class="ev-list">${rows}</ul></section>` : `
    <section class="card empty">
      <h2>Find a time that works for everyone</h2>
      <ol class="steps">
        <li><strong>Make an event</strong> and pick the days (and times) that could work.</li>
        <li><strong>Send the link.</strong> Friends drag over the times they're free. No accounts or apps.</li>
        <li><strong>Pick the time</strong> most people can make, then everyone answers Going, Maybe or Can't.</li>
      </ol>
      <a class="btn primary" href="#/new">Make an event</a>
    </section>`}
  </div>`;

  view.querySelectorAll('[data-forget]').forEach((b) => b.addEventListener('click', () => {
    const rec = local.get(b.dataset.forget);
    const warn = rec?.role === 'organiser' && rec.mode === 'link'
      ? 'This event and the answers you collected are saved only in this browser, so removing it deletes them.'
      : rec?.role === 'organiser' ? "The event stays on the server, but this browser forgets it's yours, so you won't be able to change it." : 'You can open it again from the invite link.';
    if (confirm(`Remove “${rec?.title || 'this event'}” from your list? ${warn}`)) { local.forget(b.dataset.forget); showHome(); }
  }));
}

// ---------- New / edit event ----------

function timeOptions(selected, { from = 0, to = 24 * 60, step = 30 } = {}) {
  let out = '';
  for (let m = from; m <= to; m += step) out += `<option value="${m}"${m === selected ? ' selected' : ''}>${fmtTime(m)}</option>`;
  return out;
}

function timeZones(current) {
  let zones = [];
  try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* old browser */ }
  if (!zones.length) zones = ['America/New_York', 'America/Indiana/Indianapolis', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'UTC'];
  if (!zones.includes(current)) zones.unshift(current);
  return zones.map((z) => `<option value="${esc(z)}"${z === current ? ' selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('');
}

async function showForm(session) {
  const backend = await detectBackend();
  const editing = !!session;
  if (editing && !session.admin) throw new ApiError(403, { error: 'Only the organiser can change this event.' });
  const e = editing ? session.event : { title: '', host: local.name, note: '', place: '', kind: 'times', dates: [], start: 18 * 60, end: 22 * 60, step: 30, tz: localTimeZone() };
  const locked = editing && session.people.some((p) => p.avail.length);
  const dates = new Set(e.dates);
  let month = (e.dates[0] || today()).slice(0, 7);
  document.title = `${editing ? 'Edit' : 'New'} event · Group Availability`;

  view.innerHTML = `<div class="wrap narrow">
    ${editing ? '' : modeBanner(backend)}
    <form class="card form" id="ev-form" novalidate>
      <div class="card-head"><h1>${editing ? 'Change the event' : 'New event'}</h1></div>
      <label class="field"><span class="field-label">What's the plan?</span>
        <input class="input" name="title" maxlength="${LIMITS.title}" required placeholder="Game night, Friendsgiving, ski trip…" value="${esc(e.title)}"></label>
      <div class="row2">
        <label class="field"><span class="field-label">Your name</span>
          <input class="input" name="host" maxlength="${LIMITS.host}" placeholder="So friends know who's asking" value="${esc(e.host)}"></label>
        <label class="field"><span class="field-label">Where <small>(optional)</small></span>
          <input class="input" name="place" maxlength="${LIMITS.place}" placeholder="My place, a restaurant, TBD" value="${esc(e.place)}"></label>
      </div>
      <label class="field"><span class="field-label">Note <small>(optional)</small></span>
        <textarea class="input" name="note" rows="2" maxlength="${LIMITS.note}" placeholder="Bring a game, potluck, dress warm…">${esc(e.note)}</textarea></label>

      <fieldset class="field" ${locked ? 'disabled' : ''}>
        <legend class="field-label">What are you finding?</legend>
        <div class="seg">
          <label><input type="radio" name="kind" value="times"${e.kind === 'times' ? ' checked' : ''}><span>A time on certain days</span></label>
          <label><input type="radio" name="kind" value="days"${e.kind === 'days' ? ' checked' : ''}><span>Which days work</span></label>
        </div>
        ${locked ? '<p class="field-hint">People have already marked when they\'re free, so the days and times are fixed. Make a new event to offer different ones.</p>' : ''}
      </fieldset>

      <fieldset class="field" ${locked ? 'disabled' : ''}>
        <legend class="field-label">Days to offer <span id="day-count"></span></legend>
        <div class="quick">
          <button type="button" class="btn small soft" data-quick="week">Next 7 days</button>
          <button type="button" class="btn small soft" data-quick="weekend">Next weekend</button>
          <button type="button" class="btn small soft" data-quick="weekends">Next 4 weekends</button>
          <button type="button" class="btn small ghost" data-quick="clear">Clear</button>
        </div>
        <div class="cal" id="cal"></div>
        <p class="field-error" data-err="dates"></p>
      </fieldset>

      <fieldset class="field times" ${locked ? 'disabled' : ''}>
        <legend class="field-label">Between</legend>
        <div class="row3">
          <select class="input" name="start" aria-label="From">${timeOptions(e.start ?? 18 * 60, { to: 23 * 60 + 30 })}</select>
          <select class="input" name="end" aria-label="Until">${timeOptions(e.end ?? 22 * 60, { from: 30 })}</select>
          <select class="input" name="step" aria-label="Slot length">${STEPS.map((s) => `<option value="${s}"${s === (e.step ?? 30) ? ' selected' : ''}>${s === 60 ? 'Hourly' : `Every ${s} min`}</option>`).join('')}</select>
        </div>
        <p class="field-error" data-err="time"></p>
      </fieldset>

      <label class="field"><span class="field-label">Time zone</span>
        <select class="input" name="tz" ${locked ? 'disabled' : ''}>${timeZones(e.tz)}</select>
        <span class="field-hint">Everyone sees times in this zone, so 7 PM means 7 PM there.</span></label>

      <p class="field-error" data-err="title"></p>
      <div class="form-actions">
        <a class="btn ghost" href="${editing ? `#/e/${esc(session.id)}` : '#/'}">Cancel</a>
        <button class="btn primary" type="submit">${editing ? 'Save changes' : 'Make the event'}</button>
      </div>
    </form>
  </div>`;

  const form = view.querySelector('#ev-form');
  const cal = view.querySelector('#cal');

  function drawCal() {
    const [y, m] = month.split('-').map(Number);
    const first = `${month}-01`;
    const startPad = weekday(first);
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const t = today();
    let cells = '';
    for (let i = 0; i < startPad; i++) cells += '<span></span>';
    for (let d = 1; d <= daysIn; d++) {
      const date = `${month}-${String(d).padStart(2, '0')}`;
      const past = date < t;
      cells += `<button type="button" class="cal-day${dates.has(date) ? ' on' : ''}${date === t ? ' today' : ''}" data-date="${date}" aria-pressed="${dates.has(date)}"${past && !dates.has(date) ? ' disabled' : ''}>${d}</button>`;
    }
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
    cal.innerHTML = `<div class="cal-head"><button type="button" class="icon-btn" data-mon="-1" aria-label="Previous month">‹</button><strong>${label}</strong><button type="button" class="icon-btn" data-mon="1" aria-label="Next month">›</button></div>
      <div class="cal-grid">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span class="cal-dow">${d}</span>`).join('')}${cells}</div>`;
    view.querySelector('#day-count').textContent = dates.size ? `· ${plural(dates.size, 'day')} picked` : '';
  }
  drawCal();

  cal.addEventListener('click', (ev) => {
    const mon = ev.target.closest('[data-mon]');
    if (mon) {
      const [y, m] = month.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + Number(mon.dataset.mon), 1));
      month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      return drawCal();
    }
    const day = ev.target.closest('[data-date]');
    if (!day) return;
    if (dates.has(day.dataset.date)) dates.delete(day.dataset.date);
    else if (dates.size < LIMITS.maxDays) dates.add(day.dataset.date);
    else toast(`You can offer up to ${LIMITS.maxDays} days`);
    drawCal();
  });

  view.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const t = today();
    const q = b.dataset.quick;
    if (q === 'clear') dates.clear();
    if (q === 'week') for (let i = 0; i < 7; i++) dates.add(addDays(t, i));
    if (q === 'weekend' || q === 'weekends') {
      let d = t;
      while (weekday(d) !== 6) d = addDays(d, 1);
      for (let w = 0; w < (q === 'weekend' ? 1 : 4); w++) {
        const sat = addDays(d, w * 7);
        if (weekday(t) === 0 && w === 0 && q === 'weekend') dates.add(t);
        dates.add(sat);
        dates.add(addDays(sat, 1));
      }
    }
    while (dates.size > LIMITS.maxDays) dates.delete([...dates].sort().pop());
    if (dates.size) month = [...dates].sort()[0].slice(0, 7);
    drawCal();
  }));

  const syncKind = () => form.querySelector('.times').hidden = form.kind.value === 'days';
  form.querySelectorAll('[name="kind"]').forEach((r) => r.addEventListener('change', syncKind));
  syncKind();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const step = Number(form.step.value);
    const raw = {
      title: form.title.value, host: form.host.value, place: form.place.value, note: form.note.value,
      kind: form.kind.value, dates: [...dates], tz: form.tz.value,
      start: Number(form.start.value), end: Number(form.end.value), step,
    };
    // Snap to the slot length so "every hour" from 6:30 still works.
    raw.start -= raw.start % step;
    raw.end += (step - (raw.end % step)) % step;
    if (raw.end > 24 * 60) raw.end = 24 * 60;
    const { value, errors } = validateEvent(raw);
    form.querySelectorAll('[data-err]').forEach((el) => { el.textContent = errors[el.dataset.err] || ''; });
    if (Object.keys(errors).length) return;
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      if (value.host) local.name = local.name || value.host;
      if (editing) {
        const changes = { ...value };
        delete changes.final;
        delete changes.closed;
        await session.updateEvent(changes);
        toast('Saved');
        location.hash = `#/e/${session.id}`;
      } else {
        const id = backend.mode === 'server' ? await createServerEvent(value) : createLinkEvent(value);
        justCreated = id;
        location.hash = `#/e/${id}`;
      }
    } catch (err) {
      toast(errorText(err));
      btn.disabled = false;
    }
  });
}

// ---------- An event ----------

async function showEvent(id) {
  const session = await sessionFor(id);
  let mine = new Set(session.me?.avail || []);
  let dirty = false;
  let focusSlot = null;
  let highlight = new Set();

  function render() {
    const { event, people, admin } = session;
    const me = session.me;
    document.title = `${event.title} · Group Availability`;
    const counts = tally(event, people);
    const answered = people.filter((p) => p.avail.length);
    const best = bestTimes(event, people, 5);
    const sum = rsvpSummary(people);
    const viewerTz = localTimeZone();
    const tzNote = event.kind === 'days' ? '' : `Times are ${esc(tzName(event.tz))} time (${esc(tzAbbr(event.tz, event.dates[0]))})${viewerTz !== event.tz && tzAbbr(viewerTz, event.dates[0]) !== tzAbbr(event.tz, event.dates[0]) ? `. You're in ${esc(tzName(viewerTz))} time.` : '.'}`;
    const hostLine = [event.host ? `Planned by ${esc(event.host)}` : '', event.place ? esc(event.place) : ''].filter(Boolean).join(' · ');
    const isLink = session.mode === 'link';
    const name = me?.name || local.name;

    view.innerHTML = `<div class="wrap">
      <section class="card ev-hero">
        <div class="hero-text">
          <h1>${esc(event.title)}</h1>
          ${hostLine ? `<p class="muted">${hostLine}</p>` : ''}
          ${event.note ? `<p class="ev-note">${esc(event.note)}</p>` : ''}
          <p class="chips">
            <span class="chip">${isLink ? 'Link mode' : 'Live'}</span>
            ${admin ? '<span class="chip accent">You organised this</span>' : ''}
            ${event.closed ? '<span class="chip warn">Not taking new times</span>' : ''}
            <span class="chip">${plural(answered.length, 'person', 'people')} answered</span>
          </p>
        </div>
        <div class="hero-actions">
          ${admin || !isLink ? `<button type="button" class="btn primary" data-act="share">${ICONS.share}<span>${isLink ? 'Invite link' : 'Share link'}</span></button>` : ''}
          ${admin ? `<a class="btn" href="#/edit/${esc(session.id)}">${ICONS.edit}<span>Edit</span></a>` : ''}
        </div>
      </section>

      ${event.final ? finalCard(event, sum, me, name, isLink, admin) : ''}

      <div class="cols">
        <section class="card" id="mine-card">
          <div class="card-head"><h2>${me ? 'Your times' : "When are you free?"}</h2>
            ${event.closed && !admin ? '' : `<span class="muted small">${event.kind === 'days' ? 'Tap the days you can do.' : 'Drag over the times you can do.'}</span>`}</div>
          ${event.closed && !admin ? `<p class="note">The organiser has stopped taking new times${event.final ? '' : ' while they pick one'}.</p>` : `
          <label class="field"><span class="field-label">Your name</span>
            <input class="input" id="my-name" maxlength="${LIMITS.name}" autocomplete="given-name" placeholder="First name and last initial" value="${esc(name)}"></label>`}
          ${tzNote ? `<p class="muted small">${tzNote}</p>` : ''}
          <div id="mine-grid" class="grid-host"></div>
          ${event.closed && !admin ? '' : `
          <label class="field"><span class="field-label">Note <small>(optional)</small></span>
            <input class="input" id="my-note" maxlength="${LIMITS.personNote}" placeholder="“Can only stay till 9”" value="${esc(me?.note || '')}"></label>
          <div class="save-row">
            <span class="muted small" id="save-state">${me ? `Saved${isLink && !admin ? ' in this browser' : ''}.` : ''}</span>
            <button type="button" class="btn small ghost" data-act="none">I'm not free at any of these</button>
            <button type="button" class="btn primary" data-act="save">${me ? 'Save changes' : 'Save my times'}</button>
          </div>`}
        </section>

        <section class="card" id="all-card">
          <div class="card-head"><h2>Everyone</h2>
            ${answered.length ? `<span class="legend" aria-hidden="true"><span class="sw s0"></span>0<span class="sw s1"></span><span class="sw s2"></span><span class="sw s3"></span>${answered.length} free</span>` : ''}</div>
          ${answered.length ? '' : `<p class="muted">Nobody has marked their times yet.${admin ? ' Send the link to get started.' : ''}</p>`}
          <div id="all-grid" class="grid-host"></div>
          <p class="slot-info" id="slot-info" aria-live="polite">${answered.length ? (event.kind === 'days' ? 'Tap a day to see who is free.' : 'Hover or tap a time to see who is free.') : ''}</p>
          ${best.length ? `<h3 class="sub">Best ${event.kind === 'days' ? 'days' : 'times'}</h3><ol class="best">${best.map((b, n) => `
            <li class="${b.count === b.total ? 'all' : ''}">
              <button type="button" class="best-main" data-best="${n}">
                <span class="best-when">${esc(fmtWhen(b))}</span>
                <span class="best-count">${b.count === b.total ? 'Everyone free' : `${b.count} of ${b.total} free`}</span>
                ${b.missing.length ? `<span class="muted small">Not free: ${esc(listNames(b.missing))}</span>` : ''}
              </button>
              ${admin ? `<button type="button" class="btn small soft" data-pick="${n}">${event.final && sameWhen(event.final, b) ? 'Chosen' : 'Pick'}</button>` : ''}
            </li>`).join('')}</ol>` : ''}
        </section>
      </div>

      <section class="card">
        <div class="card-head"><h2>Who answered</h2></div>
        ${people.length ? `<ul class="people">${people.map((p) => `
          <li>
            <span class="p-name">${esc(p.name)}${me && p.id === me.id ? ' <span class="chip">You</span>' : ''}</span>
            <span class="muted small">${p.avail.length ? plural(p.avail.length, event.kind === 'days' ? 'day' : 'slot') : 'Not free at any of these'}${p.rsvp ? ` · ${RSVP[p.rsvp.status].label}${p.rsvp.guests ? ` +${p.rsvp.guests}` : ''}` : ''}</span>
            ${p.note ? `<span class="p-note">“${esc(p.note)}”</span>` : ''}
            ${admin && !(me && p.id === me.id) ? `<button type="button" class="btn small ghost danger-text" data-remove="${esc(p.id)}" title="Remove ${esc(p.name)}'s answer">${ICONS.trash}</button>` : ''}
          </li>`).join('')}</ul>` : '<p class="muted">No answers yet.</p>'}
        ${admin && isLink ? `
          <form class="reply-box" id="reply-form">
            <label class="field"><span class="field-label">Add a friend's reply link</span>
              <input class="input mono" name="reply" placeholder="Paste the link they sent you" autocomplete="off"></label>
            <button class="btn" type="submit">Add answer</button>
          </form>
          <p class="muted small">Friends send you a reply link after they mark their times. Opening the link in this browser adds it too.</p>` : ''}
      </section>

      ${admin ? organiserCard(event) : ''}
    </div>`;

    // My grid
    if (!(event.closed && !admin)) {
      drawGrid(view.querySelector('#mine-grid'), event, {
        mode: 'edit', selected: mine, label: 'Your free times',
        onChange: (sel) => {
          mine = sel;
          dirty = true;
          const st = view.querySelector('#save-state');
          if (st) st.textContent = 'Not saved yet';
        },
      });
    } else {
      view.querySelector('#mine-grid').innerHTML = '';
    }

    // Everyone's grid
    if (answered.length) {
      drawGrid(view.querySelector('#all-grid'), event, {
        mode: 'view', counts, total: answered.length, highlight, label: 'How many people are free',
        onSlot: (i) => { focusSlot = i; showSlot(); },
      });
    }

    bind(best);
  }

  function showSlot() {
    const el = view.querySelector('#slot-info');
    if (!el || focusSlot == null) return;
    const { event, people } = session;
    const info = slotInfo(event, focusSlot);
    const answered = people.filter((p) => p.avail.length);
    const free = whoIsFree(answered, focusSlot);
    const notFree = answered.map((p) => p.name).filter((n) => !free.includes(n));
    const when = event.kind === 'days' ? fmtDate(info.date) : `${fmtDate(info.date)}, ${fmtTime(info.start)}`;
    el.innerHTML = `<strong>${esc(when)}:</strong> ${free.length} of ${answered.length} free.${free.length ? ` <span class="good-text">${esc(listNames(free))}</span>.` : ''}${notFree.length ? ` <span class="muted">Not free: ${esc(listNames(notFree))}.</span>` : ''}`;
  }

  function bind(best) {
    const { event } = session;
    view.querySelector('[data-act="share"]')?.addEventListener('click', share);

    view.querySelector('[data-act="save"]')?.addEventListener('click', () => saveMine({ avail: [...mine] }));
    view.querySelector('[data-act="none"]')?.addEventListener('click', () => {
      mine = new Set();
      saveMine({ avail: [] });
    });

    view.querySelectorAll('[data-best]').forEach((b) => b.addEventListener('click', () => {
      const pick = best[Number(b.dataset.best)];
      highlight = slotsOf(event, pick);
      render();
      view.querySelector('#all-grid')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }));

    view.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const pick = best[Number(b.dataset.pick)];
      setFinal({ date: pick.date, start: pick.start, end: pick.end });
    }));

    view.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
      const p = session.people.find((x) => x.id === b.dataset.remove);
      if (!p || !confirm(`Remove ${p.name}'s answer?`)) return;
      try { await session.removePerson(p.id); toast(`Removed ${p.name}'s answer`); render(); } catch (err) { toast(errorText(err)); }
    }));

    view.querySelectorAll('[data-rsvp]').forEach((b) => b.addEventListener('click', () => {
      const guests = Number(view.querySelector('#rsvp-guests')?.value || 0);
      const status = b.dataset.rsvp;
      saveMine({ rsvp: { status, guests: status === 'no' ? 0 : guests } }, { rsvp: true });
    }));
    view.querySelector('#rsvp-guests')?.addEventListener('change', () => {
      const me = session.me;
      if (me?.rsvp && me.rsvp.status !== 'no') saveMine({ rsvp: { status: me.rsvp.status, guests: Number(view.querySelector('#rsvp-guests').value) } }, { rsvp: true });
    });

    view.querySelector('[data-act="ics"]')?.addEventListener('click', () => {
      const link = session.mode === 'server' ? eventLink(session.id) : '';
      download(`${event.title.replace(/[^\w -]+/g, '').trim() || 'event'}.ics`, eventIcs(event, { url: link }), 'text/calendar');
    });

    view.querySelector('#reply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = e.target.reply.value.trim();
      if (!text) return;
      try {
        const { person, replaced } = await session.addReply(text);
        toast(`${replaced ? 'Updated' : 'Added'} ${person.name}'s answer`);
        render();
      } catch (err) { toast(errorText(err)); }
    });

    // Organiser tools
    const pickForm = view.querySelector('#pick-form');
    pickForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = pickForm;
      if (event.kind === 'days') return setFinal({ date: f.date.value, start: null, end: null });
      const start = Number(f.start.value);
      const end = Number(f.end.value);
      if (end <= start) return toast('The end time must be after the start time');
      setFinal({ date: f.date.value, start, end });
    });
    view.querySelector('[data-act="unpick"]')?.addEventListener('click', () => {
      if (confirm('Clear the chosen time? RSVPs stay saved but are hidden until you pick a time again.')) setFinal(null);
    });
    view.querySelector('[data-act="close"]')?.addEventListener('click', async () => {
      try { await session.updateEvent({ closed: !event.closed }); render(); toast(event.closed ? 'Taking times again' : 'No longer taking new times'); } catch (err) { toast(errorText(err)); }
    });
    view.querySelector('[data-act="delete"]')?.addEventListener('click', async () => {
      if (!confirm(`Delete “${event.title}” and everyone's answers? This can't be undone.`)) return;
      try { await session.deleteEvent(); toast('Event deleted'); location.hash = '#/'; } catch (err) { toast(errorText(err)); }
    });
  }

  async function saveMine(changes, { rsvp = false } = {}) {
    const nameInput = [view.querySelector('#rsvp-name'), view.querySelector('#my-name')].find((el) => el && el.value.trim()) || view.querySelector('#my-name') || view.querySelector('#rsvp-name');
    const name = (nameInput?.value || session.me?.name || local.name).trim();
    if (!name) {
      toast('Add your name first');
      nameInput?.focus();
      return;
    }
    const me = session.me;
    const person = {
      name,
      note: view.querySelector('#my-note')?.value ?? me?.note ?? '',
      avail: me?.avail || [],
      rsvp: me?.rsvp || null,
      ...changes,
    };
    if (rsvp && !me) person.avail = [...mine];
    try {
      const { reply } = await session.saveMine(person);
      dirty = false;
      mine = new Set(session.me?.avail || []);
      render();
      if (reply) {
        const host = session.event.host || 'the organiser';
        linkDialog({
          title: `Send your answer to ${host}`,
          lead: `There's no server for this event, so your answer travels as a link. Send it to ${esc(host)} (text, email, any chat) and they'll open it to add you. If you change your answer, send the new link.`,
          link: reply,
          shareText: `My answer for ${session.event.title}`,
        });
      } else {
        toast(rsvp ? `Saved: ${RSVP[person.rsvp.status].label}` : 'Saved');
      }
    } catch (err) {
      toast(errorText(err));
      if (err?.body?.field === 'name') nameInput?.focus();
    }
  }

  async function setFinal(final) {
    try {
      await session.updateEvent({ final });
      highlight = new Set();
      render();
      toast(final ? `Picked ${fmtWhen(final)}` : 'Cleared the chosen time');
      if (final) {
        view.querySelector('#final-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        if (session.mode === 'link') setTimeout(share, 400);
      }
    } catch (err) { toast(errorText(err)); }
  }

  async function share() {
    const link = await session.shareLink();
    const { event } = session;
    if (session.mode === 'server') {
      linkDialog({
        title: 'Share this event',
        lead: event.final
          ? `Send this to everyone. They'll see it's on ${esc(fmtWhen(event.final))} and can answer Going, Maybe or Can't.`
          : "Send this to everyone. They open it, add their name and drag over the times they're free. Answers show up here as they come in.",
        link,
        shareText: event.final ? `${event.title}: ${fmtWhen(event.final)}. Can you come?` : `When are you free for ${event.title}?`,
      });
    } else {
      linkDialog({
        title: event.final ? 'Send the invite' : 'Send the invite link',
        lead: `This link holds the event${session.people.length ? " and everyone's answers so far" : ''}, so there's no server involved. Friends open it, mark ${event.final ? 'Going, Maybe or Can\'t' : "when they're free"}, and send you back a reply link to open here.`,
        link,
        shareText: event.final ? `${event.title}: ${fmtWhen(event.final)}. Can you come?` : `When are you free for ${event.title}?`,
        after: '<p class="note">After you add answers or pick a time, copy a fresh link so friends see the latest.</p>',
      });
    }
  }

  render();
  if (justCreated === id) {
    justCreated = null;
    share();
  }

  // Server mode: check for new answers while the page is open.
  if (session.mode === 'server') {
    const timer = setInterval(async () => {
      if (document.hidden || dialog.open || dirty) return;
      const active = document.activeElement;
      if (active && view.contains(active) && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
      try {
        const before = JSON.stringify([session.event, session.people]);
        await session.load();
        if (JSON.stringify([session.event, session.people]) !== before) {
          mine = new Set(session.me?.avail || []);
          render();
          showSlot();
        }
      } catch { /* try again next time */ }
    }, Math.max(5, CONFIG.REFRESH_SECONDS) * 1000);
    stopRefresh = () => clearInterval(timer);
  }
}

function sameWhen(a, b) {
  return a.date === b.date && a.start === b.start && a.end === b.end;
}

function slotsOf(event, w) {
  const per = slotsPerDay(event);
  const day = event.dates.indexOf(w.date);
  const out = new Set();
  if (day < 0) return out;
  if (event.kind === 'days') return new Set([day]);
  for (let k = 0; k < per; k++) {
    const s = event.start + k * event.step;
    if (s >= w.start && s < w.end) out.add(day * per + k);
  }
  return out;
}

function finalCard(event, sum, me, name, isLink, admin) {
  const gcal = googleCalendarLink(event, isLink ? '' : eventLink(event.id));
  const mine = me?.rsvp;
  const names = (list) => list.map((p) => `${esc(p.name)}${p.rsvp.guests ? ` <span class="muted">+${p.rsvp.guests}</span>` : ''}`).join(', ');
  return `<section class="card final" id="final-card">
    <div class="final-head">
      <div>
        <p class="eyebrow">It's on</p>
        <h2 class="final-when">${esc(fmtWhen(event.final, { long: true }))}</h2>
        ${event.final.start != null ? `<p class="muted small">${esc(tzName(event.tz))} time (${esc(tzAbbr(event.tz, event.final.date))})${event.place ? ` · ${esc(event.place)}` : ''}</p>` : event.place ? `<p class="muted small">${esc(event.place)}</p>` : ''}
      </div>
      <div class="final-cal">
        <button type="button" class="btn small" data-act="ics">${ICONS.cal}<span>Add to calendar</span></button>
        <a class="btn small ghost" href="${esc(gcal)}" target="_blank" rel="noopener noreferrer">Google Calendar</a>
      </div>
    </div>
    <div class="rsvp">
      <p class="rsvp-q">${mine ? `You said <strong>${esc(RSVP[mine.status].label)}</strong>${mine.guests ? ` with ${plural(mine.guests, 'guest')}` : ''}. Change it any time:` : `Can you make it${name ? `, ${esc(name)}` : ''}?`}</p>
      ${!me && !name ? `<label class="field compact"><span class="field-label">Your name</span><input class="input" id="rsvp-name" maxlength="${LIMITS.name}" placeholder="First name and last initial"></label>` : ''}
      <div class="rsvp-btns">
        ${Object.entries(RSVP).map(([k, v]) => `<button type="button" class="btn rsvp-${k}${mine?.status === k ? ' on' : ''}" data-rsvp="${k}" aria-pressed="${mine?.status === k}">${v.label}</button>`).join('')}
        <label class="guests">Bringing <select class="input" id="rsvp-guests">${Array.from({ length: 11 }, (_, n) => `<option value="${n}"${(mine?.guests || 0) === n ? ' selected' : ''}>${n === 0 ? 'nobody' : `+${n}`}</option>`).join('')}</select></label>
      </div>
    </div>
    <div class="headcount">
      <div class="hc"><span class="hc-n">${sum.headcount}</span><span class="hc-l">coming${sum.yes.length && sum.headcount !== sum.yes.length ? ` (${plural(sum.yes.length, 'answer')} + guests)` : ''}</span></div>
      <div class="hc"><span class="hc-n">${sum.maybe.length}</span><span class="hc-l">maybe</span></div>
      <div class="hc"><span class="hc-n">${sum.no.length}</span><span class="hc-l">can't</span></div>
    </div>
    ${sum.yes.length ? `<p class="small"><strong>Going:</strong> ${names(sum.yes)}</p>` : ''}
    ${sum.maybe.length ? `<p class="small"><strong>Maybe:</strong> ${names(sum.maybe)}</p>` : ''}
    ${sum.no.length ? `<p class="small"><strong>Can't:</strong> ${names(sum.no)}</p>` : ''}
    ${admin && isLink ? '<p class="note">Friends RSVP from the invite link and send you a reply link, the same way as their times. Send the invite again now that the time is picked.</p>' : ''}
  </section>`;
}

function organiserCard(event) {
  const isDays = event.kind === 'days';
  const f = event.final;
  return `<section class="card">
    <div class="card-head"><h2>Organiser</h2><span class="muted small">Only you see this.</span></div>
    <form class="pick" id="pick-form">
      <span class="field-label">${f ? 'Change the time' : 'Pick the time'}</span>
      <div class="pick-row">
        <select class="input" name="date" aria-label="Day">${event.dates.map((d) => `<option value="${d}"${f?.date === d ? ' selected' : ''}>${esc(fmtDate(d))}</option>`).join('')}</select>
        ${isDays ? '' : `
        <select class="input" name="start" aria-label="From">${timeOptions(f?.start ?? event.start, { from: event.start, to: event.end - event.step, step: Math.min(event.step, 30) })}</select>
        <select class="input" name="end" aria-label="Until">${timeOptions(f?.end ?? Math.min(event.start + 120, event.end), { from: event.start + Math.min(event.step, 30), to: event.end, step: Math.min(event.step, 30) })}</select>`}
        <button class="btn primary" type="submit">${f ? 'Change' : 'Pick'}</button>
      </div>
      <p class="muted small">Or press Pick next to one of the best ${isDays ? 'days' : 'times'}. Picking a time asks everyone to RSVP.</p>
    </form>
    <div class="org-actions">
      ${f ? '<button type="button" class="btn small" data-act="unpick">Clear the chosen time</button>' : ''}
      <button type="button" class="btn small" data-act="close">${event.closed ? 'Take times again' : 'Stop taking times'}</button>
      <button type="button" class="btn small ghost danger-text" data-act="delete">${ICONS.trash}<span>Delete event</span></button>
    </div>
  </section>`;
}

// ---------- A friend's reply link (link mode) ----------

async function showReply(code) {
  const { id } = await peekReply(code);
  const rec = local.get(id);
  if (rec?.role === 'organiser' && rec.mode === 'link') {
    const session = await sessionFor(id);
    const { person, replaced } = await session.addReply(code);
    toast(`${replaced ? 'Updated' : 'Added'} ${person.name}'s answer`);
    location.replace(`#/e/${id}`);
    return;
  }
  view.innerHTML = `<div class="wrap narrow"><section class="card empty">
    <h2>This is a friend's answer</h2>
    <p>It's for an event that isn't saved in this browser. Open this link on the phone or computer you made the event on, or paste it into the event's “Add a friend's reply link” box.</p>
    <div class="dlg-actions"><button type="button" class="btn primary" id="copy-reply">${ICONS.share}<span>Copy this link</span></button><a class="btn" href="#/">Your events</a></div>
  </section></div>`;
  const href = location.href;
  view.querySelector('#copy-reply').addEventListener('click', async () => toast((await copy(href)) ? 'Link copied' : 'Copy the address from the address bar'));
}

route();
