// The text of a PSpice netlist, sorted into parts, models, parameters and analyses. Nothing is calculated here.
const IGNORE = /^\.(options?|opt|probe\/csdf|width|watch|text|stmlib|distribution|autoconverge|external|lib)$/i;
const SKIPPED = /^\.(four|noise|sens|mc|wcase|temp|savebias|loadbias|func|stimulus|vector)$/i;
const TOKENS = /(?:\{(?:[^{}]|\{[^{}]*\})*\}|'[^']*'|"[^"]*"|[^\s(),{}'"])+/g;
export const tokens = (s) => s.match(TOKENS) || [];
/** name=value pairs, and what is left over. */
export const pairs = (list) => { const set = {}, rest = []; for (const t of list) { const k = t.indexOf('='); if (k > 0) set[t.slice(0, k).toLowerCase()] = t.slice(k + 1); else rest.push(t); } return [set, rest]; };

export function parse(text, { library = false } = {}) {
  const notes = [], say = (line, kind, msg) => notes.push({ line, kind, text: msg });
  const top = { cards: [], models: new Map(), params: new Map() }, subs = new Map();
  const nl = { title: '', notes, subs, ...top, dc: null, ac: null, tran: null, op: false, steps: [], tf: null, prints: [], probe: [], ic: {}, nodeset: {} };
  let here = top, sub = null, alias = false;

  // physical lines to statements: comments out, "+" lines joined
  const list = [];
  text.replace(/\r\n?/g, '\n').replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00a0\u2009\u202f\t]/g, ' ').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').split('\n').forEach((raw, k) => {
    if (k === 0 && !library) { nl.title = raw.replace(/^\*/, '').trim(); if (/^[RCLVIDQEFGHMJ]\w*\s+\S+\s+\S+\s+[-\d.{(A-Z]/i.test(raw) && /\d|\{/.test(raw.split(/\s+/)[3] || '')) say(1, 'warn', `The first line is always the title, so "${raw.trim()}" is not part of the circuit. Put a title above it.`); return; }
    if (raw[0] === '*') return;
    const s = raw.replace(/;.*/, '').trim(); if (!s) return;
    if (s[0] === '+') { if (list.length) list.at(-1).s += ' ' + s.slice(1); else say(k + 1, 'error', 'A line that starts with + continues the line above it, but there is none.'); } else list.push({ line: k + 1, s });
  });

  for (const { line, s: raw } of list) {
    const s = raw.replace(/\s*=\s*/g, '='), t = tokens(s), head = t[0] || '', low = head.toLowerCase(), err = (m) => say(line, 'error', m);
    if (alias) { if (low === '.endaliases') alias = false; continue; }
    if (head[0] !== '.') {
      if (!/^[a-z]/i.test(head)) { err(`"${head || raw}" is not a statement. A part starts with a letter, a command with a dot, a comment with *.`); continue; }
      if (here.cards.some(c => c.name.toLowerCase() === low)) { err(`${head} is there twice. Every part needs its own name.`); continue; }
      here.cards.push({ line, name: head, kind: head[0].toUpperCase(), t: t.slice(1) }); continue;
    }
    if (/^\.end\W*$/i.test(head)) break;
    if (low === '.aliases') alias = true;
    else if (low === '.subckt') {
      if (sub) { err('A .SUBCKT inside another one is not supported. Close the first with .ENDS.'); continue; }
      const cut = t.findIndex(x => /^(params|optional|text):?$/i.test(x)), [set, ports] = pairs(cut > 0 ? [...t.slice(1, cut), ...t.slice(cut + 1).filter(x => x.includes('='))] : t.slice(1));
      if (!ports.length) { err('.SUBCKT needs a name and its nodes.'); continue; }
      sub = here = { name: ports[0], line, ports: ports.slice(1), defaults: set, cards: [], models: new Map(), params: new Map() }; subs.set(ports[0].toLowerCase(), sub);
    } else if (low === '.ends') { if (!sub) err('.ENDS without a .SUBCKT.'); sub = null; here = top; }
    else if (low === '.model') {
      const [set, rest] = pairs(t.slice(1)); let [name, type, ...junk] = rest; const ako = /^ako:(.+)/i.exec(type || ''); if (ako) type = junk.shift();
      if (!name || !type) { err('.MODEL needs a name and a type, for example .MODEL MOD1 D'); continue; }
      here.models.set(name.toLowerCase(), { name, type: type.toLowerCase(), set, base: ako?.[1].toLowerCase(), line });
    } else if (low === '.param' || low === '.params') { const [set, rest] = pairs(t.slice(1)); if (!Object.keys(set).length || rest.length) err('.PARAM is written as .PARAM NAME=value'); for (const [k, v] of Object.entries(set)) here.params.set(k, { text: v, line }); }
    else if (low === '.op') nl.op = true;
    else if (low === '.dc') nl.dc = { line, t: t.slice(1) };
    else if (low === '.step') nl.steps.push({ line, t: t.slice(1) });
    else if (low === '.ac') nl.ac = { line, t: t.slice(1) };
    else if (/^\.tran(\/op)?$/.test(low)) nl.tran = { line, t: t.slice(1), op: low.endsWith('/op') };
    else if (low === '.tf') { const m = /^\.tf\s+([^\s(]+\s*\([^)]*\))\s+(\S+)/i.exec(s); if (m) nl.tf = { line, out: m[1], src: m[2] }; else err('.TF is written as .TF V(2) VIN'); }
    else if (/^\.(print|plot|probe)$/.test(low)) {
      const items = s.slice(head.length).match(/[^\s([]+(?:\([^)]*\)[^\s([]*)*|\([^)]*\)|\[[^\]]*\]/g) || [], kind = /^(dc|ac|tran)$/i.test(items[0] || '') ? items.shift().toLowerCase() : null, want = items.filter(x => /^[a-z]/i.test(x));
      if (low === '.probe') nl.probe.push(...want); else if (!kind) err(`${head.toUpperCase()} needs the analysis first, for example .PRINT DC V(2)`); else if (want.length) nl.prints.push({ line, kind, items: want });
    } else if (low === '.ic' || low === '.nodeset') { const into = low === '.ic' ? nl.ic : nl.nodeset; let any = false; for (const m of s.matchAll(/v\(\s*([^\s)]+)\s*\)=(\{[^}]*\}|\S+)/gi)) { into[m[1]] = { text: m[2], line }; any = true; } if (!any) err(`${head.toUpperCase()} is written as ${head.toUpperCase()} V(2)=5`); }
    else if (low === '.inc' || low === '.include') { if (!/\.als"?$/i.test(s)) err(`The file ${t[1] || ''} is not here. Open it together with the .cir file, or paste its text in place of this line.`); }
    else if (SKIPPED.test(low)) { if (!(low === '.temp' && t[1] === '27')) say(line, 'warn', `${head.toUpperCase()} is not supported here and is left out.`); }
    else if (!IGNORE.test(low)) err(`${head} is not a PSpice statement.`);
  }
  if (sub) say(sub.line, 'error', `.SUBCKT ${sub.name} has no .ENDS.`);
  return nl;
}
