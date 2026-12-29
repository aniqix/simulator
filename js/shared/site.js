// Shared page chrome: navigation, theme, footer, toasts and small DOM helpers.
import { icon } from './icons.js';

const REPO = 'https://github.com/aniqix/simulator';
const AUTHOR = 'https://aniqix.github.io/';

// five destinations; one with several pages shows them as tabs at the top
const NAV = [
  { label: 'Breadboard', icon: 'board', pages: [{ href: 'bench.html', label: 'Breadboard', key: 'analog' }] },
  { label: 'Digital', icon: 'digital', pages: [
    { href: 'digital.html', label: 'Breadboard', key: 'digital' },
    { href: 'fpga.html', label: 'FPGA board', key: 'fpga' },
  ] },
  { label: 'Schematic', icon: 'schematic', pages: [{ href: 'sandbox.html', label: 'Schematic', key: 'sandbox' }] },
  { label: 'Tools', icon: 'tools', pages: [
    { href: 'toolkit.html', label: 'Calculators', key: 'toolkit' },
    { href: 'kmap.html', label: 'K-map', key: 'kmap' },
    { href: 'netlist.html', label: 'PSpice netlist', key: 'netlist' },
  ] },
  { label: 'Theory', icon: 'reference', pages: [
    { href: 'theory.html', label: 'Topics', key: 'theory' },
    { href: 'hardware.html', label: 'Transformer and DC machines', key: 'hardware' },
    { href: 'breadboard.html', label: 'Breadboard basics', key: 'breadboard' },
    { href: 'revision.html', label: 'Revision sheet', key: 'revision' },
  ] },
];

// a jumper wire over a row of breadboard holes
const LOGO = `
<svg viewBox="0 0 40 40" aria-hidden="true">
  <rect width="40" height="40" rx="12" fill="var(--primary)"/>
  <circle cx="20" cy="28" r="2.4" fill="var(--on-primary)" opacity=".5"/>
  <path d="M11 28V20a9 9 0 0 1 18 0v8" fill="none" stroke="var(--on-primary)" stroke-width="3.4" stroke-linecap="round"/>
</svg>`;

export function mountChrome(active) {
  const here = NAV.find(n => n.pages.some(p => p.key === active));
  const home = active === 'home'; // its cards are the menu, so the bar would only repeat them
  document.body.classList.toggle('home', home);
  const bar = document.createElement('header');
  bar.className = 'rail';
  bar.innerHTML = `
    <a class="rail__brand" href="index.html">${LOGO}<span>Simulator</span></a>
    ${home ? '' : `<nav class="rail__nav" aria-label="Main">${NAV.map(n => `<a href="${n.pages[0].href}"${n === here ? ' aria-current="page"' : ''}><span class="rail__icon">${icon(n === here ? n.icon + 'On' : n.icon)}</span>${n.label}</a>`).join('')}</nav>`}
    <button class="icon-btn" id="themeBtn" type="button"></button>`;
  document.body.prepend(bar);

  if (here?.pages.length > 1) {
    const sub = document.createElement('nav');
    sub.className = 'subnav';
    sub.setAttribute('aria-label', here.label);
    sub.innerHTML = here.pages.map(p => `<a href="${p.href}"${p.key === active ? ' aria-current="page"' : ''}>${p.label}</a>`).join('');
    bar.after(sub);
    sub.scrollLeft = sub.querySelector('[aria-current]').offsetLeft - 16;
  }

  const btn = bar.querySelector('#themeBtn');
  const paint = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.innerHTML = icon(dark ? 'light' : 'dark');
    btn.title = dark ? 'Light theme' : 'Dark theme';
    btn.setAttribute('aria-label', btn.title);
    // the phone's status bar takes the colour of the bar below it
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--surface-low').trim();
  };
  paint();
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('bn-theme', next);
    paint();
    document.dispatchEvent(new CustomEvent('themechange'));
  });

  const host = document.createElement('div');
  host.className = 'toast-host';
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  document.body.append(host);
}

export function mountFooter() {
  const f = document.createElement('footer');
  f.className = 'footer';
  f.innerHTML = `
    <div class="wrap">
      <span>Created by <a href="${AUTHOR}">Anik</a></span>
      <nav aria-label="Footer">
        <a href="about.html">About</a>
        <a href="${REPO}">Source code</a>
      </nav>
    </div>`;
  document.body.append(f);
}

export function toast(msg, kind = '') {
  const host = document.querySelector('.toast-host');
  if (!host) return;
  const t = document.createElement('div');
  t.className = 'toast' + (kind ? ' toast--' + kind : '');
  t.textContent = msg;
  host.append(t);
  setTimeout(() => t.remove(), 3400);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}

export const SVGNS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  return n;
}

// Parse engineering values: 4.7k, 10u, 2M2, 100n, 1meg, 0.5m
export function parseSI(str) {
  if (typeof str === 'number') return str;
  const femto = String(str).trim().match(/^([\d.]+(?:e[-+]?\d+)?)\s*fF?$/); if (femto) return +femto[1] * 1e-15;
  const s = String(str).trim().replace(/Ω|ohm|F|H|V|A|Hz|s$/gi, '').trim();
  const m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\s*(meg|[pnuµmkKMG])?(\d*)$/);
  if (!m) return NaN;
  const mult = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, G: 1e9 };
  if (!m[2]) return m[3] ? NaN : parseFloat(m[1]);
  const base = m[3] && !m[1].includes('.') ? parseFloat(m[1] + '.' + m[3]) : parseFloat(m[1]);
  return base * mult[m[2]];
}

export function fmtSI(v, unit = '', digits = 3) {
  if (v == null || !isFinite(v)) return '—';
  if (Math.abs(v) < 1e-12) return '0 ' + unit;
  const a = Math.abs(v);
  const steps = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  for (const [f, p] of steps) {
    if (a >= f * 0.9995) return +(v / f).toPrecision(digits) + ' ' + p + unit;
  }
  return v.toExponential(2) + ' ' + unit;
}

// A slider with its value beside it and a box to type an exact one.
export function slider(label, value, min, max, step, fmt, onInput, log) {
  const out = el('output', { class: 'ins-val' }, fmt(value));
  const tiny = (v) => { const [f, u] = v >= 1e-9 ? [1e-9, 'n'] : v >= 1e-12 ? [1e-12, 'p'] : [1e-15, 'f']; return +(v / f).toPrecision(4) + u; };
  const str = (v) => (v > 1e7 ? v.toExponential().replace('+', '') : v > 0 && v < 1e-6 ? tiny(v) : String(v)), toPos = (v) => (log ? Math.log10(v) : v), fromPos = (p) => (log ? 10 ** p : p);
  const r = el('input', { type: 'range', min: toPos(min), max: toPos(max), step: log ? 0.01 : step, value: toPos(value), 'aria-label': label });
  const box = el('input', { class: 'input mono ins-box', value: str(+value.toPrecision(4)), 'aria-label': label + ' value' });
  r.addEventListener('input', () => { let v = fromPos(+r.value); if (!log) v = Math.round(v / step) * step; v = +v.toPrecision(4); out.textContent = fmt(v); box.value = str(v); onInput(v); });
  box.addEventListener('change', () => { const v = parseSI(box.value); if (isFinite(v)) { const c = Math.max(min, Math.min(max, v)); r.value = toPos(c); out.textContent = fmt(c); onInput(c); } });
  return el('div', { class: 'ins-row' }, el('div', { class: 'ins-top' }, el('span', {}, label), out), el('div', { class: 'ins-ctl' }, r, box));
}

// Offline support: store the app on this device after the first visit.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
