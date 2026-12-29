// The waveforms of a testbench run: names and values on the left, signals over time on the right.
import { el } from '../shared/site.js';
import { niceTicks } from '../analog/plot.js';
import * as V from './value.js';

const ROW = 28, BASES = { d: 'dec', h: 'hex', b: 'bin' }, NEAR = 8;
/** What the picture for a report uses, whatever the theme is. */
const PAPER = { high: '#e5383b', low: '#2f62c4', float: '#74796d', bus: '#44483d', text: '#1a1d16', soft: '#5b6053', grid: '#e1e4d6', warn: '#f7dfa0', back: '#ffffff', mark: '#4f7a26' };

export class Waves {
  /** keep holds the user's choices: off and on are lists of paths, base maps a path to d, h or b. changed runs after each choice. */
  constructor(host, say, keep, changed) {
    this.say = say; this.keep = keep; this.changed = changed; this.data = null; this.rows = []; this.shut = new Set(); this.edit = false; this.from = 0; this.to = 1; this.mark = this.before = null;
    this.names = el('div', { class: 'wv-names' }); this.cv = el('canvas', { class: 'wv-canvas', tabindex: 0, role: 'img' }); this.box = el('div', { class: 'wv-box' }, this.names, this.cv); host.append(this.box);
    new ResizeObserver(() => this.draw()).observe(this.box); this.box.addEventListener('scroll', () => this.draw()); new MutationObserver(() => this.draw()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts?.ready.then(() => this.draw()); this.pointer(); this.cv.addEventListener('keydown', (e) => this.key(e));
  }

  // ---- what is shown
  show(data) {
    const same = this.data && this.data.signals.map(s => s.path).join() === data.signals.map(s => s.path).join() && this.data.prec === data.prec, whole = !this.data || (this.from === 0 && this.to === this.end); this.data = data; this.end = Math.max(1, data.now);
    const seen = new Set(), depth = (s) => s.path.split('.').length; for (const s of [...data.signals].sort((a, b) => depth(a) - depth(b))) { s.twin = seen.has(s.track); seen.add(s.track); }
    this.groups = new Map(); for (const s of data.signals) { const g = s.path.slice(0, -s.name.length - 1); if (!this.groups.has(g)) this.groups.set(g, []); this.groups.get(g).push(s); }
    if (!same) { this.shut = new Set([...this.groups.keys()].filter(g => g.includes('.') || (g && data.signals.length > 60))); this.mark = this.before = null; } if (!same || whole || this.from >= this.end) { this.from = 0; this.to = this.end; } this.to = Math.min(this.to, this.end); this.list();
  }
  clear() { this.data = null; this.rows = []; this.names.replaceChildren(); this.draw(); }
  shown(s) { return this.keep.on.includes(s.path) || (!s.twin && !this.keep.off.includes(s.path)); }
  choose(s, on) { const { keep } = this; keep.on = keep.on.filter(p => p !== s.path); keep.off = keep.off.filter(p => p !== s.path); if (on && s.twin) keep.on.push(s.path); if (!on && !s.twin) keep.off.push(s.path); this.changed(); }
  base(s) { return this.keep.base[s.path] ?? 'd'; }
  /** Builds the rows on the left. In edit mode every signal is there, with a box to pick it. */
  list() {
    this.rows = []; const out = [el('div', { class: 'wv-head' }, 'Signal', this.at = el('span'))], top = this.data.top;
    for (const [g, l] of this.groups) {
      const some = this.edit ? l : l.filter(s => this.shown(s)); if (!some.length) continue; const shut = this.shut.has(g), name = g ? g.split('.').join(' / ') : top; this.rows.push(null);
      out.push(el('button', { type: 'button', class: 'wv-group', 'aria-expanded': String(!shut), onclick: () => { if (shut) this.shut.delete(g); else this.shut.add(g); this.list(); [...this.names.querySelectorAll('.wv-group')].find(b => b.textContent === name)?.focus(); } }, name)); if (shut) continue;
      for (const s of some) {
        const range = s.w > 1 && !s.real ? `[${s.msb}:${s.lsb}]` : '', value = el('output'), base = s.w > 1 && !s.real ? el('button', { type: 'button', class: 'wv-base', title: 'Decimal, hexadecimal or binary', 'aria-label': `${s.name} is shown in ${BASES[this.base(s)]}`, onclick: () => { const k = Object.keys(BASES), n = k[(k.indexOf(this.base(s)) + 1) % 3]; if (n === 'd') delete this.keep.base[s.path]; else this.keep.base[s.path] = n; base.textContent = BASES[n]; base.setAttribute('aria-label', `${s.name} is shown in ${BASES[n]}`); this.changed(); this.draw(); } }, BASES[this.base(s)]) : null;
        this.rows.push({ s, value }); const text = el('span', { class: 'wv-name', title: `${s.path}${range}` }, s.name, el('small', {}, range));
        out.push(el('div', { class: 'wv-row' }, this.edit ? el('label', {}, el('input', { type: 'checkbox', checked: this.shown(s), onchange: (e) => this.choose(s, e.target.checked) }), text) : text, base, value));
      }
    }
    this.names.replaceChildren(...out); this.draw();
  }
  setEdit(on) { this.edit = on; if (this.data) this.list(); }

  // ---- values
  /** The last change at or before time t, -1 when there is none. */
  find(s, t) { const { t: T } = this.data.tracks[s.track]; let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m + 1; else hi = m; } return lo - 1; }
  level(s, i) { const k = this.data.tracks[s.track], a = Number(k.a[i]) & 1, b = Number(k.b[i]) & 1; return b ? (a ? 'x' : 'z') : a; }
  value(s, i) { if (i < 0) return ''; const k = this.data.tracks[s.track]; if (s.real) return String(+k.a[i].toPrecision(6)); const v = { a: BigInt(k.a[i]), b: BigInt(k.b[i]), w: s.w, s: s.s }, base = this.base(s); return s.w === 1 ? String(this.level(s, i)) : base === 'd' ? V.decimal(v) : V.digits(v, base === 'h' ? 4 : 1); }

