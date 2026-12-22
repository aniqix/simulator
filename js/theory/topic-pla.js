// PLA: an AND plane and an OR plane whose connections make the functions.
import { el, svg } from '../shared/site.js';
import { legend, sheet, layout, autosize, gridKeys } from './kit.js';
import { VARS, literals, productOf, outputOf, nameOf, equation, minterms, program } from './pla.js';

const inp = [1, 0, 0], src = ["AB + AC' + A'B'C", "AB + BC' + A'B'C"];
let terms = program(...src.map(minterms));
const blank = () => ({ and: Array(6).fill(false), or: [false, false] });
const used = (t) => t.and.some(Boolean) || t.or.some(Boolean);

function drawArray(box, toggle) {
  const rows = [...terms]; while (rows.length < 6) rows.push(blank());
  const y0 = 84, dy = 34, H = y0 + rows.length * dy + 84, end = y0 + rows.length * dy - 12, X = (i) => 40 + 42 * i, OX = (j) => 384 + 56 * j, lit = literals(inp);
  const root = svg('svg', { viewBox: `0 0 500 ${H}`, class: 'schem th-ckt', role: 'group', 'aria-label': 'AND plane and OR plane' }), add = (tag, a) => { const n = svg(tag, a); root.append(n); return n; }, text = (x, y, str, cls = 'th-t', anchor = 'middle') => { add('text', { x, y, class: cls, 'text-anchor': anchor }).textContent = str; };
  const wire = (d, v) => add('path', { d, class: v === null ? 'th-idle' : v ? 'th-hi' : 'th-lo' });
  text((X(0) + X(5)) / 2, 16, 'AND plane', 'th-l'); text((OX(0) + OX(1)) / 2, 16, 'OR plane', 'th-l');
  lit.forEach((v, i) => { wire(`M${X(i)},56 V${end}`, v); text(X(i), 44, VARS[i >> 1] + (i & 1 ? '′' : ''), 'th-t strong'); });
  const out = [0, 1].map(j => outputOf(terms, j, inp)); out.forEach((v, j) => wire(`M${OX(j)},${y0 - 24} V${end + 16} m0,30 v12`, v));
  const point = (r, c, x, y, on, name) => {
    add('circle', { cx: x, cy: y, r: on ? 5.5 : 2.5, class: 'th-point' + (on ? ' on' : '') });
    const hit = add('circle', { cx: x, cy: y, r: 16, class: 'th-cell', role: 'button', tabindex: r + c ? -1 : 0, 'aria-pressed': String(on), 'data-at': `${r}.${c}`, 'aria-label': `P${r + 1} to ${name}` }), act = () => toggle(r, c);
    hit.addEventListener('click', act); hit.addEventListener('keydown', (e) => gridKeys(e, box, r, c, act));
  };
  rows.forEach((t, r) => {
    const y = y0 + r * dy, v = used(t) ? productOf(t, inp) : null; wire(`M${X(0) - 16},${y} H296`, v); wire(`M322,${y} H${OX(1) + 16}`, v);
    add('path', { d: `M296,${y - 11} H310 A11,11 0 0 1 310,${y + 11} H296 Z`, class: 'th-node' }); text(344, y - 6, 'P' + (r + 1));
  });
  rows.forEach((t, r) => { const y = y0 + r * dy; t.and.forEach((on, i) => point(r, i, X(i), y, on, 'line ' + VARS[i >> 1] + (i & 1 ? '′' : ''))); t.or.forEach((on, j) => point(r, 6 + j, OX(j), y, on, 'output F' + (j + 1))); });
  out.forEach((v, j) => { const x = OX(j), y = end + 16; add('path', { d: `M${x - 13},${y} Q${x},${y + 8} ${x + 13},${y} Q${x + 13},${y + 20} ${x},${y + 30} Q${x - 13},${y + 20} ${x - 13},${y} Z`, class: 'th-node' }); text(x, y + 60, `F${j + 1} = ${v}`, 'th-t strong'); });
  box.replaceChildren(root);
}

