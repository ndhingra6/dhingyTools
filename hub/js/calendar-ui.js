// The home page's "One calendar for everything" dialog. The logic is in calendar.js.
import { calendarSources, combinedICS } from './calendar.js';
import { todayISO } from './upnext.js';

const $ = id => document.getElementById(id);
const el = (tag, attrs = {}, text) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const dlg = $('caldlg');
let sources = [];

function chosen() { return [...$('cal-list').querySelectorAll('input:checked')].map(b => b.value); }
function sync() {
  const ids = new Set(chosen());
  const n = sources.filter(s => ids.has(s.source.id)).reduce((a, s) => a + s.events.length, 0);
  $('cal-download').disabled = n === 0;
  $('cal-download').textContent = n ? `Download calendar file (${plural(n, 'event')})` : 'Download calendar file';
}

function render() {
  sources = calendarSources(localStorage);
  const list = $('cal-list');
  list.replaceChildren(...sources.map(({ source, events }) => {
    const li = el('li', { class: 'bk-row' });
    const label = el('label', { class: 'bk-name' });
    const box = el('input', { type: 'checkbox', value: source.id });
    box.checked = events.length > 0;
    box.disabled = events.length === 0;
    box.onchange = sync;
    label.append(box, el('strong', {}, source.name));
    li.append(label, el('span', { class: 'bk-sum' }, source.what), el('span', { class: 'bk-size' }, plural(events.length, 'event')));
    return li;
  }));
  $('cal-empty').hidden = sources.length > 0;
  $('cal-status').textContent = '';
  sync();
}

$('cal-btn').onclick = () => { render(); dlg.showModal(); };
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
