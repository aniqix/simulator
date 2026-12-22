// One FET with voltage-divider bias. Square law, flat curves (λ = 0). Currents in A.
export const kindOf = { enh: 'Enhancement MOSFET', dep: 'Depletion MOSFET', jfet: 'JFET' };
/** K and the gate voltage where the channel closes: VTH, or VP with K = IDSS / VP². part = 0.5 gives the weakest JFET of a type. */
export const device = (s, part = 1) => (s.kind === 'enh' ? { k: s.k * 1e-3, vt: s.vth } : { k: s.idss * 1e-3 / part / s.vp ** 2, vt: s.vp * part, jfet: s.kind === 'jfet' });
/** Drain current. A JFET gate cannot be driven above the source, because its junction then conducts. */
export function drain(d, vgs, vds) { const ov = (d.jfet ? Math.min(0, vgs) : vgs) - d.vt; return ov <= 0 ? 0 : vds >= ov ? d.k * ov * ov : d.k * (2 * ov - vds) * vds; }
/** Where the device and the resistors carry the same current. f falls as the current grows. */
function meet(f, hi) { let lo = 0; for (let n = 0; n < 50; n++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return (lo + hi) / 2; }

export function solve(s, part = 1) {
  const d = device(s, part), { vdd, rd, rs } = s, vg = vdd * s.r2 / (s.r1 + s.r2), rdc = rd + rs, rac = s.bypass ? rd : rdc;
  const dc = (v) => { const id = meet(i => drain(d, vg + v - i * rs, vdd - i * rdc) - i, vdd / rdc); return { id, vgs: vg + v - id * rs, vds: vdd - id * rdc }; };
  const q = dc(0), vs = q.id * rs, ov = (d.jfet ? Math.min(0, q.vgs) : q.vgs) - d.vt;
  /** The point reached when the input is v above its rest value. With a bypass capacitor the source stays where it is. */
  const at = (v) => { const p = s.bypass ? { id: meet(i => drain(d, vg + v - vs, vdd - vs - i * rd) - i, (vdd - vs) / rd), vgs: vg + v - vs } : dc(v), vds = s.bypass ? vdd - vs - p.id * rd : p.vds, o = p.vgs - d.vt; return { ...p, vds, limit: o <= 0 ? 'off' : d.jfet && p.vgs > 0 ? 'gate' : vds < o ? 'triode' : '' }; };
  const region = ov <= 0 ? 'off' : d.jfet && q.vgs > 1e-6 ? 'gate' : q.vds < ov ? 'triode' : 'sat', gm = region === 'sat' ? 2 * d.k * ov : 0;
  const edge = (-1 / rac + Math.sqrt(1 / rac ** 2 + 4 * d.k * (q.id + q.vds / rac))) / (2 * d.k); // VDS where the AC load line enters the triode region
  const down = Math.min(q.vds - edge, d.jfet ? (d.k * d.vt ** 2 - q.id) * rac : Infinity);
  return { ...q, d, vg, ov, region, gm, rdc, rac, at, down, up: q.id * rac, gain: -gm * rd / (1 + (s.bypass ? 0 : gm * rs)) };
}
