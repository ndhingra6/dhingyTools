// Live locations from OwnTracks: polling, the "Live location" section in a
// friend's details, the setup dialog and the live map markers.
// Server mode only; see server/live.js for how phones report positions.
import { CONFIG } from './config.js';
import { h, pluralize, toast, confirmDialog, setChildren } from './util.js';

const $ = (id) => document.getElementById(id);

export function timeAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${pluralize(m, 'minute')} ago`;
  const hr = Math.round(m / 60);
  if (hr < 48) return `${pluralize(hr, 'hour')} ago`;
  return `${pluralize(Math.round(hr / 24), 'day')} ago`;
}

function formatAccuracy(m) {
  if (m == null) return null;
  return m >= 1000 ? `±${(m / 1609.34).toFixed(1)} mi` : `±${Math.round(m * 3.281)} ft`;
}

export class LiveController {
  /**
   * @param ctx.store         ApiStore
   * @param ctx.mapView
   * @param ctx.state         app state (liveVisible)
   * @param ctx.friendById(id)
   * @param ctx.colorOf(id)   group colour class
   * @param ctx.onChange()    re-render sidebar rows / details
   * @param ctx.selectFriend(id)
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.shares = new Map(); // friendId -> { deviceUser, createdAt, position }
    this.skew = 0; // server clock minus ours
    this.timer = null;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.refresh();
    });
  }

  start() {
    this.refresh();
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.refresh();
    }, CONFIG.livePollSeconds * 1000);
  }

  async refresh() {
    try {
      const { shares, serverTime } = await this.ctx.store.listLive();
      this.skew = serverTime - Date.now();
      this.shares = new Map(shares.map((s) => [s.friendId, s]));
    } catch (err) {
      if (err.status === 401) return location.reload();
      console.warn('Live locations unavailable:', err.message);
      return;
    }
    this.drawMap();
    this.ctx.onChange();
  }

  now() {
    return Date.now() + this.skew;
  }

  share(friendId) {
    return this.shares.get(friendId) || null;
  }

  isStale(position) {
    return this.now() - position.reportedAt > CONFIG.liveStaleMinutes * 60 * 1000;
  }

  /** 'off' | 'waiting' | 'live' | 'stale' */
  status(friendId) {
    const s = this.share(friendId);
    if (!s) return 'off';
    if (!s.position) return 'waiting';
    return this.isStale(s.position) ? 'stale' : 'live';
  }

  drawMap() {
    if (!this.ctx.state.liveVisible) {
      this.ctx.mapView.setLive([]);
      return;
    }
    const items = [];
    for (const [friendId, s] of this.shares) {
      const friend = this.ctx.friendById(friendId);
      if (!friend || !s.position) continue;
      items.push({ friend, colorClass: this.ctx.colorOf(friendId) || 'c0', position: s.position, stale: this.isStale(s.position) });
    }
    this.ctx.mapView.setLive(items);
  }

  /** Small badge for a sidebar row, or null. */
  badge(friendId) {
    const st = this.status(friendId);
    if (st === 'live') return h('span', { class: 'live-badge', title: 'Sharing live location' }, 'live');
    if (st === 'stale') return h('span', { class: 'live-badge stale', title: 'Live location is out of date' }, 'live');
    return null;
  }

  popupFor(friend, position, stale) {
    const q = `${position.lat},${position.lng}`;
    return h('div', { class: 'popup' },
      h('div', { class: 'popup-name' }, friend.name),
      h('div', { class: `popup-line live-line${stale ? ' stale' : ''}` }, stale ? 'Last known location' : 'Live location'),
      h('div', { class: 'popup-line muted' }, `Updated ${timeAgo(this.now() - position.reportedAt)}`),
      h('div', { class: 'popup-line muted' }, [formatAccuracy(position.accuracy), position.battery != null ? `battery ${position.battery}%` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'popup-line' },
        h('a', { href: `https://maps.apple.com/?ll=${q}&q=${encodeURIComponent(friend.name)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Apple Maps'),
        ' · ',
        h('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener noreferrer' }, 'Google Maps')),
      h('button', { class: 'btn small', type: 'button', onclick: () => this.ctx.selectFriend(friend.id) }, 'View details'));
  }

  /** The "Live location" block in a friend's details panel. */
  detailsSection(friend) {
    const s = this.share(friend.id);
    const st = this.status(friend.id);
    const head = h('h3', {}, 'Live location');
    if (st === 'off') {
      return h('div', { class: 'live-section' }, head,
        h('p', { class: 'muted' }, `With ${friend.name}’s permission, their phone can share where it is with you through the free OwnTracks app. Only you can see it.`),
        h('button', { class: 'btn small', type: 'button', onclick: () => this.setup(friend) }, 'Set up live location…'));
    }
    let statusLine;
    if (st === 'waiting') {
      statusLine = h('p', { class: 'live-status waiting' }, h('span', { class: 'live-pip' }), 'Waiting for the first update from their phone');
    } else {
      const p = s.position;
      statusLine = h('div', {},
        h('p', { class: `live-status ${st}` }, h('span', { class: 'live-pip' }), st === 'live' ? 'Live' : 'Last seen', ` · updated ${timeAgo(this.now() - p.reportedAt)}`),
        h('p', { class: 'muted small' }, [formatAccuracy(p.accuracy), p.battery != null ? `battery ${p.battery}%` : null].filter(Boolean).join(' · ')));
    }
    return h('div', { class: 'live-section' }, head, statusLine,
      h('div', { class: 'live-actions' },
        s.position ? h('button', { class: 'btn small', type: 'button', onclick: () => this.show(friend.id) }, 'Show on map') : null,
        h('button', { class: 'btn small ghost', type: 'button', title: 'Make a new setup link. The old one stops working.', onclick: () => this.setup(friend, { again: true }) }, 'New setup link'),
        h('button', { class: 'btn small danger-ghost', type: 'button', onclick: () => this.stop(friend) }, 'Stop sharing')));
  }

  show(friendId) {
    if (!this.ctx.state.liveVisible) {
      this.ctx.setLiveVisible(true);
    }
    this.drawMap();
    this.ctx.mapView.focusLive(friendId);
  }

  async setup(friend, { again = false } = {}) {
    if (again) {
      const ok = await confirmDialog(`This makes a new setup link for ${friend.name}. Their phone stops reporting until they open the new link.`, {
        title: 'New setup link', confirmText: 'Make new link',
      });
      if (!ok) return;
    }
    let result;
    try {
      result = await this.ctx.store.startLive(friend.id);
    } catch (err) {
      toast(err.message, { type: 'error' });
      return;
    }
    this.shares.set(friend.id, result.share);
    this.ctx.onChange();
    openSetupDialog(friend, result.setup);
  }

  async stop(friend) {
    const ok = await confirmDialog(`Stop receiving ${friend.name}’s live location? Their phone’s login is cancelled and the last position is deleted. They can also remove OwnTracks from their phone.`, {
      title: 'Stop live location', confirmText: 'Stop sharing', danger: true,
    });
    if (!ok) return;
    try {
      await this.ctx.store.stopLive(friend.id);
    } catch (err) {
      if (err.status !== 404) {
        toast(err.message, { type: 'error' });
        return;
      }
    }
    this.shares.delete(friend.id);
    this.drawMap();
    this.ctx.onChange();
    toast(`Stopped live location for ${friend.name}`);
  }
}

