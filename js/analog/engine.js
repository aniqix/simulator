// Transient circuit solver: modified nodal analysis with Newton–Raphson for the non-linear
// parts. Time runs in TR-BDF2 steps (second order, so an LC circuit rings for as long as it
// should, and stable across switching edges) whose size follows the circuit. The diode and
// transistor equations are the ones PSpice uses, so a PSpice model can be put in as it is.

export const G = 20; // grid pitch (px)

export const TYPES = {
  wire: { n: 2, label: 'Wire' },
  R: { n: 2, label: 'Resistor', unit: 'Ω', def: { value: 1000 } },
  C: { n: 2, label: 'Capacitor', unit: 'F', def: { value: 1e-6 } },
  L: { n: 2, label: 'Inductor', unit: 'H', def: { value: 10e-3 } },
  V: { n: 2, label: 'DC voltage source', unit: 'V', def: { value: 5 } },
  AC: { n: 2, label: 'AC / signal source', unit: 'V', def: { amp: 5, freq: 1000, offset: 0, wave: 'sine' } },
  I: { n: 2, label: 'Current source', unit: 'A', def: { value: 1e-3 } },
  D: { n: 2, label: 'Diode', def: { model: 'si' } },
  LED: { n: 2, label: 'LED', def: { color: 'red' } },
  Z: { n: 2, label: 'Zener diode', unit: 'V', def: { vz: 5.1 } },
  SW: { n: 2, label: 'Switch', def: { closed: false } },
  VM: { n: 2, label: 'Voltmeter' },
  AM: { n: 2, label: 'Ammeter' },
  GND: { n: 1, label: 'Ground' },
  OA: { n: 3, label: 'Op-amp', def: { vsat: 13.5, flip: false } },
  NPN: { n: 3, label: 'NPN transistor', def: { beta: 100, flip: false } },
  PNP: { n: 3, label: 'PNP transistor', def: { beta: 100, flip: false } },
};

export const LED_COLORS = {
  red: { vf: 1.8, rgb: '#ff3b30' },
  green: { vf: 2.1, rgb: '#2fe36b' },
  yellow: { vf: 2.0, rgb: '#ffd60a' },
  blue: { vf: 3.0, rgb: '#3a8bff' },
  white: { vf: 3.1, rgb: '#f4f7ff' },
};

// terminal points of an element in px
export function terminals(e) {
  if (e.terms) return e.terms;
  const [x, y] = e.p[0];
  switch (e.type) {
    case 'GND': case 'DRV': return [[x, y]];
    case 'OA': {
      const f = e.flip ? -1 : 1;
      return [[x, y - G * f], [x, y + G * f], [x + 4 * G, y]]; // in-, in+, out
    }
    case 'NPN': case 'PNP': {
      const f = e.flip ? -1 : 1;
      return [[x, y], [x + 2 * G, y - 2 * G * f], [x + 2 * G, y + 2 * G * f]]; // base, collector, emitter
    }
    default: return [e.p[0], e.p[1]];
  }
}

const key = (p) => p[0] + ',' + p[1];

class UF {
  constructor() { this.p = new Map(); }
  find(x) {
    if (!this.p.has(x)) this.p.set(x, x);
    while (this.p.get(x) !== x) { this.p.set(x, this.p.get(this.p.get(x))); x = this.p.get(x); }
    return x;
  }
  union(a, b) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(ra, rb); }
}

function onSegment(p, a, b) {
  if (key(p) === key(a) || key(p) === key(b)) return false;
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > 1e-6) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const len = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > 0 && dot < len;
}

export function pnjlim(vnew, vold, vt, vcrit) {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    } else vnew = vt * Math.log(vnew / vt);
  }
  return vnew;
}

export const VT = 0.0258642; // kT/q at 27 °C, PSpice's default temperature

// ---------------------------------------------------------------- part models
// Parameter names and defaults are those of PSpice's .model D and .model NPN / PNP.
export const DIODE = { is: 1e-14, n: 1, rs: 0, ikf: 0, isr: 0, nr: 2, bv: 0, ibv: 1e-10, nbv: 1, ibvl: 0, nbvl: 1, tt: 0, cjo: 0, vj: 1, m: 0.5, fc: 0.5 };
export const BJT = { is: 1e-16, nf: 1, vaf: 0, ikf: 0, ise: 0, ne: 1.5, br: 1, nr: 1, var: 0, ikr: 0, isc: 0, nc: 2, rb: 0, rc: 0, re: 0, cje: 0, vje: 0.75, mje: 0.33, cjc: 0, vjc: 0.75, mjc: 0.33, tf: 0, tr: 0, fc: 0.5 };
const D1N4007 = { is: 14.11e-9, n: 1.984, rs: 0.03389, ikf: 94.81, bv: 1500, ibv: 10e-6, tt: 5.7e-6, cjo: 25.89e-12, vj: 0.3245, m: 0.44 };
const BC547 = { is: 1.8e-14, vaf: 80, ikf: 0.14, cje: 13e-12, cjc: 4e-12, tf: 0.64e-9, tr: 50e-9 };
export const BD139 = { is: 2.4e-13, vaf: 98, ikf: 1.2, cje: 293e-12, cjc: 49e-12, tf: 0.65e-9, tr: 50e-9 };

// The model of an element: its own PSpice parameters (e.m) when it has them, else the site's part.
function modelOf(e) {
  if (e.type === 'NPN' || e.type === 'PNP') return { ...BJT, ...(e.m || BC547), bf: e.m?.bf ?? e.beta };
  if (e.type === 'LED') { // Is is chosen so that 10 mA flows at the rated forward voltage
    const n = 2, vf = (LED_COLORS[e.color] || LED_COLORS.red).vf;
    return { ...DIODE, n, is: 0.01 / Math.exp(vf / (n * VT)) };
  }
  if (e.type === 'Z') { // shaped like the 1N750, with Vz at 10 mA; the soft knee belongs to low-voltage Zeners only
    const soft = e.vz < 6;
    return { ...DIODE, is: 0.88e-15, isr: 1.86e-9, rs: 0.25, bv: e.vz + (soft ? 0.0355 : 0.0285), ibv: 0.02, nbv: 1.7, ibvl: soft ? 0.002 : 0, nbvl: 15, cjo: 175e-12, vj: 0.75, m: 0.55 };
  }
  return { ...DIODE, ...(e.m || D1N4007) };
}

