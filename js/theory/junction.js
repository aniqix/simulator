// A silicon PN junction with sharp edges at 300 K. Doping in cm⁻³, lengths in µm, area 0.1 mm².
export const VT = 0.026, NI = 1.5e10;
const Q = 1.602e-19, EPS = 11.7 * 8.854e-14, AREA = 1e-3, CM = 1e4;

export function junction({ na, nd, v }) {
  const v0 = VT * Math.log(na * nd / NI ** 2), left = 0.05;
  const vj = Math.min(v, v0 - left);           // a bias this large leaves almost no barrier
  const barrier = v0 - vj, wcm = Math.sqrt(2 * EPS * barrier / Q * (1 / na + 1 / nd)), w = wcm * CM;
  const flood = NI / Math.min(na, nd) * Math.exp(v / VT / 2); // injected carriers against the doping: above 1 the current grows more slowly
  const is = AREA * Q * NI ** 2 * (5000 / na + 3200 / nd); // D/L of electrons and holes for a lifetime of 1 µs
  return { v0, barrier, w, xp: w * nd / (na + nd), xn: w * na / (na + nd), emax: 2 * barrier / wcm, is, i: is * (Math.exp(v / VT) - 1) / (1 + flood), n: 1 + flood / (2 + flood), flood, cj: EPS * AREA / wcm, limited: vj < v };
}

/** Field (V/cm, its size) and potential (V, zero in the P region) at x µm from the junction. */
export function inside(j, x) {
  if (x <= -j.xp) return { e: 0, phi: 0 };
  if (x >= j.xn) return { e: 0, phi: j.barrier };
  const f = x < 0 ? 1 + x / j.xp : 1 - x / j.xn, e = j.emax * f, half = (d) => j.emax * f * d * f / CM / 2;
  return { e, phi: x < 0 ? half(j.xp) : j.barrier - half(j.xn) };
}
