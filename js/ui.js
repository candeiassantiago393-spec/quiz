/* Auxiliares de interface: ícones, notificações, folhas inferiores, formatação. */

import { state } from './store.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function el(tag, cls, html) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html != null) node.innerHTML = html;
  return node;
}

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Texto com quebras de linha convertidas em bloco de código monoespaçado. */
export function richText(s) {
  const safe = esc(s);
  if (!safe.includes('\n')) return safe;
  const [first, ...rest] = safe.split('\n');
  return `${first}<span class="q-code">${rest.join('\n')}</span>`;
}

/* ── Ícones de tema ───────────────────────────────────────── */
const STROKE = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  bolt: `<path d="M13 2.5 5.5 13.5h5l-1 8L18.5 10.5H13Z"/>`,
  cap: `<path d="M2.5 9 12 4.5 21.5 9 12 13.5Z"/><path d="M6.5 11.2v5.1c0 1.7 2.5 3.2 5.5 3.2s5.5-1.5 5.5-3.2v-5.1"/>`,
  sun: `<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>`,
  wave: `<path d="M2.5 12.5a13 13 0 0 1 19 0"/><path d="M5.8 16a9 9 0 0 1 12.4 0"/><path d="M9 19a5 5 0 0 1 6 0"/><circle cx="12" cy="21" r=".9" fill="currentColor"/>`,
  chip: `<rect x="7" y="7" width="10" height="10" rx="2.2"/><path d="M9.6 4v3M14.4 4v3M9.6 17v3M14.4 17v3M4 9.6h3M4 14.4h3M17 9.6h3M17 14.4h3"/>`,
  brain: `<circle cx="5" cy="7.5" r="1.7"/><circle cx="5" cy="16.5" r="1.7"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="7.5" r="1.7"/><circle cx="19" cy="16.5" r="1.7"/><path d="M6.6 8.5 10.3 11M6.6 15.5 10.3 13M13.7 11l3.7-2.5M13.7 13l3.7 2.5"/>`,
  plane: `<path d="M12 2.6c1.2 0 2 1.3 2 3v4.1l6.5 3.8v2.2L14 14v3.7l2.8 2v1.5L12 20l-4.8 1.2v-1.5l2.8-2V14l-6.5 1.7v-2.2L10 9.7V5.6c0-1.7.8-3 2-3Z"/>`,
  flask: `<path d="M8 3h8"/><path d="M9.5 3v4.6L4.8 17.9A1.8 1.8 0 0 0 6.4 20.5h11.2a1.8 1.8 0 0 0 1.6-2.6L14.5 7.6V3"/><path d="M7.2 14.3h9.6"/>`,
  drop: `<path d="M12 2.8c3.8 4.8 6 7.7 6 10.6a6 6 0 0 1-12 0c0-2.9 2.2-5.8 6-10.6Z"/>`,
  code: `<path d="M8.5 6.5 3 12l5.5 5.5M15.5 6.5 21 12l-5.5 5.5M13.4 4.3l-2.8 15.4"/>`,
  factory: `<path d="M3.5 20.5V12.5l5.5 3.5v-3.5l5.5 3.5v-3.5l5.5 3.5v4.5Z"/><path d="M3.5 12.5V8.3h3.1v2.6"/><path d="M8 20.5v-2.6M13 20.5v-2.6M18 20.5v-2.6"/>`
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" ${STROKE} aria-hidden="true">${ICONS[name] || ICONS.bolt}</svg>`;
}

export const STAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.4l2.7 5.5 6 .9-4.3 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.3 9.8l6-.9Z"/></svg>`;

/* ── Notificações ─────────────────────────────────────────── */
const stack = () => document.getElementById('toastStack');

export function toast(msg, opts = {}) {
  const host = stack();
  if (!host) return;
  const node = el('div', `toast${opts.kind ? ' ' + opts.kind : ''}`, msg);
  host.appendChild(node);
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 260);
  }, opts.ms || 2400);
}

export function buzz(pattern = 12) {
  if (state.prefs.haptics === false) return;
  try { navigator.vibrate?.(pattern); } catch {}
}

/* ── Folhas inferiores ────────────────────────────────────── */
let openSheet = null;

export function sheet(id) {
  closeSheet();
  const node = document.getElementById(id);
  const back = document.getElementById('sheetBackdrop');
  if (!node) return;
  node.hidden = false;
  back.hidden = false;
  openSheet = node;
}

export function closeSheet() {
  if (openSheet) openSheet.hidden = true;
  const back = document.getElementById('sheetBackdrop');
  if (back) back.hidden = true;
  openSheet = null;
}

export function wireSheets() {
  document.getElementById('sheetBackdrop')?.addEventListener('click', closeSheet);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close-sheet]')) closeSheet();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
}

/* ── Formatação ───────────────────────────────────────────── */
export const pct = (c, a) => (a > 0 ? Math.round((c / a) * 100) : 0);
export const pctLabel = (c, a) => (a > 0 ? `${pct(c, a)}%` : '—');

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export function setAccent(hex) {
  document.documentElement.style.setProperty('--accent', hex || '#22d3ee');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#0b1016');
}
