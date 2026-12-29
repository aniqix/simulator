// The computer at the other end of the RS-232 cable: 8 data bits, no parity, 1 stop bit. Time is in 50 MHz clocks.
export class Serial {
  constructor() { this.speed(115200); this.level = 1; this.fell = 0; this.got = []; this.queue = []; this.word = null; }
  speed(baud) { this.bit = 50e6 / baud; this.start = null; this.bad = 0; }

  // ---- what UART_TXD sends
  /** UART_TXD changed to v at clock t. */
  line(t, v) { this.listen(t); if (v === this.level) return; this.level = v; if (v) return; this.fell = t; if (this.start === null) { this.start = t; this.n = this.byte = 0; } }
  /** Reads each bit whose middle came before clock t. */
  listen(t) {
    while (this.start !== null && this.start + (this.n + 0.5) * this.bit < t) {
      const v = this.level, n = this.n++; if (n === 0) { if (v) this.start = null; } else if (n < 9) this.byte |= v << (n - 1); else { this.start = null; if (v) this.got.push(this.byte); else this.bad++; }
    }
  }
  /** The line has been at 0 for longer than any byte lasts. */
  stuck(t) { return !this.level && t - this.fell > 20 * this.bit; }

  // ---- what goes to UART_RXD
  /** The level of UART_RXD at clock t, and the number of clocks until it may change. */
  drive(t) {
    const end = () => Math.round(this.sent + (this.k + 1) * this.bit); while (this.word !== null && t >= end()) if (++this.k > 9) { this.word = null; this.sent += 10 * this.bit; }
    if (this.word === null) { if (!this.queue.length) return [1, Infinity]; this.word = 0x200 | this.queue.shift() << 1; this.k = 0; if (!(this.sent > t - 1)) this.sent = t; } return [this.word >> this.k & 1, end() - t];
  }
}
