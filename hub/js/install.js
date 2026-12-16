// Makes dhingyTools an installable app that works offline. Loaded by the
// home page and by every tool's page.
//
// - Registers the site's service worker (sw.js at the site root), which
//   saves every tool for offline use.
// - Home page: adds an "Install app" button to the header. It uses the
//   browser's own install prompt where there is one (Chrome, Edge, Android)
//   and shows the Add to Home Screen steps on iPhone and iPad.
// - Inside the installed app: tools open in the app window instead of a new
//   browser tab, and each tool gets a small Home button back to the home
//   page (iPhones have no back button in installed apps).
const ROOT = new URL('../../', import.meta.url);
const path = location.pathname;
const isHome = path === ROOT.pathname || path === ROOT.pathname + 'index.html';
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
const isMacSafari = !isIOS && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua);

// --- Service worker -------------------------------------------------------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register(new URL('sw.js', ROOT), { scope: ROOT.pathname, updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(reg => { if (isHome && navigator.onLine) reg.active?.postMessage({ type: 'refresh' }); })
    .catch(err => console.warn('dhingyTools: offline mode unavailable:', err));
}

// Tool pages share the home page's manifest, so installing from any tool
// installs the whole app. (A tool with its own manifest keeps it.)
if (!document.querySelector('link[rel="manifest"]')) {
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = new URL('manifest.webmanifest', ROOT).href;
  document.head.append(link);
}

// --- Inside the installed app -----------------------------------------------
function inApp(href) {
  try {
    const u = new URL(href, location.href);
    return u.origin === ROOT.origin && u.pathname.startsWith(ROOT.pathname) && !u.pathname.startsWith(ROOT.pathname + 'downloads/');
  } catch { return false; }
}

if (standalone) {
  // Links meant for a new tab would leave the app (on iPhone they open in
  // Safari), so open the site's own pages in place. Runs after the page's own
  // click handlers and respects any that cancelled the click.
  window.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[target="_blank"]');
    if (!a || a.hasAttribute('download') || !inApp(a.href)) return;
    e.preventDefault();
    location.href = a.href;
  });
  const open = window.open.bind(window);
  window.open = (url, target, features) => {
    if (url && inApp(String(url))) { location.href = new URL(String(url), location.href).href; return null; }
    return open(url, target, features);
  };
  if (!isHome) addHomeButton();
}

function addHomeButton() {
  const a = document.createElement('a');
  a.href = ROOT.href;
  a.className = 'dt-home';
  a.setAttribute('aria-label', 'dhingyTools home');
  a.title = 'dhingyTools home';
  a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>';
  const style = document.createElement('style');
  style.textContent = `.dt-home{position:fixed;left:calc(12px + env(safe-area-inset-left));bottom:calc(12px + env(safe-area-inset-bottom));z-index:90;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;background:#3f7d6e;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:.85;-webkit-tap-highlight-color:transparent}.dt-home:hover,.dt-home:focus-visible{opacity:1}@media print{.dt-home{display:none}}`;
  document.head.append(style);
  document.body.append(a);
}

// --- Home page: Install app button ------------------------------------------
if (isHome && !standalone) {
  let deferred = null;
  const group = document.querySelector('.page-opts');
  const btn = document.createElement('button');
  btn.className = 'tb';
  btn.id = 'install-btn';
  btn.title = 'Put dhingyTools on your home screen; every tool works offline';
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3M10.5 18.5h3"/></svg>Install app';
  // The header's button styles set display, so hide with style, not [hidden].
  const show = on => { btn.style.display = on ? '' : 'none'; };
  const sync = () => show(deferred || isIOS || isAndroid || isMacSafari);
  if (group) group.append(btn);
  sync();

  let dlg = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; sync(); });
  window.addEventListener('appinstalled', () => { deferred = null; show(false); dlg?.close(); });

  btn.addEventListener('click', async () => {
    if (deferred) {
      const prompt = deferred;
      deferred = null;
      prompt.prompt();
      const { outcome } = await prompt.userChoice.catch(() => ({}));
      if (outcome === 'accepted') show(false);
      else sync();
      return;
    }
    dlg = dlg || makeDialog();
    dlg.showModal();
    showOfflineStatus(dlg.querySelector('#install-status'));
  });
}

function makeDialog() {
  const steps = isIOS
    ? ['In <strong>Safari</strong>, tap the Share button (the square with an arrow pointing up).',
       'Scroll down and tap <strong>Add to Home Screen</strong>.',
       'Tap <strong>Add</strong>. dhingyTools is now on your home screen.']
    : isAndroid
      ? ['In Chrome, tap the menu (<strong>⋮</strong>) at the top right.',
         'Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>, then <strong>Install</strong>.']
      : ['In Safari, choose <strong>File → Add to Dock</strong>, then <strong>Add</strong>.'];
  const d = document.createElement('dialog');
  d.id = 'installdlg';
  d.setAttribute('aria-labelledby', 'installdlg-title');
  d.innerHTML = `<div class="dlg">
    <div class="dlg-head"><h2 id="installdlg-title">Install dhingyTools</h2><button class="close" aria-label="Close">✕</button></div>
    <p class="bk-lead">Put dhingyTools on your home screen like an app. Every tool opens from it, and works with no connection once it's saved on this device. Your data stays in this browser, as it does now.</p>
    <h3>How to install</h3>
    <ol class="bk-lead install-steps">${steps.map(s => `<li>${s}</li>`).join('')}</ol>
    <p class="bk-lead" id="install-status" role="status"></p>
    <div class="actions"><button class="btn primary">Done</button></div>
  </div>`;
  const style = document.createElement('style');
  style.textContent = '.install-steps{margin:4px 0 0;padding-left:1.3em}.install-steps li{margin:4px 0}#install-status{margin-top:14px}';
  document.head.append(style);
  d.querySelectorAll('.close, .btn').forEach(b => b.addEventListener('click', () => d.close()));
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  document.body.append(d);
  return d;
}

async function showOfflineStatus(el) {
  if (!el) return;
  if (!('serviceWorker' in navigator) || !window.caches) { el.textContent = "This browser can't save the tools for offline use."; return; }
  const keys = await caches.keys().catch(() => []);
  const saved = keys.some(k => k.startsWith('dhingytools-') && k !== 'dhingytools-meta');
  el.textContent = saved
    ? 'Every tool is already saved on this device for offline use.'
    : 'Saving the tools on this device for offline use. Keep this page open for a moment.';
}

// --- Sync between devices ---------------------------------------------------
// Only when it's turned on in Backup (hub/js/cloudsync-auto.js).
try {
  if (localStorage.getItem('dt-cloud-sync')) import('./cloudsync-auto.js').then(m => m.start()).catch(() => {});
} catch { /* storage blocked */ }

// --- The combined calendar link ---------------------------------------------
// Only when it's turned on in "One calendar for everything" (hub/js/calendar-auto.js).
try {
  if (localStorage.getItem('dt-calendar-link')) import('./calendar-auto.js').then(m => m.start()).catch(() => {});
} catch { /* storage blocked */ }
