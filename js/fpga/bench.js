// Runs one testbench away from the page, a little at a time so that Stop still works.
import { parse } from './parse.js';
import { Sim, benches } from './sim.js';

const SLICE = 80; let sim = null, timer = 0, said = 0;

onmessage = ({ data: m }) => {
  if (m.type === 'run') start(m); else if (m.type === 'stop') { clearTimeout(timer); if (sim) end('halt'); } else if (m.type === 'on') go();
};
function start({ files, top, near }) {
  let list = []; try {
    const { modules } = parse(files); list = benches(modules); if (!list.length) { postMessage({ type: 'end', state: 'none', benches: list, notes: [{ kind: 'error', text: 'There is no testbench here yet. A testbench is a module without ports: it places your design, gives it a clock and ends with $finish. The Testbench example shows one.' }] }); return; }
    top = list.includes(top) ? top : list.find(n => modules.get(n).file === near) ?? list[0]; sim = new Sim({ modules }, top, files);
  } catch (e) { if (!e.file) throw e; postMessage({ type: 'end', state: 'bad', benches: list, top, notes: [{ kind: 'error', file: e.file, line: e.line, text: e.message }] }); return; }
  postMessage({ type: 'begin', benches: list, top }); go();
}
const text = () => { const s = sim.out.slice(said).join(''); said = sim.out.length; return s; };
function go() { const state = sim.run(SLICE); if (state !== 'more') { end(state); return; } postMessage({ type: 'time', at: sim.when(sim.now), text: text() }); timer = setTimeout(go); }
function end(state) {
  const waves = sim.waves(), e = sim.error;
  postMessage({ type: 'end', state, at: sim.when(sim.now), text: text(), waves, notes: [...(e ? [{ kind: 'error', file: e.file, line: e.line, text: e.message }] : []), ...sim.notes, ...sim.after()] }, waves.tracks.flatMap(t => [t.t, t.a, t.b]).filter(a => a.buffer).map(a => a.buffer));
}
