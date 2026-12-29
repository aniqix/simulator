// The terminal window on the computer at the other end of the RS-232 cable. Like PuTTY it shows only what the board sends.
import { $ } from '../shared/site.js';

const KEEP = 300, utf8 = new TextEncoder();

export class Terminal {
  /** send gets the bytes of each key. */
  constructor(send) {
    this.box = $('#term'); this.screen = $('#screen'); this.clear(); $('#wipe').addEventListener('click', () => this.clear());
    const form = $('#keys'), field = form.querySelector('input'), out = (s) => { if (s) send([...utf8.encode(s)]); }; let had = ''; this.form = form;
    // the field keeps the line that was typed; what changed in it goes out, a removed character as DEL
    field.addEventListener('input', () => { const now = field.value; let n = 0; while (n < had.length && had[n] === now[n]) n++; out('\x7f'.repeat(had.length - n) + now.slice(n)); had = now; });
    field.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !had) out('\x7f'); }); form.addEventListener('submit', (e) => { e.preventDefault(); out('\r'); field.value = had = ''; });
  }
  clear() { this.rows = [[]]; this.at = 0; this.screen.textContent = ''; }
  /** CR goes to the start of the line and LF one line down, so a new line takes both. A byte without a character shows as its hex value. */
  write(bytes) {
    for (const b of bytes) {
      if (b === 13) this.at = 0; else if (b === 10) this.rows.push([]); else if (b === 8) this.at = Math.max(0, this.at - 1); else if (b === 127) { this.at = Math.max(0, this.at - 1); this.rows.at(-1)[this.at] = ' '; } else if (b === 9) this.at = (this.at | 7) + 1;
      else this.rows.at(-1)[this.at++] = b > 31 && b < 127 ? String.fromCharCode(b) : `‹${b.toString(16).toUpperCase().padStart(2, '0')}›`;
    }
    this.rows = this.rows.slice(-KEEP); this.screen.textContent = this.rows.map(r => Array.from(r, c => c ?? ' ').join('')).join('\n'); this.screen.scrollTop = this.screen.scrollHeight;
  }
  /** Opens when the design in the chip uses the port. */
  open(uses) { this.box.hidden = !(uses?.txd || uses?.rxd); this.form.hidden = !uses?.rxd; }
}
