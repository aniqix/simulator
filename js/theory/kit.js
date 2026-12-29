// Shared pieces for the theory pictures: a plot, a legend, a clock, a table of worked numbers.
import { el, svg, fmtSI, slider } from '../shared/site.js';
import { icon } from '../shared/icons.js';
import { niceTicks } from '../analog/plot.js';
import { body } from '../analog/schematic.js';

let ids = 0;
export const fix = (v, d = 2) => (+v.toFixed(d) + 0).toFixed(d).replace('-', '−'), num = (v, d = 3) => String(+v.toPrecision(d)).replace('-', '−');
export const V = (v, d = 2) => fix(v, d) + ' V', ohm = (v) => fmtSI(v, 'Ω');
const minus = (v) => String(v).replace('-', '−');

/** One choice out of a few. options: [[value, text]] */
export function seg(options, value, onPick, label) {
  const box = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  box.append(...options.map(([v, text]) => el('button', {
    type: 'button', 'aria-pressed': String(v === value),
    onclick: (e) => { for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); onPick(v); },
  }, text)));
  return box;
}

export const check = (text, value, onChange) => el('label', { class: 'sw-tog' }, el('input', { type: 'checkbox', checked: value, onchange: (e) => onChange(e.target.checked) }), text);

/** items: [[class of the line, text]] */
export const legend = (items) => el('div', { class: 'th-legend' }, ...items.map(([c, t]) => el('span', {}, el('i', { class: c }), t)));

/** Worked numbers. rows: [[quantity, formula, value]], quantity and formula may hold <sub>. */
export const worked = (rows) => el('table', { class: 'table th-table' }, el('tbody', {}, ...rows.map(([q, f, v]) => el('tr', {}, el('th', { scope: 'row', html: q }), el('td', { html: f }), el('td', { class: 'mono' }, v)))));

/** A plain table. Cells may hold markup. */
export const sheet = (head, rows) => el('div', { class: 'th-scroll' }, el('table', { class: 'table th-sheet' }, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { scope: 'col', html: String(h) })))), el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(c => el('td', { class: 'mono', html: String(c) })))))));

/** The frame every topic uses: picture on the left, controls on the right, numbers below. */
export function layout(host, { top, controls, more = [] }) {
  const say = el('p', { class: 'th-say', 'aria-live': 'polite' }), head = el('div', { class: 'th-head' }), box = el('div', { class: 'th-box' });
  const side = el('div', { class: 'th-side' }, ...controls);
  host.append(el('div', { class: 'th' }, ...(top ? [el('div', { class: 'th-top' }, top)] : []), el('figure', { class: 'th-fig' }, head, box), side, say, el('div', { class: 'th-more' }, ...more)));
  return { say, head, box, side };
}

/** Redraw when the box changes width. A picture too tall for the screen does not stay in view on a phone. */
export function autosize(box, draw) {
  let w = 0;
  new ResizeObserver(() => { if (!box.isConnected) return; box.parentNode.classList.toggle('tall', box.parentNode.offsetHeight > innerHeight * 0.55); if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; draw(); } }).observe(box);
}

