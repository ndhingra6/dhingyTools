// Line icons (24×24, drawn with currentColor). Static markup only.
const P = {
  gift: '<rect x="3.5" y="8.5" width="17" height="12" rx="1.8"/><path d="M3.5 12.5h17M12 8.5v12"/><path d="M12 8.5C10.6 5.6 7 4.6 6.6 6.6 6.2 8.4 9.4 8.5 12 8.5zm0 0c1.4-2.9 5-3.9 5.4-1.9.4 1.8-2.8 1.9-5.4 1.9z"/>',
  bow: '<path d="M12 10.5C9.2 5.6 4.2 5.3 4.2 8.4s4.9 3 7.8 2.1zm0 0c2.8-4.9 7.8-5.2 7.8-2.1s-4.9 3-7.8 2.1z"/><path d="M12 10.5 9 19.5M12 10.5l3 9"/><circle cx="12" cy="10.5" r="1.3"/>',
  tree: '<path d="M12 2.8 7.2 9h3L5.8 14.8h3.4L5 20h14l-4.2-5.2h3.4L13.8 9h3z"/><path d="M12 20v2.4"/>',
  candles: '<path d="M12 7v10M7.5 9.5v4.2a4.5 4.5 0 0 0 9 0V9.5M4.5 9.5v4.2a7.5 7.5 0 0 0 15 0V9.5M8.5 21h7M12 17v4"/><path d="M12 2.6c.9 1 .9 2.2 0 2.9-.9-.7-.9-1.9 0-2.9z"/>',
  lamp: '<path d="M3 13.5h18c-1.1 3.9-5 6-9 6s-7.9-2.1-9-6z"/><path d="M12 4.2c1.7 2 2 3.7 0 5.6-2-1.9-1.7-3.6 0-5.6z"/>',
  moon: '<path d="M15.2 3.6a8.5 8.5 0 1 0 5.4 12.9 7 7 0 0 1-5.4-12.9z"/><path d="m18 6.3.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z"/>',
  lantern: '<path d="M12 2v2.2M9.2 4.2h5.6M8.2 7h7.6l1.2 2v7l-1.2 2H8.2L7 16V9z"/><path d="M7 12.5h10M10 18v2h4v-2M12 20v2"/>',
  star: '<path d="m12 3.2 2.6 5.5 6 .8-4.4 4.1 1.1 6L12 16.7l-5.3 2.9 1.1-6-4.4-4.1 6-.8z"/>',
  heart: '<path d="M12 20s-7.6-4.6-7.6-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.6 2.5C19.6 15.4 12 20 12 20z"/>',
  flower: '<circle cx="12" cy="6.3" r="2.4"/><circle cx="15.2" cy="9.3" r="2.4"/><circle cx="12" cy="12.3" r="2.4"/><circle cx="8.8" cy="9.3" r="2.4"/><path d="M12 14.7V22M12 18.6c-1.9 0-3.4-1-4-2.6M12 20c1.9 0 3.4-1 4-2.6"/>',
  tie: '<path d="M9.4 3h5.2l-1.1 3.2h-3z"/><path d="M10.5 6.2 8 16.2l4 4.8 4-4.8-2.5-10"/>',
  cake: '<path d="M4 21h16M5.2 21v-7a2 2 0 0 1 2-2h9.6a2 2 0 0 1 2 2v7"/><path d="M5.2 16.2c1.5 1.3 3.1 1.3 4.6 0s3-1.3 4.5 0 3 1.3 4.5 0"/><path d="M12 12V8.2M12 6c.9-.8.9-1.9 0-2.9-.9 1-.9 2.1 0 2.9z"/>',
  rings: '<circle cx="9" cy="14.5" r="5.2"/><circle cx="15" cy="14.5" r="5.2"/><path d="m7.8 4.8 1.4-1.8h5.6l1.4 1.8L12 8.2z"/>',
  cap: '<path d="M2 9.2 12 4.4l10 4.8-10 4.8z"/><path d="M6 11.2v4.9c3.2 2.5 8.8 2.5 12 0v-4.9M22 9.2v5.6"/>',
  house: '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.2 9.6V20h13.6V9.6M10 20v-5.6h4V20"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c0-4.2 3.4-6.8 7.5-6.8s7.5 2.6 7.5 6.8"/>',
  users: '<circle cx="9" cy="8.2" r="3.4"/><path d="M2.6 20c0-3.6 2.9-6 6.4-6s6.4 2.4 6.4 6"/><path d="M15.6 4.9a3.4 3.4 0 0 1 0 6.6M17.8 14.4c2.1.7 3.6 2.6 3.6 5.6"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.8"/><path d="m20 20-4.2-4.2"/>',
  external: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  edit: '<path d="M4 20h4L19.2 8.8l-4-4L4 16z"/><path d="m13.6 6.4 4 4"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.2 7l1 13h9.6l1-13"/>',
  sliders: '<path d="M4 6.5h9.5M18.5 6.5H20M4 12h3.5M12.5 12H20M4 17.5h11.5"/><circle cx="16" cy="6.5" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="18" cy="17.5" r="2.2"/>',
  sparkle: '<path d="M11 3.5c.6 4.1 2.7 6.2 6.8 6.8-4.1.6-6.2 2.7-6.8 6.8-.6-4.1-2.7-6.2-6.8-6.8 4.1-.6 6.2-2.7 6.8-6.8z"/><path d="M18.5 15.2c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  truck: '<path d="M2.8 6.5h11v9.8h-11z"/><path d="M13.8 9.5h3.9l3.5 3.6v3.2h-7.4"/><circle cx="7" cy="17.6" r="1.7"/><circle cx="17" cy="17.6" r="1.7"/>',
  bag: '<path d="M5 8h14l-1.1 12.5H6.1z"/><path d="M9 10.5V6.8a3 3 0 0 1 6 0v3.7"/>',
  note: '<path d="M6 3.5h12v17H6z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  wallet: '<path d="M4 7.5h14.5a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/><path d="M4 7.5 15.5 4v3.5M16 13.8h.01"/>',
  ribbon: '<path d="M4 4h16v16H4z"/><path d="M12 4v16M4 12h16"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `ico${cls ? ` ${cls}` : ''}`;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.gift}</svg>`;
  return span;
}
