// Currencies and money formatting.
export const CURRENCIES = {
  USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', CAD: 'Canadian dollar', AUD: 'Australian dollar',
  NZD: 'New Zealand dollar', INR: 'Indian rupee', JPY: 'Japanese yen', CHF: 'Swiss franc', SEK: 'Swedish krona',
  NOK: 'Norwegian krone', DKK: 'Danish krone', SGD: 'Singapore dollar', HKD: 'Hong Kong dollar', MXN: 'Mexican peso',
  BRL: 'Brazilian real', ZAR: 'South African rand', AED: 'UAE dirham',
};

const cache = new Map();
function formatter(currency, digits) {
  const key = `${currency}:${digits}`;
  if (!cache.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency, ...(digits != null ? { minimumFractionDigits: digits, maximumFractionDigits: digits } : {}) });
    } catch {
      f = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
    }
    cache.set(key, f);
  }
  return cache.get(key);
}

/**
 * $1,234.50. With { round: true } whole amounts drop the cents ($1,235),
 * for big headline figures where cents are noise.
 */
export function money(n, currency = 'USD', { round = false } = {}) {
  const v = Number.isFinite(n) ? n : 0;
  return formatter(currency, round ? 0 : undefined).format(round ? Math.round(v) : v);
}

/** The currency's symbol on its own, for the price box. */
export function currencySymbol(currency = 'USD') {
  return formatter(currency).formatToParts(0).find(p => p.type === 'currency')?.value || currency;
}