// is·(exp(v/nvt) − 1) and its slope. Above 10 A the curve goes on as a straight line, so a
// diode put straight across a supply still solves (and burns out in Realistic mode).
const IMAX = 10;
export function junction(v, is, nvt) {
  const vmax = nvt * Math.log(IMAX / is);
  if (v <= vmax) { const ex = is * Math.exp(v / nvt); return [ex - is, ex / nvt]; }
  return [IMAX - is + (IMAX / nvt) * (v - vmax), IMAX / nvt];
}
export const vcrit = (is, nvt) => Math.max(2 * nvt, nvt * Math.log(nvt / (Math.SQRT2 * is)));

// depletion charge and capacitance
export function depletion(v, cj, vj, m, fc) {
  if (!cj) return [0, 0];
  if (v < fc * vj) { const a = (1 - v / vj) ** -m; return [cj * vj / (1 - m) * (1 - a * (1 - v / vj)), cj * a]; }
  const f2 = (1 - fc) ** (1 + m), f3 = 1 - fc * (1 + m), v0 = fc * vj;
  return [cj * (vj / (1 - m) * (1 - (1 - fc) ** (1 - m)) + (f3 * (v - v0) + m / (2 * vj) * (v * v - v0 * v0)) / f2), cj / f2 * (f3 + m * v / vj)];
}

// diode at junction voltage v: current, conductance, charge, capacitance
export function diode(v, m) {
  let [i, g] = junction(v, m.is, m.n * VT);
  if (m.ikf && i > 0) { const k = Math.sqrt(m.ikf / (m.ikf + i)); g *= k * (1 - 0.5 * i / (m.ikf + i)); i *= k; }
  const [qj, cj] = depletion(v, m.cjo, m.vj, m.m, m.fc), q = m.tt * i + qj, c = m.tt * g + cj;
  if (m.isr) {
    const [ir, gr] = junction(v, m.isr, m.nr * VT), u = (1 - v / m.vj) ** 2 + 0.005, k = u ** (m.m / 2);
    i += ir * k; g += Math.max(0, gr * k - ir * m.m * k / u * (1 - v / m.vj) / m.vj);
  }
  if (m.bv) for (const [ib, nb] of [[m.ibv, m.nbv], [m.ibvl, m.nbvl]]) if (ib) { // reverse breakdown, zero at 0 V
    const [ir, gr] = junction(-(v + m.bv), ib, nb * VT); i -= ir + ib * (1 - Math.exp(-m.bv / (nb * VT))); g += gr;
  }
  return [i + 1e-12 * v, g + 1e-12, q, c];
}

// Gummel–Poon transistor in NPN polarity. Collector and base currents, their slopes with
// Vbe and Vbc, and the two stored charges.
export function bjt(vbe, vbc, m) {
  const [f, gf] = junction(vbe, m.is, m.nf * VT), [r, gr] = junction(vbc, m.is, m.nr * VT);
  const [f2, gf2] = m.ise ? junction(vbe, m.ise, m.ne * VT) : [0, 0], [r2, gr2] = m.isc ? junction(vbc, m.isc, m.nc * VT) : [0, 0];
  const q1 = 1 / Math.max(0.05, 1 - (m.vaf ? vbc / m.vaf : 0) - (m.var ? vbe / m.var : 0));
  const sq = Math.sqrt(1 + 4 * Math.max(0, (m.ikf ? f / m.ikf : 0) + (m.ikr ? r / m.ikr : 0)));
  const qb = q1 * (1 + sq) / 2, i = (f - r) / qb;
  const dE = (m.var ? q1 * qb / m.var : 0) + (m.ikf ? q1 * gf / (m.ikf * sq) : 0), dC = (m.vaf ? q1 * qb / m.vaf : 0) + (m.ikr ? q1 * gr / (m.ikr * sq) : 0);
  const [qe, ce] = depletion(vbe, m.cje, m.vje, m.mje, m.fc), [qc, cc] = depletion(vbc, m.cjc, m.vjc, m.mjc, m.fc);
  const g = 1e-12;
  return {
    ic: i - r / m.br - r2 - g * vbc, ib: f / m.bf + f2 + r / m.br + r2 + g * (vbe + vbc),
    cE: (gf - i * dE) / qb, cC: (-gr - i * dC) / qb - gr / m.br - gr2 - g, bE: gf / m.bf + gf2 + g, bC: gr / m.br + gr2 + g,
    qe: m.tf * f + qe, ce: m.tf * gf + ce, qc: m.tr * r + qc, cc: m.tr * gr + cc,
  };
}

// Op-amp: the output slews towards the input difference (741: 1 MHz gain-bandwidth product,
// 0.5 V/µs), leaks slowly to give a DC gain of 100 000, and is held between the rails.
// dy/dt = f(vd) − leak·y − pull·(y beyond a rail)
// The tiny input offset is what gets an oscillator going.
const AOL = 1e5, VOS = 1e-8;
function opamp(e, vd, y) {
  const sr = e.slew ?? 0.5e6, w = 2 * Math.PI * (e.gbw ?? 1e6), hi = e.vhi ?? e.vsat, lo = e.vlo ?? -e.vsat;
  const th = Math.tanh(w * (vd + VOS) / sr), over = y > hi ? hi : y < lo ? lo : null, pull = over == null ? 0 : sr * 1e3;
  return { f: sr * th, g: w * (1 - th * th), leak: w / AOL + pull, bias: pull * (over ?? 0) };
}

// TR-BDF2: a trapezoidal stage to t + γh, then a second-order backward stage to t + h
const GAM = 2 - Math.SQRT2, ERR = 2 * (-3 * GAM * GAM + 4 * GAM - 2) / (12 * (2 - GAM));
const NONLINEAR = /^(D|LED|Z|NPN|PNP|OA|NMOS|DEV)$/;

