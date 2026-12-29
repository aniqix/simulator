// Verilog text to tokens. Compiler directives (`define, `ifdef, `include) are handled here.

/** A mistake in the user's text: which file, which line, and what to do about it. */
export class VerilogError extends Error {
  constructor(at, text) { super(text); this.file = at?.file ?? ''; this.line = at?.line ?? 0; }
}

const KEYWORDS = new Set(`always and assign automatic begin buf bufif0 bufif1 case casex casez cmos deassign default defparam disable edge else end endcase endfunction
endgenerate endmodule endprimitive endspecify endtask event for force forever fork function generate genvar if initial inout input integer join localparam macromodule module nand
negedge nmos nor not notif0 notif1 or output parameter pmos posedge primitive pull0 pull1 pulldown pullup real realtime reg release repeat signed specify specparam supply0 supply1 table task
time tran tri tri0 tri1 triand trior trireg unsigned vectored wait wand while wire wor xnor xor`.split(/\s+/));
/** Words that are ordinary names in a .v file and keywords in a .sv file. */
export const SV_ONLY = new Set(`logic bit byte shortint int longint always_ff always_comb always_latch typedef enum struct union packed unique unique0 priority return break continue var
interface class package import endpackage endinterface endclass inside final assert void string const static ref foreach do modport program`.split(/\s+/));

const OPS = ['<<<=', '>>>=', '<<<', '>>>', '===', '!==', '<<=', '>>=', '**', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '~&', '~|', '~^', '^~', '->', '+:', '-:', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '::', '.*'];

const BITS = { b: 1, o: 3, h: 4 };
const big = (n) => (1n << BigInt(n)) - 1n;

/** The digits of a based number as bits: a and b as in Verilog's own interface, so 0 = (0,0), 1 = (1,0), z = (0,1), x = (1,1). */
function based(at, size, signed, base, digits) {
  const text = digits.replace(/_/g, '').toLowerCase(), sized = size !== null; let w = sized ? size : 32, a = 0n, b = 0n;
  if (sized && (w < 1 || w > 65536)) throw new VerilogError(at, `A number cannot be ${w} bits wide.`);
  if (base === 'd') {
    if (/^[xz?]$/.test(text)) { b = big(w); a = text === 'x' ? b : 0n; } else if (/^\d+$/.test(text)) a = BigInt(text); else throw new VerilogError(at, `'d${digits} is not a decimal number.`);
  } else {
    const n = BITS[base];
    for (const c of text) {
      a <<= BigInt(n); b <<= BigInt(n);
      if (c === 'x') { a |= big(n); b |= big(n); } else if (c === 'z' || c === '?') b |= big(n);
      else { const v = parseInt(c, 16); if (!(v < 1 << n)) throw new VerilogError(at, `The digit ${c} does not fit a '${base} number.`); a |= BigInt(v); }
    }
    // a leading x or z fills the rest of the number
    const used = text.length * n; if (/^[xz?]/.test(text) && used < w) { const fill = big(w) ^ big(used); b |= fill; if (text[0] === 'x') a |= fill; }
  }
  const lost = a >> BigInt(w) !== 0n; if (!sized && lost) w = a.toString(2).length;
  return { a: a & big(w), b: b & big(w), w, s: signed, sized, lost: sized && lost };
}

/**
 * Tokens of one file. env carries the macros and the other files, for `include.
 * Each token is { t, v, file, line }, with t one of id, kw, num, str, sys, op.
 */
