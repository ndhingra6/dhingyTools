// Store regions, money formatting and Amazon / Google Shopping search links.

/**
 * `rate` turns the idea library's typical US-dollar prices into rough local
 * prices. They are only for showing a ballpark and filtering searches.
 */
export const REGIONS = {
  us: { label: 'United States', currency: 'USD', locale: 'en-US', country: 'US', amazon: 'www.amazon.com', google: 'www.google.com', rate: 1 },
  uk: { label: 'United Kingdom', currency: 'GBP', locale: 'en-GB', country: 'GB', amazon: 'www.amazon.co.uk', google: 'www.google.co.uk', rate: 0.8 },
  ca: { label: 'Canada', currency: 'CAD', locale: 'en-CA', country: 'CA', amazon: 'www.amazon.ca', google: 'www.google.ca', rate: 1.4 },
  au: { label: 'Australia', currency: 'AUD', locale: 'en-AU', country: 'AU', amazon: 'www.amazon.com.au', google: 'www.google.com.au', rate: 1.5 },
  in: { label: 'India', currency: 'INR', locale: 'en-IN', country: 'IN', amazon: 'www.amazon.in', google: 'www.google.co.in', rate: 85 },
  de: { label: 'Germany', currency: 'EUR', locale: 'de-DE', country: 'DE', amazon: 'www.amazon.de', google: 'www.google.de', rate: 0.92 },
};

export const region = key => REGIONS[key] || REGIONS.us;

/** "$45", "£1,200", "₹3,500" — whole units, which is all a gift plan needs. */
export function money(amount, regionKey = 'us', { cents = false } = {}) {
  if (amount == null || amount === '' || !Number.isFinite(+amount)) return '';
  const r = region(regionKey);
  const frac = cents && Math.round(amount) !== +amount ? 2 : 0;
  try {
    return new Intl.NumberFormat(r.locale, {
      style: 'currency', currency: r.currency, minimumFractionDigits: frac, maximumFractionDigits: frac,
    }).format(amount);
  } catch {
    return `${r.currency} ${Math.round(amount)}`;
  }
}

/** Rounds a converted price to a tidy number (12, 45, 120, 3,500…). */
export function tidy(n) {
  if (!(n > 0)) return 0;
  const step = n < 20 ? 1 : n < 100 ? 5 : n < 1000 ? 10 : n < 10000 ? 100 : 1000;
  return Math.max(step, Math.round(n / step) * step);
}

/** Converts a typical USD range from the idea library to the region's currency. */
export function localRange([min, max], regionKey = 'us') {
  const { rate } = region(regionKey);
  return [tidy(min * rate), tidy(max * rate)];
}

const clean = q => String(q || '').replace(/\s+/g, ' ').trim();

/**
 * Amazon search. Amazon's price filter (`rh=p_36:min-max`) takes the
 * smallest currency unit (cents, pence, paise).
 */
export function amazonSearchUrl(query, { region: key = 'us', min, max } = {}) {
  const r = region(key);
  const p = new URLSearchParams({ k: clean(query) });
  if (min > 0 || max > 0) {
    const lo = min > 0 ? Math.round(min * 100) : '';
    const hi = max > 0 ? Math.round(max * 100) : '';
    p.set('rh', `p_36:${lo}-${hi}`);
  }
  return `https://${r.amazon}/s?${p}`;
}

/** Google Shopping search, with Google's price filter when a range is given. */
export function googleShoppingUrl(query, { region: key = 'us', min, max } = {}) {
  const r = region(key);
  const p = new URLSearchParams({ q: clean(query), tbm: 'shop' });
  const tbs = ['mr:1', 'price:1'];
  if (min > 0) tbs.push(`ppr_min:${Math.round(min)}`);
  if (max > 0) tbs.push(`ppr_max:${Math.round(max)}`);
  if (min > 0 || max > 0) p.set('tbs', tbs.join(','));
  return `https://${r.google}/search?${p}`;
}

/** Only http(s) links are ever rendered or opened. */
export function safeUrl(u) {
  try {
    const url = new URL(String(u || '').trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

/** "amazon.com" from a product link, for labels. */
export function hostLabel(u) {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
}
