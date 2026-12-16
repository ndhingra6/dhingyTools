// The "Sync between devices" part of the home page's Backup dialog. The logic
// is in cloudsync.js; background syncing is in cloudsync-auto.js.
import { TOKEN_URL, MIN_PASSPHRASE, loadConfig, saveConfig, whoAmI } from './cloudsync.js';
import { makeBackup, backupFileName, snapshot } from './backup.js';

const $ = id => document.getElementById(id);
const status = $('sy-status');
const say = text => { status.textContent = text; };
const auto = () => import('./cloudsync-auto.js');

$('sy-token-link').href = TOKEN_URL;

function homeMaintToken() {
  try { return JSON.parse(localStorage.getItem('home-maint:sync') || 'null')?.token || ''; } catch { return ''; }
}

const when = iso => {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

function render() {
  const cfg = loadConfig();
  $('sy-off').hidden = !!cfg;
  $('sy-on-panel').hidden = !cfg;
  $('sy-reuse').hidden = !homeMaintToken();
  if (!cfg) return;
  const parts = [`Sync is on${cfg.login ? ` with GitHub account ${cfg.login}` : ''}, encrypted with your passphrase.`];
  if (cfg.lastSync) parts.push(`Last checked ${when(cfg.lastSync)}.`);
  if (cfg.lastRemoteDate) parts.push(`Newest data is from ${cfg.lastDevice || 'a device'}, ${when(cfg.lastRemoteDate)}.`);
  $('sy-state').textContent = parts.join(' ');
  $('sy-conflict').hidden = !cfg.conflict;
  $('sy-other').textContent = cfg.lastDevice ? `your ${cfg.lastDevice}` : 'another device';
  $('sy-pass-fix').hidden = !/passphrase/i.test(cfg.error) && !!cfg.passphrase;
  if (cfg.error && !status.textContent) say(cfg.error);
}

function describeResult(r) {
  switch (r?.action) {
    case 'pushed': return 'Synced: this device’s data is saved to your gist.';
    case 'pulled': return 'Synced: data from your other device is here. Reloading…';
    case 'adopted': case 'none': return 'Everything is up to date.';
    case 'conflict': return '';
    default: return '';
  }
}

async function go(mode) {
  say('Syncing…');
  try {
    const m = await auto();
    const r = mode === 'start' ? await m.start() : await m.run(mode);
    say(describeResult(r));
  } catch (e) {
    say(e.message || 'Sync didn’t work.');
  }
  render();
}

function downloadCopy() {
  const now = new Date();
  if (!Object.keys(snapshot(localStorage)).length) return;
  const blob = new Blob([JSON.stringify(makeBackup(localStorage, now), null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: backupFileName(now).replace('.json', '-before-sync.json') });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

$('sy-reuse').onclick = () => { $('sy-token').value = homeMaintToken(); say('Using the token from Home Maintenance. It needs the “gist” box ticked, which it has if its calendar link works.'); };

$('sy-on').onclick = async () => {
  const token = $('sy-token').value.trim();
  if (!token) { say('Paste a GitHub token first.'); $('sy-token').focus(); return; }
  if ($('sy-pass').value.length < MIN_PASSPHRASE) { say(`Choose a passphrase of at least ${MIN_PASSPHRASE} characters. It encrypts your data, so only your devices can read it.`); $('sy-pass').focus(); return; }
  $('sy-on').disabled = true;
  say('Checking the token…');
  try {
    const login = await whoAmI(token);
    saveConfig({ token, passphrase: $('sy-pass').value, login });
    $('sy-token').value = ''; $('sy-pass').value = '';
    await go('start');
  } catch (e) {
    say(e.message || 'That token didn’t work.');
  } finally {
    $('sy-on').disabled = false;
  }
};

$('sy-now').onclick = () => {
  const cfg = loadConfig();
  const pass2 = $('sy-pass2').value;
  if (cfg && !$('sy-pass-fix').hidden && pass2) {
    if (pass2.length < MIN_PASSPHRASE) { say(`The passphrase is at least ${MIN_PASSPHRASE} characters.`); return; }
    saveConfig({ ...cfg, passphrase: pass2, error: '' });
    $('sy-pass2').value = '';
  }
  go('auto');
};

$('sy-keep-here').onclick = () => {
  if (!confirm('Keep this device’s data? Your other devices get it the next time they open, replacing what they have.')) return;
  go('push');
};
$('sy-use-other').onclick = () => {
  if (!confirm('Replace this device’s data with the synced copy? A copy of what’s here now is downloaded first.')) return;
  downloadCopy();
  go('pull');
};

$('sy-off-btn').onclick = () => {
  if (!confirm('Turn off sync on this device? Your data here stays, and so does the copy in your gist.')) return;
  saveConfig(null);
  auto().then(m => m.notice());
  say('Sync is off on this device.');
  render();
};

$('bk-btn').addEventListener('click', () => { say(''); render(); auto().then(m => m.notice()); });
$('bkdlg').addEventListener('close', () => { if (loadConfig()) auto().then(m => m.notice()); });
document.addEventListener('dt-sync', () => { if ($('bkdlg').open) render(); });

// The "Sync is paused" notice on every page links here.
function openFromLink() {
  if (location.hash !== '#sync') return;
  history.replaceState(null, '', location.pathname + location.search);
  $('bk-btn').click();
  $('sy-status').scrollIntoView({ block: 'center' });
}
window.addEventListener('hashchange', openFromLink);
openFromLink();