export function mount(host) {
  const plan = el('div'), truth = el('div'), bits = el('div', { class: 'th-bits three', role: 'group', 'aria-label': 'Inputs' }), bad = el('p', { class: 'hint', role: 'status' });
  const ui = layout(host, { controls: [bits], more: [el('div', {}, el('h2', { class: 'th-h' }, 'Programming table'), plan, el('p', { class: 'hint' }, '1 joins the term to the input, 0 to its complement, – to neither. The AND plane makes the product terms, and the OR plane adds them.')), el('div', {}, el('h2', { class: 'th-h' }, 'Truth table'), truth)] });
  ui.head.append(legend([['k-hi', '1'], ['k-lo', '0'], ['k-point', 'Joined, click to change']]));
  bits.append(...VARS.map((v, i) => el('button', { type: 'button', onclick: () => { inp[i] = 1 - inp[i]; draw(); } }, el('span', {}, v), el('b', {}, '0'))));
  const fields = src.map((str, j) => el('input', { class: 'input mono', value: str, 'aria-label': `F${j + 1}`, autocapitalize: 'characters', spellcheck: 'false', oninput: () => {
    try { terms = program(...fields.map(f => minterms(f.value))); bad.textContent = ''; } catch (e) { bad.textContent = /not in the map/.test(e.message) ? 'Use only A, B and C.' : 'This is not a complete expression yet.'; }
    fields[j].setAttribute('aria-invalid', String(!!bad.textContent)); if (!bad.textContent) draw(false);
  } }));
  ui.side.append(...fields.map((f, j) => el('label', { class: 'th-lab' }, el('span', {}, `F${j + 1}, sum of products`), f)), bad);
  const toggle = (r, c) => {
    while (terms.length <= r) terms.push(blank()); const row = c < 6 ? terms[r].and : terms[r].or, i = c < 6 ? c : c - 6; row[i] = !row[i];
    while (terms.length && !used(terms.at(-1))) terms.pop(); draw(); ui.box.querySelector(`[data-at="${r}.${c}"]`)?.focus({ preventScroll: true });
  };
  function draw(write = true) {
    if (!ui.box.clientWidth) return;
    drawArray(ui.box, toggle); [...bits.children].forEach((b, i) => { b.setAttribute('aria-pressed', String(!!inp[i])); b.lastChild.textContent = inp[i]; });
    const eq = [0, 1].map(j => equation(terms, j)), live = terms.filter(t => nameOf(t) && t.or.some(Boolean)), shared = live.filter(t => t.or.every(Boolean)).length, dead = terms.filter(t => t.and.some((on, i) => on && !(i & 1) && t.and[i + 1])).length;
    if (write) { fields.forEach((f, j) => { f.value = eq[j].replaceAll('′', "'"); f.setAttribute('aria-invalid', 'false'); }); bad.textContent = ''; }
    ui.say.textContent = `F1 = ${eq[0]} and F2 = ${eq[1]}. ${live.length} product term${live.length === 1 ? '' : 's'}${shared ? `, ${shared} of them shared by both outputs` : ''}.${dead ? ' A term joined to an input and its complement is always 0.' : ''}`;
    plan.replaceChildren(sheet(['Term', 'Product', ...VARS, 'F1', 'F2'], terms.map((t, r) => ['P' + (r + 1), nameOf(t) || 'unused', ...VARS.map((_, i) => { const [a, b] = [t.and[2 * i], t.and[2 * i + 1]]; return a && b ? 'both' : a ? 1 : b ? 0 : '–'; }), ...t.or.map(on => (on ? 1 : '–'))])));
    truth.replaceChildren(sheet([...VARS, 'F1', 'F2'], Array.from({ length: 8 }, (_, m) => { const v = [m >> 2 & 1, m >> 1 & 1, m & 1]; return [...v, outputOf(terms, 0, v), outputOf(terms, 1, v)]; }))); truth.querySelectorAll('tbody tr')[inp[0] * 4 + inp[1] * 2 + inp[2]].classList.add('now');
  }
  autosize(ui.box, () => draw(false));
}
