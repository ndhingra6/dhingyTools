// The kinds of things that expire, with a sensible reminder lead time and
// how often each one usually renews. Only labels and dates are kept for
// any of them: never ID, licence, plate, policy or member numbers.

export const GROUPS = {
  id: { label: 'IDs and travel', emoji: '🛂' },
  car: { label: 'Car', emoji: '🚗' },
  insurance: { label: 'Insurance', emoji: '🛡️' },
  membership: { label: 'Memberships', emoji: '🎟️' },
  other: { label: 'Other', emoji: '📄' },
};

/**
 * lead: days before the expiry date to start renewing.
 * every/unit: how often it usually renews (0 = it varies), used only to
 * suggest the next expiry date when you mark it renewed.
 */
export const KINDS = [
  { key: 'passport', label: 'Passport', group: 'id', emoji: '🛂', lead: 270, every: 10, unit: 'year',
    tip: 'Many countries turn travellers away with under 6 months left on a passport, so start about 9 months ahead. Routine renewals can take several weeks.' },
  { key: 'license', label: 'Driver’s license', group: 'id', emoji: '🪪', lead: 60, every: 0, unit: 'year',
    tip: 'Many states let you renew online or book a branch visit a few months early.' },
  { key: 'state-id', label: 'State ID', group: 'id', emoji: '🪪', lead: 60, every: 0, unit: 'year',
    tip: 'Renew early if you’ll need it to fly or for a REAL ID check.' },
  { key: 'global-entry', label: 'Global Entry', group: 'id', emoji: '✈️', lead: 180, every: 5, unit: 'year',
    tip: 'You can apply to renew up to a year before it ends.' },
  { key: 'tsa-precheck', label: 'TSA PreCheck', group: 'id', emoji: '✈️', lead: 180, every: 5, unit: 'year',
    tip: 'You can renew up to 6 months before it ends, often online.' },
  { key: 'registration', label: 'Car registration', group: 'car', emoji: '🚗', lead: 30, every: 1, unit: 'year',
    tip: 'The renewal notice usually comes by mail or email a month or two ahead.' },
  { key: 'car-insurance', label: 'Car insurance', group: 'insurance', emoji: '🛡️', lead: 30, every: 6, unit: 'month',
    tip: 'A good time to compare quotes before it renews by itself.' },
  { key: 'home-insurance', label: 'Home insurance', group: 'insurance', emoji: '🏠', lead: 30, every: 1, unit: 'year',
    tip: 'Check the cover still fits your home before it renews.' },
  { key: 'renters-insurance', label: 'Renters insurance', group: 'insurance', emoji: '🏠', lead: 30, every: 1, unit: 'year', tip: '' },
  { key: 'other-insurance', label: 'Insurance', group: 'insurance', emoji: '🛡️', lead: 30, every: 1, unit: 'year', tip: '' },
  { key: 'costco', label: 'Costco membership', group: 'membership', emoji: '🛒', lead: 14, every: 1, unit: 'year', tip: '' },
  { key: 'sams', label: 'Sam’s Club membership', group: 'membership', emoji: '🛒', lead: 14, every: 1, unit: 'year', tip: '' },
  { key: 'membership', label: 'Membership', group: 'membership', emoji: '🎟️', lead: 14, every: 1, unit: 'year', tip: '' },
  { key: 'other', label: 'Something else', group: 'other', emoji: '📄', lead: 30, every: 0, unit: 'year', tip: '' },
];

export const kindOf = key => KINDS.find(k => k.key === key) || KINDS.at(-1);

/** Lead times to pick from, in days. */
export const LEADS = [[0, 'On the day'], [7, '1 week before'], [14, '2 weeks before'], [30, '1 month before'], [60, '2 months before'],
  [90, '3 months before'], [180, '6 months before'], [270, '9 months before'], [365, '1 year before']];
