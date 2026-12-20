// One backup for every tool on the site. All the tools live on the same
// origin, so each one saves its data in this browser's localStorage under
// its own prefix ("vehicle-log:v1", "gift-planner:palette" ...). A backup is
// every key that belongs to a tool, in one JSON file; a restore writes them
// back. Secrets (API keys and tokens) are never put in a backup.
// No DOM here, so it is unit-tested with a fake storage.

export const FORMAT = 'dhingytools-backup';
export const VERSION = 1;

const parse = text => { try { return JSON.parse(text); } catch { return null; } };
const len = v => (Array.isArray(v) ? v.length : 0);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
 * The tools, the key prefixes each one saves under, the key that holds its
 * main data, and a short description of what's in it.
 */
export const APPS = [
  {
    id: 'home', name: 'Home page', prefixes: ['dt-'], main: 'dt-layout',
    summary: () => 'Colours, tile sizes and slideshow settings',
  },
  {
    id: 'friend-atlas', name: 'Friend Atlas', prefixes: ['friend-atlas:'], main: 'friend-atlas:friends:v1',
    summary: d => plural(len(d), 'friend'),
  },
  {
    id: 'group-avail', name: 'Group Availability', prefixes: ['group-avail:'], main: 'group-avail:v1',
    summary: d => plural(Object.keys(d?.events || {}).length, 'event'),
  },
  {
    id: 'gift-planner', name: 'Gift Planner', prefixes: ['gift-planner:'], main: 'gift-planner:v1',
    summary: d => `${plural(len(d?.people), 'person', 'people')}, ${plural(len(d?.gifts), 'gift')}`,
  },
  {
    id: 'subscription-tracker', name: 'Subscription Tracker', prefixes: ['subscription-tracker:'], main: 'subscription-tracker:v1',
    summary: d => plural(len(d?.subs), 'subscription'),
  },
  {
    id: 'budget-sleuth', name: 'Budget Sleuth', prefixes: ['budget-sleuth:', 'budget-tracker:'], main: 'budget-sleuth:v1', altMain: 'budget-tracker:v1',
    summary: d => `${plural(len(d?.categories), 'budget')}, ${plural(len(d?.txns), 'transaction')}`,
  },
  {
    id: '3dp-cost', name: '3DP Cost Calculator', prefixes: ['3dp-cost:'], main: '3dp-cost:v1',
    summary: d => `${plural(len(d?.prints), 'saved print')}, ${plural(len(d?.printers), 'printer')}`,
  },
  {
    id: 'mkt-pricer', name: 'Marketplace Pricer', prefixes: ['mkt-pricer:'], main: 'mkt-pricer:v1',
    summary: d => plural(len(d?.items), 'item'),
  },
  {
    id: 'meal-planner', name: 'Meal Planner', prefixes: ['meal-planner:'], main: 'meal-planner:v1',
    summary: d => `${plural(len(d?.recipes), 'recipe')}, ${plural(Object.keys(d?.plan || {}).length, 'planned day')}`,
  },
  {
    id: 'pantry', name: 'Pantry & Freezer', prefixes: ['pantry:'], main: 'pantry:v1',
    summary: d => plural(len(d?.items), 'thing'),
  },
  {
    id: 'home-maint', name: 'Home Maintenance Calendar', prefixes: ['home-maint:'], main: 'home-maint:v1',
    summary: d => `${plural(len(d?.tasks), 'task')}, ${plural(len(d?.appliances), 'appliance')}`,
  },
  {
    id: 'vehicle-log', name: 'Vehicle Log', prefixes: ['vehicle-log:'], main: 'vehicle-log:v1',
    summary: d => `${plural(len(d?.vehicles), 'vehicle')}, ${plural(len(d?.entries), 'log entry', 'log entries')}`,
  },
  {
    id: 'trip-planner', name: 'Trip Planner', prefixes: ['trip-planner:'], main: 'trip-planner:v1',
    summary: d => plural(len(d?.trips), 'trip'),
  },
  {
    id: 'expiry-tracker', name: 'Document & ID Expiry Tracker', prefixes: ['expiry-tracker:'], main: 'expiry-tracker:v1',
    summary: d => plural(len(d?.items), 'expiry date'),
  },
  {
    id: 'bill-splitter', name: 'Bill Splitter', prefixes: ['bill-splitter:'], main: 'bill-splitter:v1',
    summary: d => `${plural(len(d?.people), 'person', 'people')}, ${plural(len(d?.entries), 'entry', 'entries')}`,
  },
  {
    id: 'party-planner', name: 'Party Planner', prefixes: ['party-planner:'], main: 'party-planner:v1',
    summary: d => plural(len(d?.parties), 'party', 'parties'),
  },
  {
    id: 'options-paper-trader', name: 'Options Paper Trader', prefixes: ['options-paper-trader:'], main: 'options-paper-trader:v1',
    summary: d => plural(len(d?.trades), 'trade'),
  },
];