// Two general parts for netlists. DEV: branches between its terminals (e.pairs), where e.f(u) gives for the
// branch voltages u the branch currents i, the slopes g[branch][voltage], and optionally a charge q and
// capacitance c per branch. FN: a source controlled by voltages (terminals after the first two, in pairs)
// and by the currents of the elements in e.sense; e.f(u) gives [value, slopes]. e.volts tells a voltage
// source from a current source.
const branches = (e, v) => e.pairs.map(([p, q]) => v(e._n[p]) - v(e._n[q]));
const controls = (e, v, x) => { const u = []; for (let j = 2; j < e._n.length; j += 2) u.push(v(e._n[j]) - v(e._n[j + 1])); for (const s of e.sense) u.push(x[s._k]); return u; };
// where a control enters the matrix: [[column, sign], …]
const columns = (e, k) => { const nv = e._n.length / 2 - 1; return k < nv ? [[e._n[2 + 2 * k], 1], [e._n[3 + 2 * k], -1]] : [[e.sense[k - nv]._k, 1]]; };

// Solves A·x = b in place. A is a flat n × n array. Returns the sign of its determinant, 0 if
// it has no solution.
function solveLinear(A, b, n) {
  let sign = 1;
  for (let c = 0; c < n; c++) {
    let piv = c, best = Math.abs(A[c * n + c]);
    for (let r = c + 1; r < n; r++) { const v = Math.abs(A[r * n + c]); if (v > best) { best = v; piv = r; } }
    if (!(best > 1e-18)) return 0;
    if (piv !== c) {
      for (let k = c; k < n; k++) { const v = A[c * n + k]; A[c * n + k] = A[piv * n + k]; A[piv * n + k] = v; }
      const v = b[c]; b[c] = b[piv]; b[piv] = v; sign = -sign;
    }
    if (A[c * n + c] < 0) sign = -sign;
    const inv = 1 / A[c * n + c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] * inv;
      if (f === 0) continue;
      for (let k = c + 1; k < n; k++) A[r * n + k] -= f * A[c * n + k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r * n + k] * b[k];
    b[r] = s / A[r * n + r];
  }
  return sign;
}

export class Circuit {
  constructor() {
    this.els = [];
    this.t = 0;
    this.dt = 5e-6;
    this.dirty = true;
    this.error = null;
    this.warning = null;
  }

  // ---------------------------------------------------------------- topology
  compile() {
    const uf = new UF();
    const wires = this.els.filter(e => e.type === 'wire' || (e.type === 'SW' && e.closed));
    for (const w of wires) uf.union(key(w.p[0]), key(w.p[1]));
    // T-junctions: a terminal that lands in the middle of a wire joins it
    const allTerms = [];
    for (const e of this.els) for (const t of terminals(e)) allTerms.push(t);
    for (const w of this.els.filter(e => e.type === 'wire')) {
      for (const t of allTerms) if (onSegment(t, w.p[0], w.p[1])) uf.union(key(t), key(w.p[0]));
    }
    for (const e of this.els) for (const t of terminals(e)) uf.find(key(t));

    // ground
    const gnds = this.els.filter(e => e.type === 'GND');
    let groundRoot = gnds.length ? uf.find(key(gnds[0].p[0])) : null;
    for (const g of gnds.slice(1)) uf.union(key(g.p[0]), key(gnds[0].p[0]));
    if (gnds.length) groundRoot = uf.find(key(gnds[0].p[0]));
    this.warning = null;
    if (!groundRoot) {
      const src = this.els.find(e => e.type === 'V' || e.type === 'AC');
      if (src) { groundRoot = uf.find(key(terminals(src)[0])); this.warning = 'No ground symbol, so the negative side of the first source is treated as 0 V.'; }
    }

    const nodeIndex = new Map(); // root -> index (ground = -1)
    let n = 0;
    for (const [k] of uf.p) {
      const r = uf.find(k);
      if (nodeIndex.has(r)) continue;
      nodeIndex.set(r, r === groundRoot ? -1 : n++);
    }
    this.uf = uf;
    this.nodeIndex = nodeIndex;
    this.nNodes = n;
    const node = (p) => nodeIndex.get(uf.find(key(p)));

    // a series resistance inside a diode or transistor puts one more node behind that terminal
    this.stores = [];
    for (const e of this.els) {
      e._n = terminals(e).map(node);
      e._st ??= {};
      const s = e._st;
      if (e.type === 'D' || e.type === 'LED' || e.type === 'Z') {
        const m = e._m = modelOf(e);
        e._r = m.rs ? [[e._n[0], n, m.rs]] : [];
        e._i = [m.rs ? n++ : e._n[0], e._n[1]];
        s.c ??= {};
      } else if (e.type === 'NPN' || e.type === 'PNP') {
        const m = e._m = modelOf(e);
        e._r = []; e._i = [m.rb, m.rc, m.re].map((r, j) => { if (!r) return e._n[j]; e._r.push([e._n[j], n, r]); return n++; });
        s.be ??= {}; s.bc ??= {};
      } else if (e.type === 'DEV') { if (e.charged) s.cs ??= e.pairs.map(() => ({}));
      } else if (e.type === 'C' || e.type === 'L' || e.type === 'OA') { s.c ??= {}; if (e.type !== 'OA') this.stores.push(e); }
    }
    this.nNodes = n;
    // extra MNA rows for the elements whose current (op-amp: output) is an unknown
    let m = n;
    for (const e of this.els) e._k = /^(V|AC|AM|OA|L)$/.test(e.type) || e.volts ? m++ : -1;
    this.nonlinear = this.els.some(e => NONLINEAR.test(e.type) || e.nonlinear);
    this.opamps = this.els.some(e => e.type === 'OA');
    this.dynamic = this.stores.length > 0 || this.nonlinear;
    this.size = m;
    this.x = new Float64Array(m);
    this.A = new Float64Array(m * m);
    this.b = new Float64Array(m);
    this.fresh = true;
    this.dirty = false;
  }

  nodeOf(p) {
    if (this.dirty) this.compile();
    const r = this.uf.p.has(key(p)) ? this.uf.find(key(p)) : null;
    return r == null ? null : this.nodeIndex.get(r);
  }
  voltageAt(p) {
    let i = this.nodeOf(p);
    if (i == null) {
      const w = this.els.find(e => e.type === 'wire' && onSegment(p, e.p[0], e.p[1]));
      if (!w) return null;
      i = this.nodeOf(w.p[0]);
      if (i == null) return null;
    }
    return i < 0 ? 0 : this.x[i];
  }

