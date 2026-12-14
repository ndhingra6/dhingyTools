// Line icons on a 24px grid. icon(name) returns a <span class="ico"> with an
// inline SVG; the markup is fixed here, never built from user text.
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6 10v9h12v-9"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1"/><circle cx="4.8" cy="12" r="1"/><circle cx="4.8" cy="17.5" r="1"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  calendarPlus: '<path d="M20.5 12V7.5A2.5 2.5 0 0 0 18 5H6a2.5 2.5 0 0 0-2.5 2.5V18A2.5 2.5 0 0 0 6 20.5h6"/><path d="M3.5 10h17M8 3v4M16 3v4M18 15v6M15 18h6"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.3 1.8M4.5 5.5l3-2.2M19.5 5.5l-3-2.2"/>',
  external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.8"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  repeat: '<path d="M17 4.5 20 7.5l-3 3"/><path d="M4 12v-1a3.5 3.5 0 0 1 3.5-3.5H20M7 19.5 4 16.5l3-3"/><path d="M20 12v1a3.5 3.5 0 0 1-3.5 3.5H4"/>',
  left: '<path d="M14.5 6 8.5 12l6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>',
  edit: '<path d="M4.5 19.5 5.3 15.8 15.7 5.4a1.9 1.9 0 0 1 2.8 0l.1.1a1.9 1.9 0 0 1 0 2.8L8.2 18.7z"/><path d="M14 7.2l2.8 2.8"/>',
  ban: '<circle cx="12" cy="12" r="8"/><path d="M6.4 6.4l11.2 11.2"/>',
  piggy: '<path d="M5 11.5a6.5 5.5 0 0 1 12.2-2.4L20 8v4l-1.6.9A6.6 6.6 0 0 1 16 16.3V19h-2.5v-1.6a8 8 0 0 1-3 0V19H8v-2.7a5.3 5.3 0 0 1-3-4.8z"/><path d="M15.5 11v.1M9.5 7.5h3"/>',
  undo: '<path d="M9 7.5 5 11.5l4 4"/><path d="M5 11.5h9.5a4.5 4.5 0 0 1 0 9H12"/>',
  sparkle: '<path d="M12 3.5c.6 4.3 2.5 6.4 7 7-4.5.6-6.4 2.7-7 7-.6-4.3-2.5-6.4-7-7 4.5-.6 6.4-2.7 7-7z"/>',
  tag: '<path d="M4 4.5h7l8.5 8.5-7 7L4 11.5z"/><circle cx="8" cy="8.5" r="1.2"/>',
  flag: '<path d="M6 21V4.5M6 4.5h11l-2 4 2 4H6"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `ico ${cls}`.trim();
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return span;
}
