// Getting Gift Planner out of the browser tab: calendar reminders (.ics),
// installing it on a phone or computer, and importing people from Friend
// Atlas.
import { h, icon, button, openDialog, dialogHead, toast, avatar, downloadFile, plural } from './ui.js';
import { store, now } from './ctx.js';
import { buildICS, calendarEvents } from './calendar.js';
import { readAtlas, matchAtlas, friendFor, formatAddress, shortPlace } from './atlas.js';
import { todayISO } from './dates.js';

// ---------- Calendar ----------

/** Downloads the .ics file. */
export function downloadCalendar() {
  const events = calendarEvents(store.state, now());
  if (!events.length) { toast('Nothing to add yet. Add occasions, birthdays or gift ideas first.'); return; }
  downloadFile(`gift-planner-${todayISO(now())}.ics`, buildICS(store.state, now()), 'text/calendar');
  toast(`Calendar file downloaded: ${plural(events.length, 'event')}`);
}

/** Settings section: the button plus how to add the file to each calendar. */
export function calendarSection() {
  const events = calendarEvents(store.state, now());
  const counts = ['occasion', 'birthday', 'order'].map(k => events.filter(e => e.kind === k).length);
  return h('section', { class: 'set' }, h('h3', null, icon('calendar'), ' Calendar reminders'),
    h('p', { class: 'small muted' }, 'Download one file with your occasions, birthdays (every year) and order-by dates, with reminders, so your calendar nudges you without opening Gift Planner.'),
    h('div', { class: 'row-actions' },
      button('Add to calendar', { kind: 'primary', ico: 'download', onclick: downloadCalendar }),
      h('span', { class: 'small muted' }, `${plural(counts[0], 'occasion')}, ${plural(counts[1], 'birthday')}, ${plural(counts[2], 'order-by date')}`)),
    h('ul', { class: 'how small' },
      h('li', null, h('strong', null, 'Apple Calendar: '), 'open the downloaded file on your iPhone or Mac and choose Add All.'),
      h('li', null, h('strong', null, 'Google Calendar: '), 'on a computer, open ', h('a', { href: 'https://calendar.google.com/calendar/r/settings/export', target: '_blank', rel: 'noopener noreferrer' }, 'Settings → Import & export'), ', choose the file and click Import. Your phone’s Google Calendar picks it up.'),
      h('li', null, 'It’s a snapshot. After you add ideas or occasions, download it again and import it to add the new dates.')));
}

// ---------- Install (Progressive Web App) ----------

let installPrompt = null;
const listeners = new Set();
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Registers the service worker (offline use) and listens for the install prompt. */
export function initInstall() {
  store.syncAddresses(readAtlas());
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline mode unavailable:', err));
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; listeners.forEach(f => f()); });
  addEventListener('appinstalled', () => { installPrompt = null; toast('Gift Planner is installed'); listeners.forEach(f => f()); });
}

export function installSection() {
  const body = h('div', { class: 'stack-sm' });
  const draw = () => {
    if (isStandalone()) {
      body.replaceChildren(h('p', { class: 'small' }, icon('check'), ' You’re using the installed app. It works offline; only live search needs a connection.'));
    } else if (installPrompt) {
      body.replaceChildren(h('div', { class: 'row-actions' }, button('Install Gift Planner', { kind: 'primary', ico: 'download', onclick: async () => {
        const p = installPrompt;
        installPrompt = null;
        p.prompt();
        await p.userChoice.catch(() => null);
        draw();
      } })));
    } else if (isIOS()) {
      body.replaceChildren(h('p', { class: 'small' }, 'In Safari, tap the Share button, then ', h('strong', null, 'Add to Home Screen'), '.'));
    } else {
      body.replaceChildren(h('ul', { class: 'how small' },
        h('li', null, h('strong', null, 'iPhone or iPad: '), 'open this page in Safari, tap Share, then Add to Home Screen.'),
        h('li', null, h('strong', null, 'Android: '), 'in Chrome, open the ⋮ menu and tap Add to Home screen (or Install app).'),
        h('li', null, h('strong', null, 'Computer: '), 'in Chrome or Edge, click the install icon at the right of the address bar.')));
    }
  };
  draw();
  listeners.add(draw);
  return h('section', { class: 'set' }, h('h3', null, icon('house'), ' Install on your phone'),
    h('p', { class: 'small muted' }, 'Add Gift Planner to your home screen. It opens full screen like an app and works offline, so your list is there when you’re out shopping.'),
    body,
    h('p', { class: 'small muted' }, 'On Android and computers the installed app uses the same list as this browser. On iPhone and iPad it starts with its own empty list: download a backup here first, then use Restore from file inside the app. Addresses you’ve imported from Friend Atlas come along in the backup.'));
}