  // Settle to the DC operating point: capacitors open, inductors shorted, sources at their
  // t = 0 value. Leaves the reactive state charged accordingly.
  dcOperatingPoint() {
    if (this.dirty) this.compile();
    this.dcMode = true;
    this.t = 0; this.a = 0; this.stage = 0;
    // chips and regulators react to the voltages they see, so give them a few rounds
    for (let i = 0; i < (this.beforeStep ? 6 : 1); i++) {
      this.beforeStep?.(this);
      let ok = this.newton(0, 200);
      if (!ok && !this.singular) { // bring the supplies up slowly instead
        this.x.fill(0);
        for (const e of this.els) for (const k of ['vd', 'vbe', 'vbc', 'vgs', 'vds', 'u']) delete e._st[k];
        for (let k = 1; k <= 20; k++) { this.scale = k / 20; ok = this.newton(0, 200); }
        this.scale = 1;
      }
    }
    this.commit(true);
    this.dcMode = false;
    this.fresh = true;
    this.finish();
  }
  sameNode(p, q) {
    if (this.dirty) this.compile();
    return this.uf.find(key(p)) === this.uf.find(key(q));
  }

  // The next moment after t at which a square, triangle or sawtooth source has a corner.
  nextEdge(t) {
    let next = Infinity;
    for (const e of this.els) {
      if (e.corner && this.tran) { next = Math.min(next, e.corner(t)); continue; }
      if (e.type !== 'AC' || !e.wave || e.wave === 'sine' || !(e.freq > 0)) continue;
      const T = 1 / e.freq / (e.wave === 'sawtooth' ? 1 : 2);
      if (T > this.dt / 32) next = Math.min(next, (Math.floor(t / T + 1e-6) + 1) * T);
    }
    return next;
  }

  sourceValue(e, t) {
    if (e.at && this.tran) return e.at(this.dcMode ? 0 : t); // a netlist source with its own waveform
    if (e.type === 'V' || e.type === 'I') return e.value;
    if (this.dcMode) return e.offset;
    const w = 2 * Math.PI * e.freq * t;
    const ph = (e.freq * t) % 1;
    let s;
    if (e.wave === 'square') s = ph < 0.5 ? 1 : -1;
    else if (e.wave === 'triangle') s = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;
    else if (e.wave === 'sawtooth') s = 2 * ph - 1;
    else s = Math.sin(w);
    return e.offset + e.amp * s;
  }

  // ---------------------------------------------------------------- one time step
  // Advances by dt. Inside, it takes as many smaller steps as the circuit needs: fine after an
  // edge or while something rings fast, long when little happens.
  step() {
    if (this.dirty) this.compile();
    const dt = this.dt, end = this.t + dt;
    if (!this.dynamic) { // resistors and sources only: nothing remembers the past
      this.beforeStep?.(this);
      this.a = 0; this.stage = 0;
      if (!this.newton(end, 1)) return false;
      this.t = end; this.finish();
      return true;
    }
    let hmax = dt;
    for (const e of this.els) if ((e.type === 'AC' || e.at) && e.freq > 0) hmax = Math.min(hmax, 1 / (40 * e.freq));
    hmax = Math.max(hmax, dt / 64);
    const hmin = this.hmin ?? dt / 256;
    let budget = 1000;
    while (end - this.t > dt * 1e-6) {
      if (this.beforeStep?.(this)) this.fresh = true;
      if (this.fresh) { // two very short backward-Euler steps carry the circuit over a jump
        this.fresh = false; this.h = hmax / 16;
        for (let i = 0; i < 2; i++) { if (!this.advance(dt * 1e-6, true) && this.singular) return false; this.commit(); }
        this.sign0 = this.sign;
      }
      const edge = this.nextEdge(this.t), stop = Math.min(end, edge), left = stop - this.t;
      let h = Math.min(this.h, hmax), ratio;
      if (h > left / 1.01) h = left; else if (h > left / 2) h = left / 2;
      for (;;) {
        const ok = this.advance(h, false, h === left && edge <= end);
        if (this.singular) return false;
        ratio = ok ? this.localError(h) : 100;
        // With positive feedback a long step can land on the balance point between the rails,
        // where no real op-amp stays. The determinant then has the wrong sign: go slower.
        if (ok && this.opamps && this.sign !== this.sign0 && h > 2e-8 && budget-- > 0) ratio = 64;
        else if (ratio <= 1 || h <= hmin) break;
        h *= Math.max(0.1, 0.8 * ratio ** (-1 / 3));
        this.x.set(this.x0);
        for (const e of this.els) if (e._st.op) Object.assign(e._st, e._st.op);
      }
      this.commit();
      this.h = Math.max(h === left ? Math.min(this.h, hmax) : 0, h * Math.min(4, 0.8 * Math.max(ratio, 1e-3) ** (-1 / 3)));
      if (h === left) { this.t = stop; if (edge <= end) { this.t += edge * 1e-9; this.fresh = true; } }
      if (this.beforeStep) this.finish();
    }
    this.t = end;
    this.finish();
    return true;
  }

  // One integration step of length h from the committed state; `before` reads the sources just
  // before an edge that lies at the end of the step.
  advance(h, euler, before) {
    const t = this.t;
    (this.x0 ??= new Float64Array(0)).length === this.size ? this.x0.set(this.x) : (this.x0 = this.x.slice());
    this.tNew = t + h; this.h0 = h;
    if (euler) { this.a = 1 / h; this.stage = 0; return this.newton(t + h, 60); }
    this.a = 2 / (GAM * h); this.stage = 1;
    if (!this.newton(t + GAM * h, 30)) return false;
    for (const c of this.slots()) { c.q1 = c.q; c.i1 = c.i; }
    this.stage = 2;
    return this.newton(before ? t + h * (1 - 1e-9) : t + h, 30);
  }

  *slots() { for (const e of this.els) { const s = e._st; if (s.c) yield s.c; if (s.be) { yield s.be; yield s.bc; } if (s.cs) yield* s.cs; } }

  // the part of dq/dt = a·q − past that comes from earlier in time
  past(c) {
    if (this.dcMode) return 0;
    if (this.stage === 0) return this.a * (c.q0 ?? 0);
    if (this.stage === 1) return this.a * (c.q0 ?? 0) + (c.i0 ?? 0);
    return (c.q1 / (GAM * (1 - GAM)) - (c.q0 ?? 0) * (1 - GAM) / GAM) / this.h0;
  }

