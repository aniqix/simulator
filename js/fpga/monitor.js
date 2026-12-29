// The monitor on the VGA port. It gets what the video converter takes at each rise of VGA_CLK and, like a real one,
// knows only that signal: it measures the lines and frames, looks for a mode with those times and locks to it.
const HZ = 50e6, HS = 1 << 25, VS = 1 << 26, BLANK = 1 << 24;
/** The pins behind one sample, the first one in the lowest bits. */
export const VIDEO = { watch: 'VGA_CLK', args: ['VGA_R', 'VGA_G', 'VGA_B', 'VGA_BLANK_N', 'VGA_HS', 'VGA_VS'], bits: [8, 8, 8, 1, 1, 1] };
/** Standard modes within reach of a 50 MHz clock. left and top go from the start of sync to the picture. */
const MODES = [{ w: 640, h: 480, line: 800, lines: 525, left: 144, top: 35, hz: 25.175e6 }, { w: 800, h: 600, line: 1040, lines: 666, left: 184, top: 29, hz: 50e6 }, { w: 800, h: 600, line: 1056, lines: 625, left: 240, top: 24, hz: 49.5e6 }];

/** A sync signal. The shorter of its two levels is the pulse, so both polarities work. */
const sync = () => ({ at: 0, was: 0, pulse: 0, clock: 0 });
function pulse(s, level, at) { const d = at - s.at; if (d !== s.was) s.pulse = d < s.was ? 1 - level : level; s.was = d; s.at = at; return level === s.pulse; }

export class Monitor {
  constructor(blank) { this.blank = blank; this.last = 0; this.seen = 0; this.h = sync(); this.v = sync(); this.row = new Uint32Array(8192); this.k = 0; this.y = 0; this.lines = 0; this.mode = null; this.info = null; this.fresh = null; this.start(0, 0); }
  start(at, t) { this.from = at; this.clock = t; this.lines = 0; this.lit = this.open = false; }
  /** n samples, the last of them taken before clock t. */
  take(list, n, t) {
    if (!n) return; const { row } = this, before = this.seen, was = this.now ?? 0; let { last, k } = this; this.step = (t - was) / n; this.base = was; this.first = before;
    for (let i = 0; i < n; i++) { const s = list[i], d = s ^ last; if (d & (HS | VS)) { last = s; this.k = k; if (d & HS) this.edgeH(s & HS ? 1 : 0, before + i); if (d & VS) this.edgeV(s & VS ? 1 : 0, before + i); k = this.k; } row[k++ & 8191] = s; }
    this.last = last; this.k = k; this.seen = before + n; this.now = t;
  }
  /** The clock at which sample number at was taken. */
  time(at) { return this.base + (at - this.first) * this.step; }
  edgeH(level, at) {
    this.h.clock = this.time(at); if (!pulse(this.h, level, at)) return; this.draw(this.y, this.k); this.lines++; this.k = 0;
    // a frame may begin together with a line or late in the line before; both count as the first line of sync
    if (this.began !== null) { this.y = at - this.began < this.length / 2 ? 0 : 1; this.began = null; } else this.y++;
  }
  edgeV(level, at) {
    this.v.clock = this.time(at); if (!pulse(this.v, level, at)) return; const { lines } = this, clocks = this.v.clock - this.clock, line = clocks / lines; this.length = (at - this.from) / lines;
    const mode = MODES.find(m => Math.abs(lines / m.lines - 1) < 0.02 && Math.abs(line * m.hz / HZ / m.line - 1) < 0.03) ?? null; this.info = { lines, khz: HZ / line / 1000, hz: HZ / clocks, open: this.open, lit: this.lit };
    if (mode && mode === this.mode) this.fresh = this.image; this.mode = mode; this.image = mode && new Uint32Array(mode.w * mode.h); this.began = at; this.start(at, this.v.clock);
  }
  /** Puts one line of n samples, which starts with its sync pulse, on the glass. */
  draw(line, n) {
    const { mode, image, row, blank } = this; if (!mode || !n || n > 8192) return; const y = line - mode.top; if (y < 0 || y >= mode.h) return; const on = blank ? BLANK : 0;
    for (let x = 0, i = y * mode.w; x < mode.w; x++) { const s = row[n === mode.line ? mode.left + x : (mode.left + x + 0.5) * n / mode.line | 0]; image[i++] = (s & on) === on ? 0xff000000 | s & 0xffffff : 0xff000000; }
    const porch = row[(mode.left - 24) * n / mode.line | 0], mid = row[(mode.left + mode.w / 2) * n / mode.line | 0]; if ((porch & on) === on && porch & 0xffffff) this.lit = true; if ((mid & on) === on) this.open = true;
  }
  /** What the user should know at clock t: no signal, a signal that fits no mode, or the mode. */
  state(t) {
    const gone = (s) => t - s.clock > HZ / 20, { info, mode } = this; if (t < HZ / 20) return { text: '' };
    if (t - (this.now ?? 0) > HZ / 20 || !this.seen) return { text: 'No signal', hint: 'VGA_CLK does not move, so the video converter takes no colours. Give it the pixel clock: 25 MHz for 640 x 480.' };
    for (const [s, name, what] of [[this.h, 'VGA_HS', 'one pulse for each line'], [this.v, 'VGA_VS', 'one pulse for each frame']]) if (gone(s)) return { text: 'No signal', hint: `${name} does not move. The monitor needs ${what}.` };
    if (!info || !info.lines) return { text: '' }; if (!mode) return { text: 'Out of range', hint: `The monitor gets ${info.khz.toFixed(1)} kHz with ${info.lines} lines in a frame. 640 x 480 at 60 Hz needs 31.5 kHz and 525 lines: 800 ticks of a 25 MHz pixel clock for each line.` };
    return { text: '', mode: `${mode.w} x ${mode.h}, ${Math.round(info.hz)} Hz`, hint: !info.open ? 'VGA_BLANK_N stays at 0, so the video converter keeps the picture black. It must be 1 inside the picture.' : info.lit ? 'The colours are not 0 beside the picture. A real monitor takes its black level there, so its picture gets dark or tinted. Send 0 outside the picture, or set VGA_BLANK_N to 0 there.' : !this.blank ? 'This design has no VGA_BLANK_N, so nothing holds that pin on a real board. Add it and set it to 1 inside the picture.' : '' };
  }
}
