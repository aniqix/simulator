// MOSFET (level 1), JFET and the voltage-controlled switch, as branch currents for the engine's DEV part.
import { VT, junction, depletion, pnjlim, vcrit } from '../analog/engine.js';

const GMIN = 1e-12;
const row = (n, o = {}) => Array.from({ length: n }, (_, k) => o[k] ?? 0);
const diode = (v, is) => { const [i, g] = junction(v, is, VT); return [i + GMIN * v, g + GMIN]; };
const slow = (n, old, by) => old + Math.max(-by - Math.abs(old), Math.min(by + Math.abs(old), n - old));

/** Terminals drain, gate, source, bulk. Branches g-s, d-s, b-s, b-d, g-d. */
export function mosfet(m, W, L) {
  const pol = m.type === 'pmos' ? -1 : 1, beta = m.kp * W / (L - 2 * m.ld), vto = pol * m.vto, root = Math.sqrt(m.phi), cgs = m.cgso * W, cgd = m.cgdo * W, vc = vcrit(m.is, VT);
  const channel = (vgs, vds, vbs) => { // vds ≥ 0: current and its slopes
    const s = vbs <= 0 ? Math.sqrt(m.phi - vbs) : Math.max(0.01, root - vbs / (2 * root)), vth = vto + m.gamma * (s - root), dth = m.gamma * (vbs <= 0 ? -1 / (2 * s) : s > 0.01 ? -1 / (2 * root) : 0);
    const ov = vgs - vth, k = 1 + m.lambda * vds; if (ov <= 0) return [0, 0, 0, 0];
    const [id, gm, gd] = vds < ov ? [beta * (ov * vds - vds * vds / 2) * k, beta * vds * k, beta * ((ov - vds) * k + m.lambda * (ov * vds - vds * vds / 2))] : [beta / 2 * ov * ov * k, beta * ov * k, beta / 2 * ov * ov * m.lambda];
    return [id, gm, gd, -gm * dth];
  };
  return {
    pairs: [[1, 2], [0, 2], [3, 2], [3, 0], [1, 0]], charged: true,
    f(u) {
      const [gs, ds, bs, bd, gd] = u.map(v => pol * v), [ibs, gbs] = diode(bs, m.is), [ibd, gbd] = diode(bd, m.is); let id, d;
      if (ds >= 0) { const [i, gm, go, gb] = channel(gs, ds, bs); id = i; d = [gm, go + GMIN, gb]; }
      else { const [i, gm, go, gb] = channel(gs - ds, -ds, bs - ds); id = -i; d = [-gm, gm + go + gb + GMIN, -gb]; } // drain and source swapped
      const [qs, cs] = depletion(bs, m.cbs, m.pb, m.mj, m.fc), [qd, cd] = depletion(bd, m.cbd, m.pb, m.mj, m.fc);
      return { i: [0, pol * (id + GMIN * ds), pol * ibs, pol * ibd, 0], g: [row(5), row(5, d), row(5, { 2: gbs }), row(5, { 3: gbd }), row(5)], q: [cgs * u[0], 0, pol * qs, pol * qd, cgd * u[4]], c: [cgs, 0, cs, cd, cgd] };
    },
    lim: (k, n, old) => (k === 2 || k === 3 ? pol * pnjlim(pol * n, pol * old, VT, vc) : slow(n, old, k === 1 ? 3 : 1)),
  };
}

/** Terminals drain, gate, source. Branches g-s, g-d, d-s. */
export function jfet(m) {
  const pol = m.type === 'pjf' ? -1 : 1, vc = vcrit(m.is, VT);
  const channel = (vgs, vds) => {
    const ov = vgs - m.vto, k = 1 + m.lambda * vds; if (ov <= 0) return [0, 0, 0];
    return vds < ov ? [m.beta * vds * (2 * ov - vds) * k, 2 * m.beta * vds * k, m.beta * (2 * (ov - vds) * k + m.lambda * vds * (2 * ov - vds))] : [m.beta * ov * ov * k, 2 * m.beta * ov * k, m.beta * ov * ov * m.lambda];
  };
  return {
    pairs: [[1, 2], [1, 0], [0, 2]], charged: true,
    f(u) {
      const [gs, gd, ds] = u.map(v => pol * v), [i1, g1] = diode(gs, m.is), [i2, g2] = diode(gd, m.is), [q1, c1] = depletion(gs, m.cgs, m.pb, m.m, m.fc), [q2, c2] = depletion(gd, m.cgd, m.pb, m.m, m.fc);
      const [i, gm, go] = ds >= 0 ? channel(gs, ds) : channel(gd, -ds), s = Math.sign(ds) || 1;
      return { i: [pol * i1, pol * i2, pol * (s * i + GMIN * ds)], g: [[g1, 0, 0], [0, g2, 0], s > 0 ? [gm, 0, go + GMIN] : [0, -gm, go + GMIN]], q: [pol * q1, pol * q2, 0], c: [c1, c2, 0] };
    },
    lim: (k, n, old) => (k < 2 ? pol * pnjlim(pol * n, pol * old, VT, vc) : slow(n, old, 3)),
  };
}

/** Terminals a, b, control +, control −. The resistance goes smoothly from roff to ron between voff and von. */
export function vswitch({ ron, roff, von, voff }) {
  const lm = Math.log(Math.sqrt(ron * roff)), lr = Math.log(ron / roff), vm = (von + voff) / 2, vd = von - voff;
  return {
    pairs: [[2, 3], [0, 1]],
    f([c, v]) {
      const x = Math.max(-0.5, Math.min(0.5, (c - vm) / vd)), g = Math.exp(-(lm + lr * (1.5 * x - 2 * x ** 3))), dg = Math.abs(x) < 0.5 ? -g * lr * (1.5 - 6 * x * x) / vd : 0;
      return { i: [0, g * v], g: [[0, 0], [dg * v, g]] };
    },
  };
}