  // Estimated error of the step just taken, as a multiple of what is allowed (0.02 % of the
  // recent swing of each capacitor voltage and inductor current).
  localError(h) {
    let worst = 0;
    for (const e of this.stores) {
      const c = e._st.c, err = Math.abs(ERR * h * ((c.i0 ?? 0) / GAM - c.i1 / (GAM * (1 - GAM)) + c.i / (1 - GAM)));
      const swing = Math.max(Math.abs(c.q - (c.mid ?? 0)), c.swing ?? 0);
      worst = Math.max(worst, err / (2e-4 * swing + (e.type === 'L' ? 1e-8 : 1e-5) * e.value));
    }
    return worst;
  }

  // accept the state the last solve found
  commit(dc) {
    if (dc) for (const c of this.slots()) { c.i = 0; c.mid = c.q; c.swing = 0; }
    else {
      this.t = this.tNew;
      for (const e of this.stores) { const c = e._st.c, d = c.q - (c.mid ?? 0); c.swing = Math.max(Math.abs(d), (c.swing ?? 0) * 0.995); c.mid = (c.mid ?? 0) + 0.01 * d; }
    }
    for (const c of this.slots()) { c.q0 = c.q; c.i0 = c.i; }
    for (const e of this.els) { const s = e._st; if (s.vd != null) s.op = { vd: s.vd }; else if (s.vbe != null) s.op = { vbe: s.vbe, vbc: s.vbc }; else if (s.vgs != null) s.op = { vgs: s.vgs, vds: s.vds }; else if (s.u) s.op = { u: s.u }; }
  }

  // Newton–Raphson at time t. Returns true when it converged.
  newton(t, maxIter) {
    const N = this.size, nn = this.nNodes, x = this.x, A = this.A, b = this.b, al = this.a;
    const v = (i) => (i < 0 ? 0 : x[i]);
    const addG = (i, j, g) => { if (i >= 0 && j >= 0) A[i * N + j] += g; };
    const cond = (p, q, g) => { addG(p, p, g); addG(q, q, g); addG(p, q, -g); addG(q, p, -g); };
    const inj = (i, cur) => { if (i >= 0) b[i] += cur; }; // current injected into node i
    this.singular = false;
    for (let iter = 0; iter < maxIter; iter++) {
      A.fill(0); b.fill(0);
      for (let i = 0; i < nn; i++) A[i * N + i] += 1e-12; // gmin to ground keeps floating nodes solvable
      for (const e of this.els) {
        const [a, c, d] = e._n, s = e._st;
        switch (e.type) {
          case 'R': cond(a, c, 1 / Math.max(e.value, 1e-6)); break;
          case 'DRV': { const g = 1 / e.r; addG(a, a, g); inj(a, g * e.value); break; }
          case 'VM': cond(a, c, 1e-9); break;
          case 'I': { const i = this.sourceValue(e, t) * (this.scale ?? 1); inj(a, -i); inj(c, i); break; }
          case 'C': { const p = this.past(s.c); cond(a, c, al * e.value); inj(a, p); inj(c, -p); break; }
          case 'L': { // v = d(L·i)/dt, with 1 µΩ so that a loop of inductors stays solvable
            const k = e._k;
            addG(a, k, 1); addG(c, k, -1); addG(k, a, 1); addG(k, c, -1);
            A[k * N + k] -= al * e.value + 1e-6; b[k] = -this.past(s.c);
            for (const [o, M] of e.coupled || []) A[k * N + o._k] -= al * M;
            break;
          }
          case 'V': case 'AC': case 'AM': { // a = negative, c = positive
            const k = e._k;
            addG(c, k, 1); addG(k, c, 1); addG(a, k, -1); addG(k, a, -1);
            b[k] = e.type === 'AM' ? 0 : this.sourceValue(e, t) * (this.scale ?? 1);
            break;
          }
          case 'D': case 'LED': case 'Z': {
            const vd = s.vd ?? 0, [i, g, q, cap] = diode(vd, e._m), [p, n] = e._i;
            const geq = g + al * cap, ieq = i + al * q - this.past(s.c) - geq * vd;
            for (const [j, k, r] of e._r) cond(j, k, 1 / r);
            cond(p, n, geq); inj(p, -ieq); inj(n, ieq);
            break;
          }
          case 'NPN': case 'PNP': { // nodes: base, collector, emitter
            const pol = e.type === 'NPN' ? 1 : -1, vbe = s.vbe ?? 0, vbc = s.vbc ?? 0, m = bjt(vbe, vbc, e._m), [B, C, E] = e._i;
            const jbe = al * m.qe - this.past(s.be), jbc = al * m.qc - this.past(s.bc);
            const cE = m.cE, cC = m.cC - al * m.cc, bE = m.bE + al * m.ce, bC = m.bC + al * m.cc;
            const kC = pol * (m.ic - jbc - cE * vbe - cC * vbc), kB = pol * (m.ib + jbe + jbc - bE * vbe - bC * vbc);
            for (const [j, k, r] of e._r) cond(j, k, 1 / r);
            addG(C, B, cE + cC); addG(C, C, -cC); addG(C, E, -cE); inj(C, -kC);
            addG(B, B, bE + bC); addG(B, C, -bC); addG(B, E, -bE); inj(B, -kB);
            addG(E, B, -(cE + cC + bE + bC)); addG(E, C, cC + bC); addG(E, E, cE + bE); inj(E, kC + kB);
            break;
          }
          case 'NMOS': {
            const vgs = s.vgs ?? 0, vds = s.vds ?? 0, m = nmos(vgs, vds, e), k0 = m.id - m.gm * vgs - m.gds * vds;
            cond(c, d, 1e-9);
            addG(c, a, m.gm); addG(c, c, m.gds); addG(c, d, -(m.gm + m.gds)); inj(c, -k0);
            addG(d, a, -m.gm); addG(d, c, -m.gds); addG(d, d, m.gm + m.gds); inj(d, k0);
            break;
          }
          case 'DEV': {
            const u = s.u ?? e.pairs.map(() => 0), m = e.f(u);
            e.pairs.forEach(([p, q], j) => {
              const P = e._n[p], Q = e._n[q]; let ieq = m.i[j];
              for (let k = 0; k < u.length; k++) {
                const g = m.g[j][k] + (s.cs && j === k ? al * m.c[j] : 0); if (!g) continue;
                const [p2, q2] = e.pairs[k], P2 = e._n[p2], Q2 = e._n[q2]; addG(P, P2, g); addG(P, Q2, -g); addG(Q, P2, -g); addG(Q, Q2, g); ieq -= g * u[k];
              }
              if (s.cs) ieq += al * m.q[j] - this.past(s.cs[j]);
              inj(P, -ieq); inj(Q, ieq);
            });
            break;
          }
          case 'FN': {
            const u = s.u ?? controls(e, () => 0, x).map(() => 0), [f, g] = e.f(u), k = e._k; let f0 = f;
            if (e.volts) { addG(a, k, 1); addG(c, k, -1); addG(k, a, 1); addG(k, c, -1); }
            g.forEach((gj, j) => { f0 -= gj * u[j]; for (const [col, sign] of columns(e, j)) { if (e.volts) addG(k, col, -gj * sign); else { addG(a, col, gj * sign); addG(c, col, -gj * sign); } } });
            if (e.volts) b[k] = f0; else { inj(a, -f0); inj(c, f0); }
            break;
          }
          case 'OA': { // in- a, in+ c, out d; the row is scaled so that the output has weight 1
            const k = e._k, vd = s.vd ?? 0, y = v(d), o = opamp(e, vd, y), w = 1 / (al + o.leak);
            addG(d, k, 1); addG(k, d, 1); addG(k, c, -o.g * w); addG(k, a, o.g * w);
            b[k] = (o.f - o.g * vd + o.bias + this.past(s.c)) * w;
            break;
          }
        }
      }
      this.sign = solveLinear(A, b, N);
      if (!this.sign) { this.singular = true; this.error = 'The circuit cannot be solved. Look for a voltage source shorted by a wire, or two sources in parallel.'; return false; }

      // take the new voltages, but let each junction move only as far as its curve allows
      let moved = false;
      for (let i = 0; i < N; i++) { if (Math.abs(b[i] - x[i]) > 1e-6 + 1e-6 * Math.abs(b[i])) moved = true; x[i] = b[i]; }
      for (const e of this.els) {
        const [a, c, d] = e._n, s = e._st;
        if (e.type === 'D' || e.type === 'LED' || e.type === 'Z') {
          const m = e._m, old = s.vd ?? 0, nvt = m.n * VT, nr = m.nbv * VT;
          let vn = v(e._i[0]) - v(e._i[1]);
          if (m.bv && vn < -m.bv + 10 * nr) vn = -m.bv - pnjlim(-vn - m.bv, -old - m.bv, nr, vcrit(m.ibv, nr));
          else vn = pnjlim(vn, old, nvt, vcrit(m.is, nvt));
          if (Math.abs(vn - old) > 1e-6) moved = true;
          s.vd = vn;
        } else if (e.type === 'NPN' || e.type === 'PNP') {
          const pol = e.type === 'NPN' ? 1 : -1, [B, C, E] = e._i, vc = vcrit(e._m.is, VT);
          const be = pnjlim(pol * (v(B) - v(E)), s.vbe ?? 0, VT, vc), bc = pnjlim(pol * (v(B) - v(C)), s.vbc ?? 0, VT, vc);
          if (Math.abs(be - (s.vbe ?? 0)) > 1e-6 || Math.abs(bc - (s.vbc ?? 0)) > 1e-6) moved = true;
          s.vbe = be; s.vbc = bc;
        } else if (e.type === 'NMOS') {
          const og = s.vgs ?? 0, od = s.vds ?? 0;
          s.vgs = og + Math.max(-1, Math.min(1, v(a) - v(d) - og)); s.vds = od + Math.max(-3, Math.min(3, v(c) - v(d) - od));
          if (Math.abs(s.vgs - og) > 1e-6 || Math.abs(s.vds - od) > 1e-6) moved = true;
        } else if (e.type === 'DEV') {
          const old = s.u ?? e.pairs.map(() => 0), now = branches(e, v);
          s.u = now.map((n, k) => (e.lim ? e.lim(k, n, old[k]) : n));
          if (s.u.some((n, k) => Math.abs(n - old[k]) > 1e-6 + 1e-6 * Math.abs(n) || Math.abs(n - now[k]) > 1e-6 + 1e-6 * Math.abs(n))) moved = true;
        } else if (e.type === 'FN') s.u = controls(e, v, x);
        else if (e.type === 'OA') {
          // the input stage is a tanh: limit the step in its argument unless both ends sit deep on one side
          const k = 2 * Math.PI * (e.gbw ?? 1e6) / (e.slew ?? 0.5e6), old = (s.vd ?? 0) * k, now = (v(c) - v(a)) * k;
          const far = Math.abs(now - old) > 3 && !(Math.abs(old) > 3 && Math.abs(now) > 3 && Math.sign(old) === Math.sign(now));
          s.vd = (far ? old + Math.sign(now - old) * 3 : now) / k;
          if (Math.abs(s.vd * k - old) > 1e-6) moved = true;
        }
      }
      if (!moved || !this.nonlinear) { this.store(); this.error = null; return true; }
    }
    this.store();
    return maxIter === 1;
  }