  // ---- the view
  view(from, to) { const least = Math.min(4, this.end), w = Math.min(this.end, Math.max(least, to - from)), a = Math.max(0, Math.min(this.end - w, from)); this.from = a; this.to = a + w; this.draw(); }
  zoom(f, at = this.mark !== null && this.mark >= this.from && this.mark <= this.to ? this.mark : (this.from + this.to) / 2) { if (this.data) this.view(at - (at - this.from) * f, at + (this.to - at) * f); }
  fit() { if (this.data) this.view(0, this.end); }
  time(px) { return this.from + (px / this.cv.clientWidth) * (this.to - this.from); }
  /** Puts the cursor at t. The place before it stays, so that two clicks measure a time. */
  put(t) {
    this.before = this.mark; this.mark = Math.max(0, Math.min(this.end, Math.round(t))); const { prec } = this.data, d = this.before === null ? 0 : Math.abs(this.mark - this.before); let text = `Cursor at ${V.time(this.mark, prec)}.`;
    if (d) { const f = 1 / (d * 10 ** prec), k = Math.min(3, Math.max(0, Math.floor(Math.log10(f) / 3 + 1e-9))); text += ` ${V.time(d, prec)} from the last one, 1/T = ${+(f / 1000 ** k).toPrecision(4)} ${['Hz', 'kHz', 'MHz', 'GHz'][k]}.`; } this.say.textContent = text; this.draw();
  }
  pointer() {
    const { cv } = this, pts = new Map(); let start = null, moved = false; const spread = () => { const [a, b] = [...pts.values()]; return Math.max(12, Math.abs(a - b)); }, left = () => cv.getBoundingClientRect().left;
    cv.addEventListener('pointerdown', (e) => { if (!this.data || e.button) return; pts.set(e.pointerId, e.clientX - left()); cv.setPointerCapture(e.pointerId); if (pts.size === 1) moved = false; begin(); });
    const begin = () => { const l = [...pts.values()]; start = l.length ? { x: l.reduce((a, b) => a + b) / l.length, from: this.from, w: this.to - this.from, d: l.length > 1 ? spread() : 0 } : null; };
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return; pts.set(e.pointerId, e.clientX - left()); const l = [...pts.values()], x = l.reduce((a, b) => a + b) / l.length; if (!moved && l.length === 1 && Math.abs(x - start.x) < 5) return; moved = true;
      const w = start.d && l.length > 1 ? start.w * start.d / spread() : start.w, t = start.from + start.x / cv.clientWidth * start.w; this.view(t - x / cv.clientWidth * w, t - x / cv.clientWidth * w + w);
    });
    const up = (e) => { if (!pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && !moved && !pts.size) this.put(this.snap(e.offsetX, e.offsetY)); begin(); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { if (!this.data || !(e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) return; e.preventDefault(); if (e.ctrlKey) this.zoom(e.deltaY > 0 ? 1.25 : 0.8, this.time(e.offsetX)); else { const d = (e.deltaX || e.deltaY) / cv.clientWidth * (this.to - this.from); this.view(this.from + d, this.to + d); } }, { passive: false });
  }
  /** The time under the pointer, or the change of that row that is close to it. */
  snap(x, y) {
    const t = this.time(x), row = this.rows[Math.floor((y - ROW + this.box.scrollTop) / ROW)]; if (!row || y < ROW) return t; const T = this.data.tracks[row.s.track].t, i = this.find(row.s, t), near = [T[i], T[i + 1]].filter(v => v !== undefined).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    return near !== undefined && Math.abs(near - t) / (this.to - this.from) * this.cv.clientWidth <= NEAR ? near : t;
  }
  key(e) {
    if (!this.data || e.ctrlKey || e.metaKey || e.altKey) return; const rows = this.rows.filter(Boolean), at = this.mark ?? 0; let t = null;
    if (e.key === 'ArrowRight') t = Math.min(this.end, ...rows.map(r => this.data.tracks[r.s.track].t[this.find(r.s, at) + 1] ?? this.end)); else if (e.key === 'ArrowLeft') t = Math.max(0, ...rows.map(r => this.data.tracks[r.s.track].t[this.find(r.s, at - 1)] ?? 0));
    else if (e.key === '+' || e.key === '=') this.zoom(0.5); else if (e.key === '-') this.zoom(2); else if (e.key === 'Home') t = 0; else if (e.key === 'End') t = this.end; else return; e.preventDefault(); if (t === null) return;
    const w = this.to - this.from; if (t < this.from || t > this.to) { this.from = Math.max(0, Math.min(this.end - w, t - w / 2)); this.to = this.from + w; } this.put(t);
  }

  // ---- drawing
  draw() {
    const { cv, box } = this, W = cv.clientWidth, H = box.clientHeight; if (!W || !H) return; const dpr = devicePixelRatio || 1; cv.style.height = `${H}px`; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'), css = getComputedStyle(document.documentElement), c = (n) => css.getPropertyValue(n).trim(), look = { high: c('--high'), low: c('--low'), float: c('--float'), bus: c('--on-surface-variant'), text: c('--on-surface'), soft: c('--on-surface-variant'), grid: c('--outline-variant'), warn: c('--warning-container'), back: c('--surface-lowest'), mark: c('--primary') };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = look.back; g.fillRect(0, 0, W, H); if (!this.data) { cv.setAttribute('aria-label', 'No waves yet'); return; }
    this.paint(g, 0, W, H, box.scrollTop, look, true); const t = this.mark ?? this.end; for (const r of this.rows) if (r) { const v = this.value(r.s, this.find(r.s, t)); r.value.textContent = v; r.value.title = v; } this.at.textContent = this.mark === null ? 'at the end' : `at ${V.time(t, this.data.prec)}`;
    cv.setAttribute('aria-label', `Waves of ${this.rows.filter(Boolean).length} signals from ${V.time(Math.round(this.from), this.data.prec)} to ${V.time(Math.round(this.to), this.data.prec)}. Arrow keys go to the next change, plus and minus zoom.`);
  }
  /** The time scale and all rows, from x = x0 on. */
  paint(g, x0, W, H, scroll, look, cursor) {
    const { from, to } = this, { prec } = this.data, X = (t) => x0 + (t - from) / (to - from) * W, mono = 'px "Roboto Mono", Consolas, monospace'; g.save(); g.beginPath(); g.rect(x0, 0, W, H); g.clip(); g.lineWidth = 1; g.textBaseline = 'middle';
    const ticks = niceTicks(from, to, Math.max(2, Math.floor(W / 80))), step = ticks[1] - ticks[0] || 1; g.strokeStyle = look.grid; g.fillStyle = look.soft; g.font = `11${mono}`; g.textAlign = 'center';
    // all marks share one unit, the one that suits the last of them
    const e = Math.max(-5, Math.min(0, Math.floor((prec + Math.log10(Math.max(ticks.at(-1) || 1, 1)) + 1e-9) / 3))), k = 10 ** (prec - 3 * e), places = Math.max(0, Math.min(9, -Math.floor(Math.log10(step * k) + 1e-9))), unit = ['s', 'ms', 'µs', 'ns', 'ps', 'fs'][-e];
    let free = x0; for (const t of ticks) { const x = Math.round(X(t)) + 0.5; g.beginPath(); g.moveTo(x, ROW - 5); g.lineTo(x, H); g.stroke(); const s = `${+(t * k).toFixed(places + 1)} ${unit}`, half = g.measureText(s).width / 2, at = t === 0 ? Math.max(x, x0 + half + 2) : x; if (at - half >= free && at + half <= x0 + W) { g.fillText(s, at, 11); free = at + half + 10; } }
    g.beginPath(); g.rect(x0, ROW, W, H - ROW); g.clip(); g.font = `12${mono}`;
    this.rows.forEach((r, i) => { const y = ROW + i * ROW - scroll; if (!r || y > H || y + ROW < ROW) return; if (r.s.w === 1 && !r.s.real) this.wire(g, r.s, y, X, x0, W, look); else this.bus(g, r.s, y, X, x0, W, look); });
    if (cursor) for (const [t, dash] of [[this.before, [4, 4]], [this.mark, []]]) if (t !== null && t >= from && t <= to) { g.strokeStyle = look.mark; g.lineWidth = dash.length ? 1 : 2; g.setLineDash(dash); g.beginPath(); g.moveTo(X(t), ROW); g.lineTo(X(t), H); g.stroke(); g.setLineDash([]); } g.restore();
  }
  /** Goes over the changes in view. each(i, x, next) draws value i from x to next; crowd(x, next) draws changes too close to tell apart. */
  walk(s, X, x0, W, each, crowd) {
    const { t: T } = this.data.tracks[s.track], back = (x) => this.from + (x - x0) / W * (this.to - this.from), stop = Math.min(x0 + W, X(this.end)); let i = Math.max(0, this.find(s, this.from)), x = Math.max(x0 - 4, T.length ? X(T[i]) : stop);
    while (i < T.length && x < stop) { const next = i + 1 < T.length ? X(T[i + 1]) : stop + (this.to < this.end ? 4 : 0); if (next - x >= 2 || i + 1 >= T.length) { each(i, x, next); x = next; i++; continue; } let end = x + 2, j = this.find(s, back(end)); j = Math.max(i + 1, j); crowd(x, end = Math.max(end, Math.min(X(T[j]), end + 1))); i = j; x = end; }
  }
  wire(g, s, y, X, x0, W, look) {
    const hi = y + 6, lo = y + ROW - 6, mid = y + ROW / 2; let last = null; g.lineWidth = 2;
    const line = (color, ...p) => { g.strokeStyle = color; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); };
    this.walk(s, X, x0, W, (i, x, next) => {
      const v = this.level(s, i), at = v === 1 ? hi : v === 0 ? lo : mid, color = v === 1 ? look.high : v === 0 ? look.low : look.float; if (last !== null && last !== at && v !== 'x') line(color, [x, last], [x, at]); last = at;
      if (v === 'x') { g.fillStyle = look.warn; g.fillRect(x, hi, next - x, lo - hi); if (next - x > 12) { g.fillStyle = look.text; g.textAlign = 'center'; g.fillText('x', (Math.max(x, x0) + Math.min(next, x0 + W)) / 2, mid + 1); } } else line(color, [x, at], [next, at]);
    }, (x, next) => { g.fillStyle = look.float; g.fillRect(x, hi, next - x, lo - hi); last = null; });
  }
  bus(g, s, y, X, x0, W, look) {
    const hi = y + 5, lo = y + ROW - 5, mid = y + ROW / 2, k = this.data.tracks[s.track], all = s.w > 32 ? V.ones(s.w) : 2 ** s.w - 1; g.lineWidth = 1.5; g.textAlign = 'center';
    this.walk(s, X, x0, W, (i, x, next) => {
      if (!s.real && k.b[i] === all && !k.a[i]) { g.strokeStyle = look.float; g.beginPath(); g.moveTo(x, mid); g.lineTo(next, mid); g.stroke(); return; } const c = Math.min(3, (next - x) / 2); g.beginPath(); g.moveTo(x, mid); g.lineTo(x + c, hi); g.lineTo(next - c, hi); g.lineTo(next, mid); g.lineTo(next - c, lo); g.lineTo(x + c, lo); g.closePath();
      if (k.b[i]) { g.fillStyle = look.warn; g.fill(); } g.strokeStyle = look.bus; g.stroke(); const a = Math.max(x, x0), b = Math.min(next, x0 + W), text = this.value(s, i), size = g.measureText(text).width; g.fillStyle = look.text; if (size + 5 <= b - a) g.fillText(text, (a + b) / 2, mid + 1); else if (b - a > 22) g.fillText(text.slice(0, Math.max(1, Math.floor((b - a - 16) / 7.3))) + '…', (a + b) / 2, mid + 1);
    }, (x, next) => { g.fillStyle = look.float; g.fillRect(x, hi, next - x, lo - hi); });
  }
  /** The view as a picture on white, for a report. */
  picture() {
    const left = 190, W = 1000, H = ROW * (this.rows.length + 1) + 8, cv = el('canvas'), g = cv.getContext('2d'); cv.width = (left + W + 12) * 2; cv.height = H * 2; g.scale(2, 2); g.fillStyle = PAPER.back; g.fillRect(0, 0, left + W + 12, H); this.paint(g, left, W, H, 0, PAPER, false);
    g.textBaseline = 'middle'; g.textAlign = 'left'; const heads = [...this.names.querySelectorAll('.wv-group')]; let n = 0;
    this.rows.forEach((r, i) => { const y = ROW * (i + 1.5); g.fillStyle = r ? PAPER.text : PAPER.soft; g.font = `${r ? '' : '500 '}13px ${r ? '"Roboto Mono", Consolas, monospace' : '"Roboto Flex", sans-serif'}`; g.fillText(r ? r.s.name + (r.s.w > 1 && !r.s.real ? `[${r.s.msb}:${r.s.lsb}]` : '') : heads[n++].textContent, r ? 16 : 8, y, left - 24); }); return new Promise(done => cv.toBlob(done));
  }
}