// ---------- Friend Atlas ----------

/** The linked Friend Atlas friend for a person, read fresh. */
export const atlasFriend = person => friendFor(person, readAtlas());
export { formatAddress, shortPlace };

export async function copyText(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Couldn’t copy. Select the text and copy it instead.'); }
}

/** An address block with a Copy button, for posting a gift. */
export function addressBlock(friend, { label = 'Address' } = {}) {
  const text = formatAddress(friend);
  if (!text) return h('p', { class: 'small muted' }, `${friend.name} has no address in Friend Atlas yet.`);
  return h('div', { class: 'address' },
    h('span', { class: 'address-ico' }, icon('house')),
    h('div', { class: 'grow' }, h('span', { class: 'field-label' }, label), h('address', null, friend.name, h('br'), text.split('\n').flatMap((l, i) => (i ? [h('br'), l] : [l])))),
    button('Copy', { kind: 'small', onclick: () => copyText(`${friend.name}\n${text}`, 'Address copied') }));
}

export function atlasSection({ beforeImport } = {}) {
  const friends = readAtlas();
  const matches = matchAtlas(store.state.people, friends);
  const fresh = matches.filter(m => !m.linked).length;
  return h('section', { class: 'set' }, h('h3', null, icon('users'), ' Friend Atlas'),
    friends.length
      ? [h('p', { class: 'small muted' }, `Friend Atlas in this browser has ${plural(friends.length, 'friend')}. Import them as people, and gifts you need to post will show their address. When you change an address in Friend Atlas, Gift Planner picks it up the next time you open it in this browser.`),
        h('div', { class: 'row-actions' }, button(fresh ? `Import from Friend Atlas (${fresh} new)` : 'Everyone is already imported', { kind: fresh ? 'primary' : '', ico: 'plus', disabled: !fresh, onclick: () => { beforeImport?.(); atlasImportDialog(); } }))]
      : h('p', { class: 'small muted' }, 'No Friend Atlas list found in this browser. Friend Atlas shares its list with Gift Planner when both are opened in the same browser on the same site and Friend Atlas runs without a server (its “Local mode”). Add friends there, then come back here.'));
}

/** Pick which Friend Atlas friends to bring in. */
export function atlasImportDialog() {
  const friends = readAtlas();
  if (!friends.length) { toast('No Friend Atlas list found in this browser.'); return Promise.resolve(null); }
  return openDialog(close => {
    const matches = matchAtlas(store.state.people, friends);
    const rows = matches.map(m => {
      const check = h('input', { type: 'checkbox', checked: !m.linked, disabled: !!m.linked });
      const note = m.linked ? 'Already on your list' : m.sameName ? `Links to your ${m.sameName.name}` : shortPlace(m.friend) || 'No address';
      return { m, check, el: h('label', { class: `pick-row atlas-row${m.linked ? ' is-done' : ''}` }, check, avatar({ name: m.friend.name, color: '#6b7f78' }, 'sm'),
        h('span', { class: 'pick-name' }, m.friend.name, h('small', null, note))) };
    });
    const submit = e => {
      e.preventDefault();
      const chosen = rows.filter(r => r.check.checked && !r.m.linked).map(r => r.m);
      if (!chosen.length) { close(null); return; }
      const c = store.importFriends(chosen);
      toast([c.added ? `Added ${plural(c.added, 'person', 'people')}` : null, c.linked ? `linked ${c.linked}` : null].filter(Boolean).join(', ') || 'Nothing to import');
      close(c);
    };
    return h('form', { class: 'dlg-body', onsubmit: submit },
      dialogHead('Import from Friend Atlas', close, 'users'),
      h('p', { class: 'small muted' }, 'Names come in as people. Someone already on your list with the same name is linked instead of added twice. Add birthdays and interests afterwards.'),
      h('div', { class: 'pick-list' }, rows.map(r => r.el)),
      h('div', { class: 'dlg-actions' }, h('span', { class: 'spacer' }),
        button('Cancel', { onclick: () => close() }),
        button('Import', { kind: 'primary', type: 'submit' })));
  }, { label: 'Import from Friend Atlas' });
}
