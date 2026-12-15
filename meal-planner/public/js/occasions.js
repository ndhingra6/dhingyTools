// Birthdays and occasions from Gift Planner, shown on the week plan so you can
// plan the dinner. Read-only: this never changes Gift Planner's data. It is
// loaded with import() by app.js, so Meal Planner still works if Gift Planner
// isn't next to it (for example when served on its own with npm run serve).
import { normalizeState, upcoming } from '../../../gift-planner/public/js/store.js';
import { fromISO } from './dates.js';

export const GIFT_KEY = 'gift-planner:v1';
export const GIFT_URL = '../../gift-planner/public/';

const EMOJI = {
  christmas: '🎄', hanukkah: '🕎', diwali: '🪔', eid: '🌙', 'lunar-new-year': '🏮', 'new-year': '🎆',
  valentines: '💝', 'mothers-day': '💐', 'fathers-day': '👔', birthday: '🎂', anniversary: '💍',
  wedding: '💍', graduation: '🎓', baby: '🍼', housewarming: '🏠', other: '🎁',
};

/** Gift Planner's saved data, or null when there is none (or it can't be read). */
export function readGifts(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(GIFT_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/**
 * Occasions and birthdays on each of `days` dates from `start`, as
 * { 'YYYY-MM-DD': [{ kind, emoji, label, title, href }] }.
 */
export function occasionsByDate(gifts, start, days = 7) {
  const out = {};
  if (!gifts) return out;
  for (const u of upcoming(gifts, { now: fromISO(start), within: days - 1 })) {
    let item;
    if (u.kind === 'occasion') {
      const o = u.occasion;
      const who = o.recipients.map(r => gifts.people.find(p => p.id === r.personId)?.name).filter(Boolean);
      item = {
        kind: 'occasion', emoji: EMOJI[o.type] || EMOJI.other, label: o.name,
        title: who.length ? `${o.name}, with ${who.join(', ')}. Open in Gift Planner` : `${o.name}. Open in Gift Planner`,
        href: `${GIFT_URL}#/occasion/${encodeURIComponent(o.id)}`,
      };
    } else {
      const p = u.person;
      const label = `${p.name}’s birthday`;
      item = { kind: 'birthday', emoji: EMOJI.birthday, label, title: `${label}. Open in Gift Planner`, href: `${GIFT_URL}#/person/${encodeURIComponent(p.id)}` };
    }
    (out[u.date] ||= []).push(item);
  }
  return out;
}