  // charge and current of everything that stores energy, at the solution just found
  store() {
    const x = this.x, v = (i) => (i < 0 ? 0 : x[i]), set = (c, q) => { c.q = q; c.i = this.a * q - this.past(c); };
    for (const e of this.els) {
      const s = e._st, [a, c, d] = e._n;
      if (e.type === 'C') set(s.c, e.value * (v(a) - v(c)));
      else if (e.type === 'L') set(s.c, e.value * x[e._k] + (e.coupled ? e.coupled.reduce((q, [o, M]) => q + M * x[o._k], 0) : 0));
      else if (e.type === 'OA') set(s.c, v(d));
      else if (s.c) set(s.c, diode(s.vd ?? 0, e._m)[2]);
      else if (s.be) { const m = bjt(s.vbe ?? 0, s.vbc ?? 0, e._m); set(s.be, m.qe); set(s.bc, m.qc); }
      else if (s.cs) { const { q } = e.f(s.u ?? e.pairs.map(() => 0)); s.cs.forEach((k, j) => set(k, q[j])); }
    }
  }

  // branch currents and voltages, as the meters and labels show them
  finish() {
    const x = this.x, v = (i) => (i < 0 ? 0 : x[i]);
    for (const e of this.els) {
      const [a, c] = e._n, s = e._st, vab = v(a) - v(c);
      switch (e.type) {
        case 'R': e.cur = vab / Math.max(e.value, 1e-6); break;
        case 'DRV': e.cur = (e.value - v(a)) / e.r; break;
        case 'C': e.cur = s.c.i; break;
        case 'L': e.cur = x[e._k]; break;
        case 'V': case 'AC': case 'AM': case 'OA': e.cur = -x[e._k]; break;
        case 'I': e.cur = this.sourceValue(e, this.t); break;
        case 'DEV': { const { i } = e.f(s.u ?? e.pairs.map(() => 0)); e.branch = i.map((k, j) => k + (s.cs?.[j].i ?? 0)); e.cur = e.branch[0]; break; }
        case 'FN': e.cur = e.volts ? x[e._k] : e.f(controls(e, v, x))[0]; break;
        case 'D': case 'LED': case 'Z': e.cur = diode(s.vd ?? 0, e._m)[0] + (s.c.i ?? 0); break;
        case 'SW': e.cur = e.closed ? null : 0; break;
        case 'NMOS': e.cur = e.ic = nmos(s.vgs ?? 0, s.vds ?? 0, e).id; break;
        case 'NPN': case 'PNP': {
          const pol = e.type === 'NPN' ? 1 : -1, m = bjt(s.vbe ?? 0, s.vbc ?? 0, e._m);
          e.cur = e.ic = pol * (m.ic - (s.bc.i ?? 0)); e.ib = pol * (m.ib + (s.be.i ?? 0) + (s.bc.i ?? 0));
          break;
        }
        default: e.cur = 0;
      }
      e.volt = vab;
      if (e.type === 'VM') e.reading = -vab;
    }
  }

