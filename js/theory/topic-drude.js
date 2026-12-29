// Drude's metal: electrons fly freely, lose their direction at random, and drift slowly in a field.
import { el, fmtSI, slider } from '../shared/site.js';
import { legend, worked, layout, autosize, plot, player, panes, fix, num } from './kit.js';

export const Q = 1.602e-19, ME = 9.109e-31;
/** e field in V/m, tau in s, n per m³. */
export const drude = ({ e, tau, n }) => { const mu = Q * tau / ME, sigma = n * Q * mu; return { mu, v: mu * e, sigma, rho: 1 / sigma, j: sigma * e }; };
const sup = (e) => String(e).replace('-', '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]), sci = (v, d = 2) => { if (!v) return '0'; const e = Math.floor(Math.log10(Math.abs(v)) + 1e-9); return `${num(v / 10 ** e, d + 1)} × 10${sup(e)}`; };
const COUNT = 48, FAST = 110, STEP = 1.1;

export function mount(host) {
  const s = { e: 4, tau: 2.5, n: 8.5 }, table = el('div'), set = (k) => (v) => { s[k] = v; if (k !== 'n') fresh(); draw(); };
  const ui = layout(host, { controls: [slider('Field E', s.e, -10, 10, 0.5, (v) => `${num(v)} V/m`, set('e')), slider('Scattering time τ', s.tau, 0.5, 5, 0.1, (v) => `${num(v)} × 10⁻¹⁴ s`, set('tau')), slider('Electrons per m³', s.n, 1, 20, 0.1, (v) => `${num(v)} × 10²⁸`, set('n'))], more: [table, el('div', {}, el('p', { class: 'hint' }, 'The picture slows time down enormously and makes the drift much larger than it is. In copper the electrons move at about 10⁶ m/s between collisions, while the drift is only millimetres per second. The starting values are those of copper at room temperature.'), el('p', { class: 'hint' }, 'Drude’s two rules: in a short time dt an electron scatters with probability dt/τ, and right after scattering its average momentum is 0. They explain Ohm’s law, but not the heat capacity of the electrons, which needs quantum statistics.'))] });
  let last = 0, seen = [], move = () => {}, W, H; const swarm = Array.from({ length: COUNT }, () => ({ x: Math.random(), y: Math.random(), vx: 0, vy: 0, hit: 0 }));
  const turn = (o) => { const a = Math.random() * 2 * Math.PI; o.vx = FAST * Math.cos(a); o.vy = FAST * Math.sin(a); o.hit = 0.25; }; swarm.forEach(turn);
  const fresh = () => { seen = []; }; let trail = [];
  ui.head.append(legend([['k-electron', 'Electrons'], ['k-a', 'Path of one electron'], ['k-ink', 'Average velocity of those drawn'], ['k-dash', 'Drude’s value']]), player(ui.box, (t) => { move(Math.min(0.05, t - last)); last = t; }));

  function draw() {
    W = ui.box.clientWidth; if (!W) return;
    const small = W < 520; H = small ? 176 : 240; const d = drude({ e: s.e, tau: s.tau * 1e-14, n: s.n * 1e28 }), tau = s.tau / 5, push = -s.e * 12, want = push * tau; // seconds and pixels of the picture
    const p = plot(W, H, { x: [0, W - 16], y: [0, H - 40], m: { l: 8, r: 8, t: 32, b: 8 }, xTicks: [], yTicks: [], label: 'Electrons in a piece of metal' }); p.add('rect', { x: 8, y: 32, width: W - 16, height: H - 40, class: 'th-panel' });
    for (let i = 0; i < (small ? 7 : 13); i++) for (let k = 0; k < (small ? 3 : 4); k++) p.text(8 + (W - 16) * (i + 0.5) / (small ? 7 : 13), 32 + (H - 40) * (k + 0.5) / (small ? 3 : 4) + 4, '+', 'th-n', 'middle').style.opacity = 0.6;
    const len = Math.abs(s.e) * (small ? 6 : 10); if (len) { const dir = Math.sign(s.e), mid = W / 2; p.add('path', { d: `M${mid - dir * len},16 h${dir * 2 * len} m${-dir * 7},-4 l${dir * 7},4 l${-dir * 7},4`, class: 'th-arrow strong' }); p.text(mid + len + 10, 20, 'E', 'th-t strong'); } else p.text(W / 2, 20, 'no field', 'th-t', 'middle');
    const path = p.add('path', { class: 'th-a' }, p.g), dots = swarm.map((o, k) => p.add('circle', { r: k ? 3.5 : 5, class: k ? 'th-electron' : 'th-dot b' }, p.g));
    const top = Math.max(30, Math.abs(want) * 1.6), q = plot(W, small ? 128 : 152, { x: [-12, 0], y: [-top, top], xTicks: [-12, -9, -6, -3, 0], yTicks: [0], yFmt: () => '0', xLabel: 'Seconds of the picture', yLabel: 'Average velocity, to the right is up', label: 'Average velocity of the drawn electrons' }); q.line([[-12, want], [0, want]], 'th-ink dash'); const mean = q.add('path', { class: 'th-ink' }, q.g);
    panes(ui.box, p, q); const w = W - 16, h = H - 40; let sum = 0;
    move = (dt) => {
      if (dt <= 0) return; sum = 0;
      swarm.forEach((o, k) => {
        if (Math.random() < dt / tau) { turn(o); }
        o.vx += push * dt; o.x += o.vx * dt / w; o.y += o.vy * dt / h; if (o.y < 0 || o.y > 1) { o.vy = -o.vy; o.y = Math.max(0, Math.min(1, o.y)); } let jump = false; if (o.x < 0) { o.x += 1; jump = true; } if (o.x > 1) { o.x -= 1; jump = true; } sum += o.vx;
        dots[k].setAttribute('cx', p.X(o.x * w)); dots[k].setAttribute('cy', p.Y(o.y * h)); if (!k) { trail.push([o.x * w, o.y * h, jump]); if (trail.length > 240) trail.shift(); }
      });
      path.setAttribute('d', trail.map(([x, y, j], k) => (k && !j ? 'L' : 'M') + p.X(x).toFixed(1) + ',' + p.Y(y).toFixed(1)).join(' '));
      for (const o of seen) o[0] -= dt; seen.push([0, sum / COUNT]); while (seen[0][0] < -12) seen.shift();
      let smooth = seen[0][1]; mean.setAttribute('d', q.d(seen.map(([t, v]) => [t, smooth += (v - smooth) * Math.min(1, dt / STEP)])));
    };
    if (!seen.length) { trail = []; for (let i = 0; i < 40; i++) move(0.05); }

    ui.say.textContent = s.e ? `Between collisions the field pushes each electron ${s.e > 0 ? 'left, against E' : 'right, against E'}, because its charge is negative. A collision wipes that push out, so the average settles at ${num(Math.abs(d.v) * 1e3)} mm/s. Twice the field or twice the scattering time gives twice the drift.` : 'With no field the electrons fly just as fast, but in every direction equally. The average velocity is 0, so there is no current.';
    table.replaceChildren(worked([['Drift velocity', '−eEτ / m', `${num(-d.v * 1e3)} mm/s`], ['Mobility µ', 'eτ / m', `${num(d.mu * 1e4)} cm²/Vs`], ['Conductivity σ', 'n e² τ / m', `${sci(d.sigma)} S/m`], ['Resistivity ρ', '1 / σ', `${sci(d.rho)} Ωm`], ['Current density J', 'σ E', `${sci(d.j)} A/m²`], ['In a 1 mm² wire', 'J × area', fmtSI(d.j * 1e-6, 'A').replace('-', '−')], ['Hall coefficient', '−1 / (n e)', `${sci(-1 / (s.n * 1e28 * Q))} m³/C`]]));
  }
  autosize(ui.box, draw);
}
