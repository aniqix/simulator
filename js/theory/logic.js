// Inside logic gates: a TTL NAND worked out by the simulator, CMOS gates as switches, and data-sheet limits.
import { Circuit } from '../analog/engine.js';

export const VLOW = 0.2, VHIGH = 3.5; // what another TTL gate puts on the inputs
const NODE = { GND: 0, VCC: 100, A: 200, B: 300, B1: 400, C1: 500, C2: 600, E2: 700, C3: 800, E3: 900, X: 1000 }, at = (n) => [NODE[n], 0];
/** Standard TTL NAND, 4 kΩ / 1.6 kΩ / 1 kΩ / 130 Ω, driving `loads` TTL inputs. Volts at every node, and which transistors conduct. */
export function ttlNand(a, b, loads) {
  const high = !(a && b), R = (p, q, value) => ({ type: 'R', p: [at(p), at(q)], value }), V = (n, value) => ({ type: 'V', p: [at('GND'), at(n)], value });
  const Q = (name, base, c, e, m) => ({ type: 'NPN', name, p: [at(base)], terms: [at(base), at(c), at(e)], beta: 50, m: { is: 1.8e-14, vaf: 80, bf: 50, ...m } });
  const c = new Circuit(), in1 = { br: 0.02 }; // the input transistor has almost no gain backwards
  c.els = [{ type: 'GND', p: [at('GND')] }, V('VCC', 5), V('A', a ? VHIGH : VLOW), V('B', b ? VHIGH : VLOW), R('VCC', 'B1', 4000), R('VCC', 'C2', 1600), R('E2', 'GND', 1000), R('VCC', 'C3', 130),
    Q('Q1', 'B1', 'C1', 'A', in1), Q('Q1b', 'B1', 'C1', 'B', in1), Q('Q2', 'C1', 'C2', 'E2'), Q('Q3', 'C2', 'C3', 'E3'), { type: 'D', p: [at('E3'), at('X')] }, Q('Q4', 'E2', 'X', 'GND'),
    high ? { type: 'I', p: [at('X'), at('GND')], value: loads * 40e-6 } : { type: 'I', p: [at('VCC'), at('X')], value: loads * 1.6e-3 }];
  c.dcOperatingPoint();
  const v = Object.fromEntries(Object.keys(NODE).map(n => [n, c.voltageAt(at(n))])), on = Object.fromEntries(c.els.filter(e => e.type === 'NPN').map(e => [e.name, Math.abs(e.ic) > 1e-5]));
  return { v, on, high, input: (5 - v.B1) / 4000, load: loads * (high ? 40e-6 : 1.6e-3) };
}

/** CMOS NOT, NAND or NOR: which switches are closed, and what they join the output to. */
export function cmos(gate, a, b) {
  const x = gate === 'NOT' ? 1 - a : gate === 'NAND' ? 1 - (a & b) : 1 - (a | b);
  return { x, p: gate === 'NOT' ? [!a] : [!a, !b], n: gate === 'NOT' ? [!!a] : [!!a, !!b] };
}

// Worst-case data-sheet values at 5 V: volts, and amperes for one input or one output.
export const FAMILIES = {
  '74': { voh: 2.4, vol: 0.4, vih: 2, vil: 0.8, ioh: 400e-6, iol: 16e-3, iih: 40e-6, iil: 1.6e-3 },
  '74LS': { voh: 2.7, vol: 0.5, vih: 2, vil: 0.8, ioh: 400e-6, iol: 8e-3, iih: 20e-6, iil: 400e-6 },
  '74HC': { voh: 4.9, vol: 0.1, vih: 3.5, vil: 1, ioh: 4e-3, iol: 4e-3, iih: 1e-6, iil: 1e-6 },
  '74HCT': { voh: 4.9, vol: 0.1, vih: 2, vil: 0.8, ioh: 4e-3, iol: 4e-3, iih: 1e-6, iil: 1e-6 },
};
export function interfacing(driver, load) {
  const d = FAMILIES[driver], l = FAMILIES[load], high = Math.floor(d.ioh / l.iih + 1e-9), low = Math.floor(d.iol / l.iil + 1e-9);
  return { d, l, nmh: d.voh - l.vih, nml: l.vil - d.vol, high, low, fanout: Math.min(high, low) };
}