export function tokens(file, text, env) {
  const out = [], sv = /\.svh?$/i.test(file), macros = env.macros, conds = []; let i = 0, line = 1;
  const at = () => ({ file, line }), fail = (m, l = line) => { throw new VerilogError({ file, line: l }, m); };
  const live = () => conds.every(c => c.on);
  const restOfLine = () => { let s = ''; while (i < text.length && text[i] !== '\n') { if (text[i] === '\\' && /^\\\r?\n/.test(text.slice(i, i + 3))) { i += text[i + 1] === '\r' ? 3 : 2; line++; s += ' '; continue; } if (text[i] === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; break; } s += text[i++]; } return s; };
  const push = (t, v, extra) => { if (live()) out.push({ t, v, file, line, ...extra }); };

  while (i < text.length) {
    const c = text[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { const from = line, end = text.indexOf('*/', i + 2); if (end < 0) fail('This comment is never closed. Add */ at its end.', from); for (; i < end + 2; i++) if (text[i] === '\n') line++; continue; }
    if (c === '(' && text[i + 1] === '*' && !/^\(\*\s*\)/.test(text.slice(i, i + 20))) { const end = text.indexOf('*)', i + 2); if (end < 0) fail('This attribute is never closed. Add *) at its end.'); for (; i < end + 2; i++) if (text[i] === '\n') line++; continue; }
    if (c === '`') { i++; directive(); continue; }
    if (c === '"') {
      let s = ''; const from = line; i++;
      while (text[i] !== '"') { if (i >= text.length || text[i] === '\n') fail('This text is never closed. Add " at its end.', from); if (text[i] === '\\') { const e = text[++i]; i++; s += { n: '\n', t: '\t', '\\': '\\', '"': '"' }[e] ?? e; } else s += text[i++]; }
      i++; push('str', s); continue;
    }
    const rest = text.slice(i, i + 200);
    let m = rest.match(/^(\d[\d_]*)?\s*'(s?)([bodh])\s*([0-9a-fxz?_]+)/i);
    if (m) { i += m[0].length; push('num', based(at(), m[1] ? Number(m[1].replace(/_/g, '')) : null, !!m[2], m[3].toLowerCase(), m[4])); continue; }
    m = rest.match(/^'([01xz])(?![0-9a-z_])/i);
    if (m) { if (!sv) fail(`'${m[1]} is SystemVerilog. Rename the file so that it ends in .sv.`); i += m[0].length; push('fill', m[1].toLowerCase()); continue; }
    m = rest.match(/^\d[\d_]*(\.\d[\d_]*)?(e[-+]?\d+)?/i);
    if (m) { i += m[0].length; if (m[1] || m[2]) push('real', Number(m[0].replace(/_/g, ''))); else { const a = BigInt(m[0].replace(/_/g, '')); push('num', { a, b: 0n, w: Math.max(32, a.toString(2).length + 1), s: true, sized: false }); } continue; }
    m = rest.match(/^[a-z_][\w$]*/i);
    if (m) { i += m[0].length; push(KEYWORDS.has(m[0]) || (sv && SV_ONLY.has(m[0])) ? 'kw' : 'id', m[0]); continue; }
    m = rest.match(/^\\(\S+)/); if (m) { i += m[0].length; push('id', m[1]); continue; }
    m = rest.match(/^\$[a-z_][\w$]*/i); if (m) { i += m[0].length; push('sys', m[0]); continue; }
    const op = OPS.find(o => text.startsWith(o, i)) ?? c;
    if (!/^[-+*/%&|^~!<>=?:;,.()[\]{}@#']/.test(op)) fail(`The character ${c} does not belong here.`);
    i += op.length; push('op', op);
  }
  if (conds.length) fail(`\`${conds.at(-1).word} is never closed. Add \`endif.`, conds.at(-1).line);
  return out;

  function directive() {
    const word = text.slice(i).match(/^[a-z_][\w$]*/i)?.[0]; if (!word) fail('A ` must be followed by a name.'); i += word.length;
    if (word === 'ifdef' || word === 'ifndef') { const n = restOfLine().trim().split(/\s/)[0], on = macros.has(n) === (word === 'ifdef'); conds.push({ on, taken: on, line, word }); return; }
    if (word === 'elsif' || word === 'else') { const k = conds.at(-1); if (!k) fail(`\`${word} has no \`ifdef before it.`); const n = word === 'else' ? null : restOfLine().trim().split(/\s/)[0]; k.on = !k.taken && (n === null || macros.has(n)); k.taken ||= k.on; return; }
    if (word === 'endif') { if (!conds.pop()) fail('`endif has no `ifdef before it.'); return; }
    if (!live()) { return; }
    if (word === 'define') {
      const from = line, m = restOfLine().match(/^\s+([a-z_][\w$]*)(\(([^)]*)\))?\s*(.*)$/i); if (!m) fail('Write `define NAME value.', from);
      macros.set(m[1], { args: m[2] ? m[3].split(',').map(s => s.trim()) : null, text: m[4] }); return;
    }
    if (word === 'undef') { macros.delete(restOfLine().trim()); return; }
    if (word === 'timescale') { const from = line, m = restOfLine().match(/^\s*(\d+)\s*([munpf]?s)\s*\/\s*(\d+)\s*([munpf]?s)/); if (!m) fail('Write `timescale 1ns/1ps.', from); if (![m[1], m[3]].every(n => /^10?0?$/.test(n))) fail('A `timescale takes 1, 10 or 100 of a unit.', from); out.push({ t: 'timescale', v: [m[1] + m[2], m[3] + m[4]], file, line }); return; }
    if (word === 'include') {
      const from = line, name = restOfLine().match(/"([^"]+)"/)?.[1]?.split(/[\\/]/).pop(), other = name && env.files.get(name);
      if (other === undefined) fail(`${name ? name + ' is' : 'The file to include is'} not open in this project. Add it as another file.`, from);
      if (env.depth > 15) fail(`${name} includes itself.`, from); env.depth++; env.included.add(name); out.push(...tokens(name, other, env)); env.depth--; return;
    }
    if (word === 'default_nettype') { env.nettype = restOfLine().trim().split(/\s/)[0]; return; }
    if (/^(celldefine|endcelldefine|resetall|line|pragma|begin_keywords|end_keywords|nounconnected_drive|unconnected_drive)$/.test(word)) { restOfLine(); return; }
    const mac = macros.get(word); if (!mac) fail(`\`${word} is not defined. Write \`define ${word} above this line.`);
    let body = mac.text;
    if (mac.args) {
      const from = line; while (/\s/.test(text[i])) i++; if (text[i] !== '(') fail(`\`${word} needs its arguments in brackets.`);
      const args = ['']; let depth = 1; i++;
      while (depth) { const ch = text[i++]; if (ch === undefined) fail(`\`${word} has no closing bracket.`, from); if (ch === '\n') line++; if ('([{'.includes(ch)) depth++; if (')]}'.includes(ch) && !--depth) break; if (ch === ',' && depth === 1) args.push(''); else args[args.length - 1] += ch; }
      body = body.replace(/[a-z_][\w$]*/gi, (n) => { const k = mac.args.indexOf(n); return k < 0 ? n : (args[k] ?? '').trim(); });
    }
    if (env.depth > 40) fail(`\`${word} uses itself.`); env.depth++;
    for (const t of tokens(file, body, env)) out.push({ ...t, line }); env.depth--;
  }
}
