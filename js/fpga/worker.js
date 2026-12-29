// Runs a design against the clock on the wall, away from the page. One worker holds one programmed chip.
import { parse } from './parse.js';
import { compile, tops } from './compile.js';
import { Sim, benches } from './sim.js';
import { PINS, checkPorts, toPort, fromPort } from './pins.js';
import { Lcd } from './lcd.js';

const HZ = 50e6, BUDGET = 13, LOOKS = 32, LIGHTS = ['LEDR', 'LEDG', 'HEX0', 'HEX1', 'HEX2', 'HEX3', 'HEX4', 'HEX5', 'HEX6', 'HEX7'];
let chip = null, ports = new Map(), lcd = new Lcd(), inputs = { sw: 0, key: 15 }, paused = false, timer = 0, last = 0, debt = 0, sent = '', drawn = -1, seen = { at: 0, clocks: 0, rate: null };
const lights = [], level = [];

onmessage = ({ data: m }) => {
  try {
    if (m.type === 'program') program(m); else if (m.type === 'check') check(m); else if (m.type === 'input') { inputs = m.inputs; feed(); if (paused) frame(true); }
    else if (m.type === 'pause') { paused = m.on; clearTimeout(timer); seen = { at: performance.now(), clocks: chip?.clocks ?? 0, rate: null }; if (!chip) return; if (paused) frame(true); else { last = performance.now(); debt = 0; tick(); } }
    else if (m.type === 'step') { chip.run(m.n); frame(true); }
  } catch (e) { broken(e); }
};
const problem = (e) => { if (!e.file) throw e; return { kind: 'error', file: e.file, line: e.line, text: e.message }; };
function broken(e) { clearTimeout(timer); chip = null; postMessage({ type: 'stopped', note: problem(e) }); }

/** Reads and builds the files. Gives { notes } with the first mistake, or the chip as well. */
function build({ files, top }) {
  try {
    const parsed = parse(files), list = tops(parsed.modules); if (!list.length) return { tops: list, notes: [{ kind: 'error', file: Object.keys(files)[0], line: 1, text: parsed.modules.size ? 'No module here can be the top. A top module has ports such as CLOCK_50, SW and LEDR.' : 'There is no module here yet.' }] };
    const fits = list.filter(n => parsed.modules.get(n).ports.some(p => p.name in PINS)), name = list.includes(top) ? top : (fits.length === 1 || !top) && (fits[0] ?? list[0]); if (!list.includes(top) && fits.length > 1) return { tops: fits, choose: true, notes: [] };
    lcd = new Lcd(); const built = compile(parsed, name, files, { hooks: [{ watch: 'LCD_ON', args: [], call: (t, on) => lcd.power(t, !!on) }, { watch: 'LCD_EN', args: ['LCD_RS', 'LCD_RW', 'LCD_DATA'], call: (t, en, rs, rw, d) => lcd.enable(t, en, rs, rw, d) }] });
    return { tops: list, top: name, built, notes: [...built.notes, ...checkPorts(built.ports)] };
  } catch (e) { return { tops: [], notes: [problem(e)] }; }
}
/** A design that does not name the board's pins but has a testbench is only simulated, so the board has nothing to say about it. */
function check(m) {
  let { tops: list, top, notes, choose } = build(m); try {
    const parsed = parse(m.files), tests = benches(parsed.modules); if (tests.length && !tops(parsed.modules).some(n => parsed.modules.get(n).ports.some(p => p.name in PINS))) { list = []; notes = []; choose = false; }
    for (const name of tests) { let more; try { more = new Sim(parsed, name, m.files).notes; } catch (e) { more = [problem(e)]; } notes = [...notes, ...more.filter(n => !notes.some(o => o.file === n.file && o.line === n.line && o.text === n.text)).map(n => ({ ...n, bench: true }))]; }
  } catch (e) { problem(e); /* build has said it already */ } postMessage({ type: 'checked', id: m.id, tops: list, top, notes, choose });
}
function program(m) {
  clearTimeout(timer); chip = null; const { built, ...said } = build(m); if (!built) { postMessage({ type: 'built', ...said, ok: false }); return; }
  ({ inputs, paused } = m); ports = new Map(built.ports.map(p => [p.name, p])); lights.length = level.length = 0;
  for (const name of LIGHTS) { const p = ports.get(name), n = PINS[name][1].length; for (let i = 0; i < n; i++) lights.push(0); if (!p || p.dir === 'input') continue; level.push({ name, p, at: lights.length - n, n, dark: name.startsWith('HEX') }); }
  chip = built; try { feed(); } catch (e) { chip = null; const note = problem(e); postMessage({ type: 'built', ...said, ok: false, notes: [note, ...said.notes] }); return; }
  postMessage({ type: 'built', ...said, ok: true, uses: { lcd: ports.has('LCD_EN'), lcdOn: ports.has('LCD_ON') } }); sent = ''; drawn = -1; last = performance.now(); seen = { at: last, clocks: 0, rate: null }; debt = 0; if (paused) frame(true); else tick();
}
function feed() { if (!chip) return; const v = {}; for (const [name, bits] of [['SW', inputs.sw], ['KEY', inputs.key]]) { const p = ports.get(name); if (p?.dir === 'input') v[name] = toPort(p, bits); } chip.poke(v); }

/** Adds what the lights show right now. HEX segments light on 0. */
function look(sum) { for (const l of level) { let v = fromPort(l.p, chip.read(l.name)); if (l.dark) { v = ~v; if (l.p.w < l.n) v &= (1 << l.p.w) - 1; } for (let i = 0; i < l.n; i++) sum[l.at + i] += v >>> i & 1; } }

function tick() {
  try {
    const start = performance.now(); debt = Math.min(debt + (start - last) * HZ / 1000, HZ / 20); last = start; const sum = new Float32Array(lights.length), whole = Math.floor(debt); let done = 0, looks = 0;
    // looks come at uneven moments, so that a fast blink in step with them still shows as half bright
    while (done < whole && performance.now() - start < BUDGET) { const n = Math.min(whole - done, Math.max(1, Math.floor(whole / LOOKS * (0.5 + Math.random())))); chip.run(n); done += n; look(sum); looks++; }
    debt -= done; if (debt > HZ / 60) debt = 0; if (looks) for (let i = 0; i < lights.length; i++) { const v = sum[i] / looks; lights[i] = Math.abs(v - lights[i]) < 0.02 ? v : (lights[i] + v) / 2; }
    if (start - seen.at > 500) { seen = { at: start, clocks: chip.clocks, rate: (chip.clocks - seen.clocks) / (start - seen.at) * 1000 }; frame(false, true); } else frame(false);
  } catch (e) { broken(e); return; }
  timer = setTimeout(tick, Math.max(0, 16 - (performance.now() - last)));
}
function frame(exact, always) {
  if (!chip) return; if (exact) { lights.fill(0); look(lights); }
  const now = Uint8Array.from(lights, v => Math.round(v * 255)), key = now.join(), m = { type: 'frame', clocks: chip.clocks, rate: seen.rate }; let any = exact || always;
  if (key !== sent) { sent = key; m.lights = now; any = true; } if (lcd.version !== drawn) { drawn = lcd.version; m.lcd = { ...lcd.view(), lost: lcd.lost, thin: lcd.thin }; any = true; } if (any) postMessage(m);
}
