// The home page's "One calendar for everything" dialog. The logic is in
// calendar.js (the combined file) and calendar-link.js (the link that updates
// itself); keeping the link current from every page is calendar-auto.js.
import { calendarSources, combinedICS } from './calendar.js';
import { TOKEN_URL, loadLink, saveLink, existingToken, subscribeUrl, webcalUrl, googleUrl, unpublish } from './calendar-link.js';
import { todayISO } from './upnext.js';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const auto = () => import('./calendar-auto.js');

const dlg = $('caldlg');
let sources = [];

function chosen() { return [...$('cal-list').querySelectorAll('input:checked')].map(b => b.value); }
// Tools with dates that were unticked (a tool with no dates yet stays in the link, so it joins once it has some).
function unticked() { return [...$('cal-list').querySelectorAll('input:not(:checked):not(:disabled)')].map(b => b.value); }
function sync() {
  const ids = new Set(chosen());
  const n = sources.filter(s => ids.has(s.source.id)).reduce((a, s) => a + s.events.length, 0);
  $('cal-download').disabled = n === 0;
  $('cal-download').textContent = n ? `Download calendar file (${plural(n, 'event')})` : 'Download calendar file';
}

// A tool left out of the list is left out of the link too.
function choose(box) {
  sync();
  const link = loadLink();
  if (!link) return;
  const skip = new Set(link.skip);
  if (box.checked) skip.delete(box.value); else skip.add(box.value);
  saveLink({ ...link, skip: [...skip] });
  updateNow(false);
}

function render() {
  sources = calendarSources(localStorage);
  const link = loadLink();
  const list = $('cal-list');
  list.replaceChildren(...sources.map(({ source, events }) => {
    const li = el('li', { class: 'bk-row' });
    const label = el('label', { class: 'bk-name' });
    const box = el('input', { type: 'checkbox', value: source.id });
    box.checked = events.length > 0 && !(link?.skip || []).includes(source.id);
    box.disabled = events.length === 0;
    box.onchange = () => choose(box);
    label.append(box, el('strong', {}, source.name));
    li.append(label, el('span', { class: 'bk-sum' }, source.what), el('span', { class: 'bk-size' }, plural(events.length, 'event')));
    return li;
  }));
  $('cal-empty').hidden = sources.length > 0;
  $('cal-status').textContent = '';
  sync();
  renderLink();
}

// --- The link that updates itself --------------------------------------------
const say = text => { $('cl-status').textContent = text; };
const WAITING = 'Sync between devices needs to finish first (see Backup), so the link isn’t updated yet.';
const when = iso => {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

$('cl-token-link').href = TOKEN_URL;

function renderLink() {
  const link = loadLink();
  const url = subscribeUrl(link);
  $('cl-off').hidden = !!link;
  $('cl-on-panel').hidden = !link;
  $('cl-reuse').hidden = !existingToken();
  if (!link) return;
  $('cl-url').value = url || 'Making the link…';
  for (const id of ['cl-copy', 'cl-apple', 'cl-google']) $(id).hidden = !url;
  if (url) { $('cl-apple').href = webcalUrl(url); $('cl-google').href = googleUrl(url); }
  const parts = [`The link is on${link.login ? ` with GitHub account ${link.login}` : ''}.`];
  if (link.lastSync) parts.push(`Last written ${when(link.lastSync)}.`);
  $('cl-state').textContent = parts.join(' ');
  if (link.error) say(link.error);
}

async function updateNow(force) {
  say('Updating the calendar link…');
  try {
    const r = await (await auto()).run({ force });
    say(r.action === 'same' ? 'The link already has your newest dates.'
      : r.action === 'updated' ? 'The link has your newest dates.'
      : r.action === 'waiting' ? WAITING
      : r.message || '');
  } catch (e) { say(e.message); }
  renderLink();
}

$('cl-reuse').onclick = () => { $('cl-token').value = existingToken(); $('cl-token').focus(); };

$('cl-on').onclick = async () => {
  const token = $('cl-token').value.trim();
  if (!token) { say('Paste a GitHub token first.'); $('cl-token').focus(); return; }
  saveLink({ token, gistId: '', login: '', skip: unticked(), fp: '', lastSync: '', error: '' });
  $('cl-token').value = '';
  $('cl-on').disabled = true;
  renderLink();
  say('Making the link…');
  try {
    const m = await auto();
    const r = await m.run({ force: true });
    m.start();
    say(r.action === 'waiting' ? `${WAITING} The link is made as soon as it can.` : 'Your link is ready. Add it to your calendar app below.');
  } catch (e) {
    saveLink(null);
    say(e.message);
  } finally {
    $('cl-on').disabled = false;
  }
  renderLink();
};

$('cl-now').onclick = () => updateNow(true);

$('cl-copy').onclick = async () => {
  const url = $('cl-url').value;
  try { await navigator.clipboard.writeText(url); say('Link copied.'); }
  catch { $('cl-url').select(); say('Select the link and copy it.'); }
};

$('cl-off-btn').onclick = async () => {
  const link = loadLink();
  if (!link) return;
  if (!confirm('Turn off the calendar link? It stops working in every calendar app that subscribed to it, on every device.')) return;
  say('Turning off…');
  try {
    await unpublish(link);
    saveLink(null);
    say('The link is off. You can remove the dhingyTools calendar from your calendar app.');
  } catch (e) { say(e.message); }
  renderLink();
};

document.addEventListener('dt-cal-link', () => { if (dlg.open) renderLink(); });

// --- The dialog --------------------------------------------------------------
$('cal-btn').onclick = () => { say(''); render(); dlg.showModal(); };
$('cal-close').onclick = $('cal-done').onclick = () => dlg.close();
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
$('cal-download').onclick = () => {
  const blob = new Blob([combinedICS(sources, chosen())], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: `dhingytools-calendar-${todayISO()}.ics` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  $('cal-status').textContent = 'Calendar file downloaded. Open it, or import it as shown below.';
};