  reset() {
    this.t = 0;
    for (const e of this.els) { e._st = {}; e.cur = 0; e.volt = 0; }
    this.dirty = true;
  }
}

// Square-law n-channel MOSFET. Returns drain current and its derivatives.
function nmos(vgs, vds, e) {
  const K = e.k ?? 2, Vt = e.vt ?? 3, lam = 0.01;
  let g = vgs, ds = vds, flip = false;
  if (vds < 0) { flip = true; g = vgs - vds; ds = -vds; }
  const vov = g - Vt;
  let id = 0, gm = 0, gds = 0;
  if (vov > 0) {
    const cl = 1 + lam * ds;
    if (ds < vov) { id = K * (2 * vov * ds - ds * ds) * cl; gm = 2 * K * ds * cl; gds = K * (2 * vov - 2 * ds) * cl + K * (2 * vov * ds - ds * ds) * lam; }
    else { id = K * vov * vov * cl; gm = 2 * K * vov * cl; gds = K * vov * vov * lam; }
  }
  if (flip) return { id: -id, gm: -gm, gds: gm + gds };
  return { id, gm, gds };
}

// ---------------------------------------------------------------- small-signal AC analysis
// Linearises every part at the operating point the circuit is in now (run
// dcOperatingPoint first), then solves the complex MNA system at each frequency with
// `src` as a 1 V AC source and every other source set to zero. Op-amps get a single-pole
// open-loop gain, junctions and transistors their charge storage.
export function acSweep(c, src, freqs, points) {
  if (c.dirty) c.compile();
  const idx = points.map(p => c.nodeOf(p));
  return freqs.map(f => { const x = acSolve(c, f, (e) => (e === src ? [1, 0] : null)); return { f, v: idx.map(i => (x && i != null && i >= 0 ? [x.re[i], x.im[i]] : [0, 0])) }; });
}

/** The complex solution at frequency f. drive(e) gives a V, AC or I source its [real, imaginary] value; push = [p, q] sends 1 A into point p and out of q. */
export function acSolve(c, f, drive, push) {
  if (c.dirty) c.compile();
  const N = c.size, nn = c.nNodes, w = 2 * Math.PI * f;
  const Ar = Array.from({ length: N }, () => new Float64Array(N)), Ai = Array.from({ length: N }, () => new Float64Array(N));
  const br = new Float64Array(N), bi = new Float64Array(N);
  const add = (i, j, gr, gi = 0) => { if (i >= 0 && j >= 0) { Ar[i][j] += gr; Ai[i][j] += gi; } };
  const y = (a, b, gr, gi = 0) => { add(a, a, gr, gi); add(b, b, gr, gi); add(a, b, -gr, -gi); add(b, a, -gr, -gi); };
  for (let i = 0; i < nn; i++) Ar[i][i] += 1e-12;
  for (const e of c.els) {
    const [a, b, d] = e._n, s = e._st;
    switch (e.type) {
      case 'R': y(a, b, 1 / Math.max(e.value, 1e-6)); break;
      case 'C': y(a, b, 0, w * e.value); break;
      case 'L': { const k = e._k; add(a, k, 1); add(b, k, -1); add(k, a, 1); add(k, b, -1); add(k, k, -1e-6, -w * e.value); for (const [o, M] of e.coupled || []) add(k, o._k, 0, -w * M); break; }
      case 'I': { const [r, i] = drive(e) || [0, 0]; if (a >= 0) { br[a] -= r; bi[a] -= i; } if (b >= 0) { br[b] += r; bi[b] += i; } break; }
      case 'DEV': {
        const m = e.f(s.u ?? e.pairs.map(() => 0));
        e.pairs.forEach(([p, q], j) => e.pairs.forEach(([p2, q2], k) => { const g = m.g[j][k], cap = s.cs && j === k ? w * m.c[j] : 0, [P, Q, P2, Q2] = [p, q, p2, q2].map(t => e._n[t]); add(P, P2, g, cap); add(P, Q2, -g, -cap); add(Q, P2, -g, -cap); add(Q, Q2, g, cap); }));
        break;
      }
      case 'FN': {
        const k = e._k, g = e.f(s.u ?? controls(e, () => 0, c.x).map(() => 0))[1];
        if (e.volts) { add(a, k, 1); add(b, k, -1); add(k, a, 1); add(k, b, -1); }
        g.forEach((gj, j) => { for (const [col, sign] of columns(e, j)) { if (e.volts) add(k, col, -gj * sign); else { add(a, col, gj * sign); add(b, col, -gj * sign); } } });
        break;
      }
      case 'DRV': add(a, a, 1 / e.r); break;
      case 'VM': y(a, b, 1e-9); break;
      case 'V': case 'AC': case 'AM': {
        const k = e._k;
        if (b >= 0) { Ar[b][k] += 1; Ar[k][b] += 1; }
        if (a >= 0) { Ar[a][k] -= 1; Ar[k][a] -= 1; }
        [br[k], bi[k]] = drive(e) || [0, 0];
        break;
      }
      case 'D': case 'LED': case 'Z': {
        const [, g, , cap] = diode(s.vd ?? 0, e._m);
        for (const [j, k, r] of e._r) y(j, k, 1 / r);
        y(e._i[0], e._i[1], g, w * cap);
        break;
      }
      case 'NPN': case 'PNP': {
        const m = bjt(s.vbe ?? 0, s.vbc ?? 0, e._m), [B, C, E] = e._i;
        for (const [j, k, r] of e._r) y(j, k, 1 / r);
        y(B, E, m.bE, w * m.ce); y(B, C, m.bC, w * m.cc);
        add(C, B, m.cE + m.cC + m.bC); add(C, C, -(m.cC + m.bC)); add(C, E, -m.cE);
        add(E, B, -(m.cE + m.cC + m.bC)); add(E, C, m.cC + m.bC); add(E, E, m.cE);
        break;
      }
      case 'NMOS': {
        const m = nmos(s.vgs ?? 0, s.vds ?? 0, e);
        y(b, d, 1e-9);
        add(b, a, m.gm); add(b, b, m.gds); add(b, d, -(m.gm + m.gds));
        add(d, a, -m.gm); add(d, b, -m.gds); add(d, d, m.gm + m.gds);
        break;
      }
      case 'OA': {
        // (jw + leak)·out = g·(v+ − v−)
        const k = e._k, o = opamp(e, s.vd ?? 0, d < 0 ? 0 : c.x[d]), den = w * w + o.leak * o.leak;
        const gRe = o.g * o.leak / den, gIm = -o.g * w / den;
        if (d >= 0) { Ar[d][k] += 1; Ar[k][d] += 1; }
        if (b >= 0) { Ar[k][b] -= gRe; Ai[k][b] -= gIm; }
        if (a >= 0) { Ar[k][a] += gRe; Ai[k][a] += gIm; }
        break;
      }
    }
  }
  if (push) push.forEach((p, k) => { const i = c.nodeOf(p); if (i >= 0) br[i] += k ? -1 : 1; });
  return solveComplex(Ar, Ai, br, bi);
}