// ---------- Setup dialog ----------
async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard API needs HTTPS; fall back to a hidden textarea.
    const ta = h('textarea', { readonly: true, style: 'position:fixed;opacity:0' }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const old = button.textContent;
  button.textContent = 'Copied ✓';
  setTimeout(() => { button.textContent = old; }, 1600);
}

function copyField(label, value, { secret = false } = {}) {
  const input = h('input', { type: 'text', readonly: true, value, 'aria-label': label, class: secret ? 'mono secret' : 'mono', spellcheck: 'false' });
  const btn = h('button', { class: 'btn small', type: 'button', onclick: (e) => copyText(value, e.currentTarget) }, 'Copy');
  return [h('dt', {}, label), h('dd', {}, h('div', { class: 'copy-field' }, input, btn))];
}

function openSetupDialog(friend, setup) {
  const dialog = $('live-dialog');
  const first = friend.name.split(/\s+/)[0] || friend.name;
  const file = new Blob([setup.config], { type: 'application/octet-stream' });
  const fileUrl = URL.createObjectURL(file);
  const fileName = `friend-atlas-${first.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'friend'}.otrc`;
  const shareText = `Hi ${first}! Here’s the setup link for sharing your location with me. Install the free OwnTracks app first, then open this link on your phone:\n\n${setup.link}`;

  const body = h('div', { class: 'dialog-body live-setup' },
    h('div', { class: 'consent' },
      h('strong', {}, 'Only with their permission. '),
      `Set this up with ${first}, not for them in secret. ${first} can pause or stop sharing at any time in OwnTracks, and you can stop it here. Only the latest position is kept, and only your account can see it.`),
    setup.warnings.length ? h('div', { class: 'warn-box' }, setup.warnings.map((w) => h('p', {}, w))) : null,
    h('ol', { class: 'steps' },
      h('li', {},
        h('strong', {}, `${first} installs OwnTracks`),
        ' (free) from the ',
        h('a', { href: 'https://apps.apple.com/app/owntracks/id692424691', target: '_blank', rel: 'noopener noreferrer' }, 'App Store'),
        ' or ',
        h('a', { href: 'https://play.google.com/store/apps/details?id=org.owntracks.android', target: '_blank', rel: 'noopener noreferrer' }, 'Google Play'),
        '.'),
      h('li', {},
        h('strong', {}, `Send ${first} this setup link privately`),
        ' (text or email). When they open it on their phone, OwnTracks fills in all the settings. The link holds their phone’s password, so don’t post it anywhere public.',
        h('div', { class: 'copy-field link' },
          h('input', { type: 'text', readonly: true, value: setup.link, 'aria-label': 'Setup link', class: 'mono' }),
          h('button', { class: 'btn small primary', type: 'button', onclick: (e) => copyText(setup.link, e.currentTarget) }, 'Copy link')),
        h('div', { class: 'setup-alt' },
          navigator.share ? h('button', {
            class: 'btn small', type: 'button',
            onclick: () => navigator.share({ title: 'OwnTracks setup', text: shareText }).catch(() => {}),
          }, 'Send…') : null,
          h('button', { class: 'btn small', type: 'button', onclick: (e) => copyText(shareText, e.currentTarget) }, 'Copy as a message'),
          h('a', { class: 'btn small', href: fileUrl, download: fileName }, 'Download settings file'))),
      h('li', {},
        h('strong', {}, 'They allow location access “Always”'),
        ' when OwnTracks asks, so it keeps updating in the background. It reports when they move a few hundred feet, which is light on battery.')),
    h('details', { class: 'manual' },
      h('summary', {}, 'Or type the settings in by hand'),
      h('p', { class: 'muted small' }, 'In OwnTracks, open its settings (look for Settings or Preferences, then Connection or Mode). Choose HTTP mode, then enter:'),
      h('dl', { class: 'copy-list' },
        h('dt', {}, 'Mode'), h('dd', {}, 'HTTP'),
        copyField('URL', setup.url),
        h('dt', {}, 'Authentication'), h('dd', {}, 'On'),
        copyField('Username / UserID', setup.username),
        copyField('Password', setup.password, { secret: true }),
        copyField('Device ID', setup.deviceId),
        copyField('Tracker ID', setup.tid))),
    h('p', { class: 'muted small' }, 'This password is shown only now. If it gets lost, choose “New setup link”; the old one then stops working.'));

  setChildren(dialog,
    h('header', { class: 'dialog-header' },
      h('h2', {}, `Share live location: ${friend.name}`),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕')),
    body,
    h('footer', { class: 'dialog-footer' },
      h('button', { class: 'btn primary', type: 'button', onclick: () => dialog.close() }, 'Done')));
  dialog.addEventListener('close', () => {
    URL.revokeObjectURL(fileUrl);
    dialog.replaceChildren(); // don't leave the password in the page
  }, { once: true });
  dialog.showModal();
}
