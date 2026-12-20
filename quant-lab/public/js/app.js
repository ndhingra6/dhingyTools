// Quant Lab: routing between the four pages, settings, and saving.
import { load, save, reset } from './store.js';
import { h, clear, seg, toast } from './ui.js';
import { PALETTES, getPref, setPref } from './theme.js';
import { renderPricer } from './view-pricer.js';
import { renderBuilder } from './view-builder.js';
import { renderBacktest } from './view-backtest.js';
import { renderHedge } from './view-hedge.js';

const ROUTES = {
  '': { tab: 'pricer', title: 'Option pricer', render: renderPricer },
  strategy: { tab: 'builder', title: 'Strategy builder', render: renderBuilder },
  backtest: { tab: 'backtest', title: 'Backtest', render: renderBacktest },
  hedge: { tab: 'hedge', title: 'Delta hedging', render: renderHedge },
};

let state = load();
const ctx = {
  get state() { return state; },
  save(now = false) {
    if (!save(state, localStorage, now) && now) toast('Couldn’t save: this browser’s storage is full or turned off.');
  },
  toast,
};

function route() {
  const key = location.hash.replace(/^#\/?/, '').split('?')[0];
  const r = ROUTES[key] || ROUTES[''];
  const main = document.getElementById('view');
  clear(main);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === r.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = r.title === 'Option pricer' ? 'Quant Lab' : `${r.title} · Quant Lab`;
  r.render(main, ctx);
}

function openSettings() {
  const dlg = document.getElementById('settings');
  const body = clear(document.getElementById('settings-body'));
  body.append(
    h('div', { class: 'set' },
      h('h3', {}, 'Appearance'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Light or dark'),
        seg({ label: 'Light or dark', options: [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], get: () => getPref('mode'), set: v => setPref('mode', v) })),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Color'),
        h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Color' },
          Object.entries(PALETTES).map(([id, p]) => {
            const b = h('button', {
              type: 'button', class: 'swatch', role: 'radio', title: p.label, 'aria-label': p.label,
              'aria-checked': getPref('palette') === id ? 'true' : 'false',
              style: { '--c': `linear-gradient(135deg, ${p.swatch[0]} 50%, ${p.swatch[1]} 50%)` },
              on: {
                click: () => {
                  setPref('palette', id);
                  for (const s of b.parentElement.children) s.setAttribute('aria-checked', s === b ? 'true' : 'false');
                },
              },
            });
            return b;
          })))),
    h('div', { class: 'set' },
      h('h3', {}, 'Start over'),
      h('p', { class: 'muted small' }, 'Puts every input back to its starting value and forgets your strategy legs and any price file you loaded.'),
      h('div', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'btn danger-text',
          on: {
            click: () => {
              if (!confirm('Reset every page of Quant Lab to its starting values?')) return;
              reset();
              state = load();
              dlg.close();
              route();
              toast('Everything is back to its starting values.');
            },
          },
        }, 'Reset everything'))),
  );
  dlg.showModal();
}

document.getElementById('settings-btn').addEventListener('click', openSettings);
document.getElementById('settings').addEventListener('click', e => {
  if (e.target.closest('[data-close]') || e.target === e.currentTarget) e.currentTarget.close();
});
addEventListener('hashchange', () => { route(); document.getElementById('view').focus({ preventScroll: true }); scrollTo(0, 0); });
addEventListener('pagehide', () => ctx.save(true));
route();
