// The 16x2 LCD module: an HD44780 controller as its data sheet describes it, driven by its pins. Time is in 50 MHz clocks.
const US = 50, FAST = 37 * US, SLOW = 1520 * US, WAKE = 10_000 * US, MIN_PULSE = 12;

export class Lcd {
  constructor() { this.on = false; this.reset(0); }
  /** What the chip does by itself after power-on. */
  reset(t) { this.ram = new Uint8Array(128).fill(32); this.glyphs = new Uint8Array(64); this.at = 0; this.inGlyphs = false; this.step = 1; this.follow = false; this.shift = 0; this.show = this.cursor = this.blink = false; this.lines = 1; this.wide = true; this.half = null; this.free = t + WAKE; this.rise = null; this.lost = 0; this.thin = 0; this.version = (this.version ?? 0) + 1; }
  power(t, on) { if (on && !this.on) this.reset(t); if (on !== this.on) { this.on = on; this.version++; } }
  /** LCD_EN changed. The controller takes the pins when EN falls. */
  enable(t, en, rs, rw, data) {
    if (!this.on) return; if (en) { this.rise = t; return; } if (this.rise === null) return; const width = t - this.rise; this.rise = null; if (rw) return;
    if (width < MIN_PULSE) { this.thin++; return; } let v = data & 255;
    if (!this.wide) { if (this.half === null) { this.half = v & 0xf0; if (t < this.free) { this.lost++; } return; } v = this.half | v >> 4; this.half = null; }
    if (t < this.free) { this.lost++; return; } this.free = t + FAST; if (rs) this.write(v); else this.command(v, t); this.version++;
  }
  move(d) { if (this.inGlyphs) { this.at = (this.at + d) & 63; return; } if (this.lines === 1) { this.at = (this.at + d + 80) % 80; return; } let p = (this.at >= 64 ? this.at - 64 + 40 : this.at) + d; p = (p + 80) % 80; this.at = p >= 40 ? p - 40 + 64 : p; }
  write(v) { if (this.inGlyphs) this.glyphs[this.at & 63] = v & 31; else this.ram[this.at & 127] = v; this.move(this.step); if (this.follow && !this.inGlyphs) this.shift = (this.shift + this.step + 40) % 40; }
  command(v, t) {
    if (v & 0x80) { this.inGlyphs = false; this.at = v & 127; } else if (v & 0x40) { this.inGlyphs = true; this.at = v & 63; } else if (v & 0x20) { this.wide = !!(v & 16); this.lines = v & 8 ? 2 : 1; this.half = null; }
    else if (v & 0x10) { const d = v & 4 ? 1 : -1; if (v & 8) this.shift = (this.shift - d + 40) % 40; else this.move(d); } else if (v & 8) { this.show = !!(v & 4); this.cursor = !!(v & 2); this.blink = !!(v & 1); } else if (v & 4) { this.step = v & 2 ? 1 : -1; this.follow = !!(v & 1); }
    else if (v & 2) { this.home(t); } else if (v & 1) { this.ram.fill(32); this.step = 1; this.home(t); }
  }
  home(t) { this.at = 0; this.shift = 0; this.inGlyphs = false; this.free = t + SLOW; }
  /** What the glass shows: 32 character codes, the custom shapes and the cursor. */
  view() {
    const row = (base) => Array.from({ length: 16 }, (_, i) => this.ram[base + (i + this.shift) % 40]), codes = [...row(0), ...(this.lines === 2 ? row(64) : Array(16).fill(32))], p = this.at & 63, col = (p - this.shift + 40) % 40, line = this.at >= 64 ? 1 : 0;
    return { power: this.on, show: this.on && this.show, codes, glyphs: [...this.glyphs], lines: this.lines, cursor: this.cursor, blink: this.blink, at: !this.inGlyphs && col < 16 && p < 40 ? line * 16 + col : -1 };
  }
}

// 5x7 shapes for codes 32 to 127, five columns each, lowest bit on top. 92, 126 and 127 are the yen sign and arrows of this LCD.
const FONT = '000000000000005f00000007000700147f147f14242a7f2a12231308646236495620500008070300001c2241000041221c002a1c7f1c2a08083e08080050300000080808080800606000002010080402'
  + '3e5149453e00427f400042615149462141454b311814127f1027454545393c4a494930017109050336494949360649' + '49291e003636000000563600000008142241141414141441221408000201510906' + '324979413e7e1111117e7f494949363e414141227f4141221c7f494949417f090909013e4149497a7f0808087f00417f41002040413f017f081422417f404040407f020c027f7f0408107f3e4141413e7f090909063e4151215e7f09192946464949493101017f01013f4040403f1f2040201f3f4038403f631408146307087008076151494543'
  + '007f41410015167c16150041417f00040201020440404040400001020400' + '20545454787f484444383844444420384444487f3854545418087e0901020c5252523e7f0804047800447d40002040443d007f1028440000417f40007c041804787c0804047838444444387c14141408081414187c7c080404084854545420043f4440203c4040207c1c2040201c3c4030403c44281028440c5050503c4464544c44'
  + '0008364100' + '00007f0000' + '0041360800' + '08082a1c08' + '081c2a0808';
/** The seven or eight rows of a character: bit 4 is the left dot. */
export function shape(code, glyphs) {
  if (code < 16) return glyphs.slice((code & 7) * 8, (code & 7) * 8 + 8); const cols = (i) => [0, 1, 2, 3, 4].map(k => parseInt(FONT.substr(i * 10 + k * 2, 2), 16));
  const c = code >= 32 && code < 128 ? cols(code - 32) : code === 0xdf ? [0, 7, 5, 7, 0] : code === 0xff ? [255, 255, 255, 255, 255] : code < 32 || code < 0xa1 ? [0, 0, 0, 0, 0] : [127, 65, 65, 65, 127]; return Array.from({ length: 8 }, (_, r) => c.reduce((v, col, k) => v | (col >> r & 1) << (4 - k), 0));
}