/**
 * Keys that are never backed up or overwritten: the Anthropic API key, the
 * stock widget's Finnhub key, the Options Paper Trader's MarketData.app token, the GitHub token for the self-updating calendar and the sync
 * settings (GitHub token and passphrase) stay in this browser, and
 * "last backup" dates belong to each tool's own backup reminder.
 */
export function isSecret(key) {
  return key === 'gift-planner:anthropic-key' || key === 'dt-finnhub-key' || key === 'options-paper-trader:token' || key === 'dt-cloud-sync' || key === 'dt-calendar-link' || key === 'home-maint:sync' || /:last-backup$/.test(key);
}

/** The tool a key belongs to, or null. */
export function appOf(key) {
  return APPS.find(a => a.prefixes.some(p => key.startsWith(p))) || null;
}

function storageKeys(storage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
  return keys.filter(k => k != null);
}

/** Every key in `storage` that belongs to a tool (secrets left out), sorted. */
export function toolKeys(storage) {
  return storageKeys(storage).filter(k => appOf(k) && !isSecret(k)).sort();
}

/** What's in a set of key → text pairs, tool by tool: { app, keys, bytes, summary } for tools with data. */
export function describe(data) {
  const out = [];
  for (const app of APPS) {
    const keys = Object.keys(data).filter(k => appOf(k) === app && !isSecret(k));
    if (!keys.length) continue;
    const mainText = data[app.main] ?? (app.altMain ? data[app.altMain] : undefined);
    let summary = '';
    if (mainText != null) {
      const parsed = parse(mainText);
      try { summary = parsed == null ? '' : app.summary(parsed); } catch { summary = ''; }
    } else if (app.id === 'home') {
      summary = app.summary();
    } else {
      summary = 'Settings only';
    }
    const bytes = keys.reduce((s, k) => s + String(data[k]).length, 0);
    out.push({ app, keys, bytes, summary });
  }
  return out;
}

/** What this browser has saved, tool by tool. */
export function describeStorage(storage) {
  return describe(snapshot(storage));
}

/** Every tool key and its text. */
export function snapshot(storage) {
  const data = {};
  for (const k of toolKeys(storage)) data[k] = storage.getItem(k);
  return data;
}

/** The backup file's contents (an object; JSON.stringify it to save). */
export function makeBackup(storage, now = new Date()) {
  return { format: FORMAT, version: VERSION, created: now.toISOString(), data: snapshot(storage) };
}

/** "dhingytools-backup-2026-12-15.json" */
export function backupFileName(now = new Date()) {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `dhingytools-backup-${d}.json`;
}

/**
 * Reads a backup file's text. Returns { created, data } or throws an Error
 * with a message fit to show. Keys that don't belong to a tool, secrets and
 * values that aren't text are dropped.
 */
export function readBackup(text) {
  const raw = parse(text);
  if (!raw || typeof raw !== 'object') throw new Error('That file isn’t a backup: it couldn’t be read as JSON.');
  if (raw.format !== FORMAT) {
    throw new Error('That file isn’t a dhingyTools backup. If it came from one tool’s own “Download backup”, restore it in that tool instead.');
  }
  if (typeof raw.version !== 'number' || raw.version > VERSION) {
    throw new Error('That backup was made by a newer version of this page. Reload the page and try again.');
  }
  const data = {};
  for (const [k, v] of Object.entries(raw.data && typeof raw.data === 'object' ? raw.data : {})) {
    if (typeof v === 'string' && appOf(k) && !isSecret(k)) data[k] = v;
  }
  if (!Object.keys(data).length) throw new Error('That backup is empty: it has no saved data from any tool.');
  return { created: typeof raw.created === 'string' ? raw.created : '', data };
}

/**
 * Restores the chosen tools (ids from APPS) from a backup's data. For each
 * tool, what this browser has saved is replaced by what's in the backup:
 * its keys are removed first, so nothing from before is left mixed in.
 * Secrets in this browser are kept. Returns the number of keys written.
 */
export function restore(storage, data, appIds) {
  const chosen = new Set(appIds);
  for (const k of toolKeys(storage)) {
    if (chosen.has(appOf(k).id)) storage.removeItem(k);
  }
  let written = 0;
  for (const [k, v] of Object.entries(data)) {
    const app = appOf(k);
    if (!app || isSecret(k) || !chosen.has(app.id)) continue;
    storage.setItem(k, v);
    written++;
  }
  return written;
}

/** "1.2 MB", "34 KB", "512 bytes" (UTF-16 text counted as one byte a character, which is close enough). */
export function formatSize(bytes) {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return plural(bytes, 'byte');
}