/** Currents of an element in an AC solution, as [real, imaginary]: a transistor gives [collector, base], a DEV its branches, the rest one current. */
export function acCurrents(c, e, x, f, drive) {
  const w = 2 * Math.PI * f, [a, b] = e._n, s = e._st, at = (i) => (i < 0 ? [0, 0] : [x.re[i], x.im[i]]);
  const over = (p, q) => { const P = at(p), Q = at(q); return [P[0] - Q[0], P[1] - Q[1]]; }, times = ([r, i], g, cap = 0) => [r * g - i * cap, i * g + r * cap], sum = (...z) => z.reduce(([r, i], [r2, i2]) => [r + r2, i + i2], [0, 0]);
  switch (e.type) {
    case 'R': return [times(over(a, b), 1 / Math.max(e.value, 1e-6))];
    case 'C': return [times(over(a, b), 0, w * e.value)];
    case 'I': return [drive(e) || [0, 0]];
    case 'D': { const [, g, , cap] = diode(s.vd ?? 0, e._m); return [times(over(...e._i), g, w * cap)]; }
    case 'NPN': case 'PNP': {
      const m = bjt(s.vbe ?? 0, s.vbc ?? 0, e._m), [B, C, E] = e._i, be = over(B, E), bc = over(B, C);
      return [sum(times(be, m.cE), times(bc, m.cC, -w * m.cc)), sum(times(be, m.bE, w * m.ce), times(bc, m.bC, w * m.cc))];
    }
    case 'DEV': { const m = e.f(s.u ?? e.pairs.map(() => 0)), u = e.pairs.map(([p, q]) => over(e._n[p], e._n[q])); return e.pairs.map((_, j) => sum(...u.map((v, k) => times(v, m.g[j][k], s.cs && j === k ? w * m.c[j] : 0)))); }
    case 'FN': if (!e.volts) return [sum(...e.f(s.u)[1].map((g, j) => times(sum(...columns(e, j).map(([col, sign]) => times(at(col), sign))), g)))];
    // falls through
    default: return [e._k >= 0 ? at(e._k) : [0, 0]];
  }
}

function solveComplex(Ar, Ai, br, bi) {
  const n = br.length;
  for (let c = 0; c < n; c++) {
    let piv = c, best = 0;
    for (let r = c; r < n; r++) { const m = Ar[r][c] * Ar[r][c] + Ai[r][c] * Ai[r][c]; if (m > best) { best = m; piv = r; } }
    if (best < 1e-36) return null;
    if (piv !== c) { [Ar[c], Ar[piv]] = [Ar[piv], Ar[c]]; [Ai[c], Ai[piv]] = [Ai[piv], Ai[c]]; [br[c], br[piv]] = [br[piv], br[c]]; [bi[c], bi[piv]] = [bi[piv], bi[c]]; }
    const pr = Ar[c][c], pi = Ai[c][c], pm = pr * pr + pi * pi;
    for (let r = c + 1; r < n; r++) {
      const ar = Ar[r][c], ai = Ai[r][c];
      if (!ar && !ai) continue;
      const fr = (ar * pr + ai * pi) / pm, fi = (ai * pr - ar * pi) / pm; // f = A[r][c] / A[c][c]
      for (let k = c; k < n; k++) {
        const cr = Ar[c][k], ci = Ai[c][k];
        Ar[r][k] -= fr * cr - fi * ci; Ai[r][k] -= fr * ci + fi * cr;
      }
      br[r] -= fr * br[c] - fi * bi[c]; bi[r] -= fr * bi[c] + fi * br[c];
    }
  }
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sr = br[r], si = bi[r];
    for (let k = r + 1; k < n; k++) { sr -= Ar[r][k] * re[k] - Ai[r][k] * im[k]; si -= Ar[r][k] * im[k] + Ai[r][k] * re[k]; }
    const pr = Ar[r][r], pi = Ai[r][r], pm = pr * pr + pi * pi;
    re[r] = (sr * pr + si * pi) / pm; im[r] = (si * pr - sr * pi) / pm;
  }
  return { re, im };
}