/** Axes, a hairline grid and a clipped layer to draw in. */
export function plot(W, H, { x: [x0, x1], y: [y0, y1], xLabel = '', yLabel = '', m, xTicks, yTicks, xFmt = minus, yFmt = minus, label }) {
  m = { l: 44, r: 16, t: 24, b: 40, ...m };
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'th-svg', role: 'img', 'aria-label': label }), id = 'th' + ids++;
  const X = (v) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const add = (tag, a, into = root) => { const n = svg(tag, a); into.append(n); return n; };
  const text = (x, y, str, cls = 'th-t', anchor = 'start', into = root) => { const n = add('text', { x, y, class: cls, 'text-anchor': anchor }, into); n.textContent = str; return n; };
  for (const v of xTicks || niceTicks(x0, x1, Math.max(3, Math.round((W - m.l - m.r) / 80)))) { add('line', { x1: X(v), x2: X(v), y1: m.t, y2: H - m.b, class: v === 0 ? 'th-axis' : 'th-grid' }); text(X(v), H - m.b + 16, xFmt(v), 'th-n', 'middle'); }
  for (const v of yTicks || niceTicks(y0, y1, Math.max(3, Math.round((H - m.t - m.b) / 56)))) { add('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? 'th-axis' : 'th-grid' }); text(m.l - 8, Y(v) + 4, yFmt(v), 'th-n', 'end'); }
  text((m.l + W - m.r) / 2, H - m.b + 33, xLabel, 'th-l', 'middle'); text(m.l, m.t - 10, yLabel, 'th-l');
  add('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b }, add('clipPath', { id }));
  const g = add('g', { 'clip-path': `url(#${id})` });
  const d = (pts) => pts.map(([a, b], i) => (i ? 'L' : 'M') + X(a).toFixed(1) + ',' + Y(b).toFixed(1)).join(' ');
  const line = (pts, cls, into = g) => add('path', { d: d(pts), class: cls }, into);
  /** Path strings for a picture that moves: samples with a ring on top, and an arrow from one point to another. */
  const stem = (pts) => pts.map(([a, b]) => `M${X(a).toFixed(1)},${Y(0).toFixed(1)} V${Y(b).toFixed(1)} m-3,0 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0`).join(' ');
  const vec = ([a, b], [c, e]) => {
    const x = X(c), y = Y(e), t = Math.atan2(y - Y(b), x - X(a)), h = Math.min(9, Math.hypot(x - X(a), y - Y(b)) / 2), end = (s) => `${(x - h * Math.cos(t + s)).toFixed(1)},${(y - h * Math.sin(t + s)).toFixed(1)}`;
    return `M${X(a).toFixed(1)},${Y(b).toFixed(1)} L${x.toFixed(1)},${y.toFixed(1)} M${end(0.45)} L${x.toFixed(1)},${y.toFixed(1)} L${end(-0.45)}`;
  };
  /** The values under a pointer event. */
  const at = (e) => { const r = root.getBoundingClientRect(); return [x0 + (e.clientX - r.left - m.l) / (W - m.l - m.r) * (x1 - x0), y0 + (H - m.b - e.clientY + r.top) / (H - m.t - m.b) * (y1 - y0)]; };
  /** Values under the pointer. read(x) gives the lines of the tip, or null. */
  const hover = (read) => {
    const hair = add('line', { y1: m.t, y2: H - m.b, class: 'th-hair', visibility: 'hidden' }), tip = el('div', { class: 'th-tip', hidden: true });
    root.addEventListener('pointermove', (e) => {
      const r = root.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, v = x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0), lines = v >= x0 && v <= x1 && py > m.t && py < H - m.b ? read(v) : null;
      hair.setAttribute('visibility', lines ? 'visible' : 'hidden'); tip.hidden = !lines; if (!lines) return;
      if (!tip.isConnected) root.after(tip);
      hair.setAttribute('x1', px); hair.setAttribute('x2', px);
      tip.replaceChildren(...lines.map(l => el('div', {}, l))); tip.style.left = (px > W / 2 ? px - 12 - tip.offsetWidth : px + 12) + 'px'; tip.style.top = r.top - root.parentNode.getBoundingClientRect().top + m.t + 8 + 'px';
    });
    root.addEventListener('pointerleave', () => { hair.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  };
  return { root, X, Y, W, H, m, g, add, text, line, hover, d, stem, vec, at };
}

/** Puts plots into the picture, one under the other. */
export const panes = (box, ...plots) => box.replaceChildren(...plots.map(p => el('div', { class: 'th-pane' }, p.root)));
/** Two plots beside each other, for panes(). */
export const pair = (...plots) => ({ root: el('div', { class: 'th-pair' }, ...plots.map(p => el('div', { class: 'th-pane' }, p.root))) });

/** Arrow keys move between the drawn cells of a grid, Enter and Space use the one in focus. */
export function gridKeys(e, box, row, col, act) {
  const go = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
  if (go) box.querySelector(`[data-at="${row + go[0]}.${col + go[1]}"]`)?.focus(); else if (e.key === ' ' || e.key === 'Enter') act(); else return;
  e.preventDefault();
}

/** Makes a drawn input wave clickable, and reachable with Tab and the arrow keys. span(k) gives the start and end of part k. */
export function inputWave(p, box, { row, y, h, name, values, span, toggle }) {
  values.forEach((v, k) => {
    const [a, b] = span(k), at = `${row}.${k}`, cell = p.add('rect', { x: p.X(a), y: p.Y(y) + 1, width: p.X(b) - p.X(a), height: h - 2, class: 'th-cell', role: 'button', tabindex: k ? -1 : 0, 'data-at': at, 'aria-label': `${name}, part ${k + 1} of ${values.length}: ${v}` });
    cell.addEventListener('click', () => toggle(values, k, at));
    cell.addEventListener('keydown', (e) => gridKeys(e, box, row, k, () => toggle(values, k, at)));
  });
}

/** A clock for a moving picture, with its pause button. It rests while the picture is out of sight. */
export function player(box, frame) {
  let on = !matchMedia('(prefers-reduced-motion: reduce)').matches, t = 0, last = 0;
  const btn = el('button', { class: 'icon-btn', type: 'button', onclick: () => { on = !on; paint(); } });
  const paint = () => { btn.innerHTML = icon(on ? 'pause' : 'play'); btn.title = on ? 'Pause' : 'Play'; btn.setAttribute('aria-label', btn.title); };
  const tick = (now) => { if (on && box.offsetParent) { t += Math.min(0.1, (now - last) / 1000); frame(t); } last = now; requestAnimationFrame(tick); };
  paint(); requestAnimationFrame(tick);
  return Object.assign(btn, { stop: () => { on = false; paint(); }, start: () => { on = true; paint(); } });
}

/** Moves a slider from the program, without calling its function. */
export function setRow(row, v, text) { const box = row.querySelector('.ins-box'); row.querySelector('[type=range]').value = v; row.querySelector('output').textContent = text; if (document.activeElement !== box) box.value = +v.toPrecision(3); }

/** A slider that moves by itself until it is touched. show(value, touched) redraws what follows it. */
export function runner(ui, label, [lo, hi, step], start, fmt, speed, show) {
  let v = start, last = 0;
  const live = (how) => ui.say.setAttribute('aria-live', how); // a text that changes all the time is not read aloud
  const row = slider(label, start, lo, hi, step, fmt, (x) => { btn.stop(); live('polite'); v = x; show(v, true); });
  const paint = () => setRow(row, step === 1 ? Math.floor(v) : v, fmt(v));
  const btn = player(ui.box, (t) => { v += (t - last) * speed; last = t; if (v > hi) v = lo; live('off'); paint(); show(v); });
  ui.side.prepend(row);
  return { btn, get v() { return v; }, set v(x) { v = x; paint(); } };
}

/** A button that opens a circuit on the Schematic page. */
export const openSchematic = (get) => el('button', { class: 'btn btn--tonal', type: 'button', onclick: () => { location.href = 'sandbox.html#c=' + btoa(JSON.stringify(get()).replace(/[^\0-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))).replace(/=+$/, ''); } }, 'Open in Schematic');

/** A drawing 500 wide with a few helpers. Wires and resistors look as in Schematic. */
export function board(H, label) {
  const root = svg('svg', { viewBox: `0 0 500 ${H}`, class: 'schem th-ckt', role: 'img', 'aria-label': label }), under = svg('g'), top = svg('g'); root.append(under, top);
  const add = (tag, a, into = top) => { const n = svg(tag, a); into.append(n); return n; }, text = (x, y, str, cls = 'th-t', anchor = 'start') => { const n = add('text', { x, y, class: cls, 'text-anchor': anchor }); n.textContent = str; return n; };
  return {
    root, add, text, wire: (...p) => add('path', { d: 'M' + p.map(q => q.join(',')).join(' L'), class: 'sc-w' }), dot: (x, y) => add('circle', { cx: x, cy: y, r: 3, class: 'sc-dot' }),
    part(type, x, y1, y2) { const g = body(type, y2 - y1, {}); g.setAttribute('transform', `translate(${x},${y1}) rotate(90)`); top.append(g); },
    /** The same, lying from x1 to x2. */
    flat(type, y, x1, x2) { const g = body(type, x2 - x1, {}); g.setAttribute('transform', `translate(${x1},${y})`); top.append(g); },
    flow: (...p) => add('path', { d: 'M' + p.map(q => q.join(',')).join(' L'), class: 'th-flow' }, under),
    ground: (x, y) => add('path', { d: `M${x - 12},${y} h24 M${x - 7},${y + 5} h14 M${x - 3},${y + 10} h6`, class: 'sc-s' }),
    /** channel at x, drain at y - 34, source at y + 34, gate lead ends at x - 18 (JFET x - 9). kind: enh, dep or jfet */
    fet(x, y, kind) {
      const jf = kind === 'jfet'; add('path', { d: `M${x},${y - 34} V${y - 13} H${x - 9} M${x},${y + 34} V${y + 13} H${x - 9}${jf ? '' : ` M${x - 18},${y - 16} V${y + 16} M${x - 9},${y} H${x} V${y + 14}`}`, class: 'sc-s' });
      add('path', { d: kind === 'enh' ? `M${x - 9},${y - 18} v10 M${x - 9},${y - 5} v10 M${x - 9},${y + 8} v10` : `M${x - 9},${y - 18} V${y + 18}`, class: 'sc-s thick' }); add('path', { d: jf ? `M${x - 11},${y} l-9,-5 v10 Z` : `M${x - 7},${y} l7,-4 v8 Z`, class: 'sc-s fill' });
    },
    /** base at (x, y), collector at (x + 24, y - 22), emitter at (x + 24, y + 22) */
    npn(x, y, name, on) { add('circle', { cx: x + 10, cy: y, r: 27, class: 'th-node' + (on ? ' now' : '') }, under); add('path', { d: `M${x},${y - 16} V${y + 16}`, class: 'sc-s thick' }); add('path', { d: `M${x},${y - 7} L${x + 24},${y - 22} M${x},${y + 7} L${x + 24},${y + 22} m-10,-1 l9,0.5 l-4,-8`, class: 'sc-s' }); text(x + 42, y + 5, name, 'th-t strong'); },
  };
}
