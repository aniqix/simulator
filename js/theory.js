import { mountChrome, mountFooter, $, el } from './shared/site.js';

// In the order of the Dhaka University syllabus. A course of another semester needs only its own entry here: the filter reads sem.
const COURSES = [
  { title: 'Analog Electronics I', code: 'EEE 2101', sem: '2-1', topics: [
    { id: 'bias', title: 'Transistor bias', lead: 'Where a transistor settles, how far its output can swing, and what a different β does to it.' },
    { id: 'diode', title: 'Diode circuits', lead: 'How diodes cut a waveform, shift it, turn AC into DC, and hold a voltage steady.' },
    { id: 'junction', title: 'PN junction', lead: 'What bias and doping do to the depletion region, the barrier and the current.' },
    { id: 'mosfet', title: 'FET amplifier', lead: 'Where a MOSFET or a JFET settles on its curves, and how large a signal it can amplify.' },
    { id: 'response', title: 'Frequency response', lead: 'Why the gain falls at high frequency, and what Miller’s theorem does with a capacitor from input to output.' },
    { id: 'model', title: 'Small-signal model', lead: 'The amplifier and the equivalent circuit that stands in for it, with the gain worked out from both.' },
    { id: 'pushpull', title: 'Push-pull output', lead: 'Two transistors share the wave. Too little bias leaves a gap where neither conducts.' },
  ] },
  { title: 'Digital Electronics', code: 'EEE 2103', sem: '2-1', topics: [
    { id: 'convert', title: 'DAC and ADC', lead: 'How a code becomes a voltage, and how three converters find the code of a voltage.' },
    { id: 'timing', title: 'Flip-flops and counters', lead: 'Timing diagrams that follow the inputs you draw, and the delays that decide how fast a counter can run.' },
    { id: 'fsm', title: 'State machines', lead: 'A machine that finds a pattern in a stream of bits, from its state diagram to its flip-flop equations.' },
    { id: 'logic', title: 'TTL and CMOS', lead: 'What the transistors inside a gate do, and how many gates one output can drive.' },
    { id: 'pla', title: 'PLA', lead: 'Two planes of connections that make any function. Write a function, or join the lines yourself.' },
    { id: 'uart', title: 'UART frame', lead: 'Type a letter and watch its bits leave one by one, and see what a wrong baud rate does.' },
  ] },
  { title: 'Solid State Physics', code: 'EEE 2105', sem: '2-1', topics: [
    { id: 'crystal', title: 'Crystal structures', lead: 'Turn a simple, body-centred or face-centred cube, and count the atoms that belong to it.' },
    { id: 'zone', title: 'Brillouin zone', lead: 'Change a flat lattice, and watch its reciprocal lattice and first zone redraw.' },
    { id: 'drude', title: 'Drude model', lead: 'Electrons that scatter, drift in a field, and add up to Ohm’s law.' },
    { id: 'heatcap', title: 'Heat capacity of a solid', lead: 'Dulong-Petit, Einstein and Debye beside each other, from near 0 K to room temperature.' },
  ] },
  { title: 'Electromechanical Energy Conversion I', code: 'EEE 2107', sem: '2-1', topics: [
    { id: 'load', title: 'Transformer on load', lead: 'From no load to full load: the phasors, the currents, the regulation and the efficiency.' },
    { id: 'three', title: 'Three-phase connections', lead: 'Star and delta on each side, the 30° shift, and what an open delta can still carry.' },
    { href: 'hardware.html#transformer', title: 'Single-phase transformer', lead: 'What is inside it, and the open-circuit, short-circuit and polarity tests wired step by step.' },
    { href: 'hardware.html#dc-motor', title: 'DC shunt motor', lead: 'The 3-point starter, speed control and Swinburne’s test.' },
    { href: 'hardware.html#dc-generator', title: 'DC shunt generator', lead: 'How the voltage builds up, the critical resistance and the load test.' },
  ] },
  { title: 'Signals and Systems', code: 'EEE 2109', sem: '2-1', topics: [
    { id: 'convolve', title: 'Convolution', lead: 'Flip one signal, slide it over the other, and the overlap draws the output.' },
    { id: 'step', title: 'Step and impulse response', lead: 'An RC circuit as an LTI system: the area under h(t) is the step response.' },
    { id: 'delay', title: 'Difference equations', lead: 'A block diagram with real numbers on its wires, one sample at a time.' },
    { id: 'fourier', title: 'Fourier series', lead: 'Add harmonics until sine waves turn into a square, and see the spectrum beside it.' },
    { id: 'phasor', title: 'Phasors', lead: 'A turning arrow draws a sine wave, and two arrows add tip to tail.' },
  ] },
  { title: 'Ordinary and Partial Differential Equations', code: 'MAT 2111', sem: '2-1', topics: [
    { id: 'field', title: 'Direction field', lead: 'Drag the starting point of a first-order equation, and its solution follows the slopes.' },
    { id: 'damping', title: 'Second order and damping', lead: 'One damping ratio moves the roots, and the roots decide how the motion dies out.' },
    { id: 'heat', title: 'Heat and wave equations', lead: 'Draw a starting shape, then let it spread as heat or travel as a wave.' },
    { id: 'special', title: 'Legendre and Bessel functions', lead: 'The two families that appear in spheres and cylinders, order by order.' },
  ] },
];
const TOPICS = COURSES.flatMap(c => c.topics), link = (t) => t.href || '#' + t.id;

mountChrome('theory');
mountFooter();
const nav = $('#thNav'), pages = new Map();

// the filter at the top, remembered while the tab is open
const saved = (k) => sessionStorage.getItem('th-' + k) || '', filter = el('div', { class: 'th-filter' });
const cards = COURSES.map(c => el('section', { class: 'th-course' }, el('h2', {}, c.title, ' ', el('small', {}, `${c.code}, semester ${c.sem}`)),
  el('div', { class: 'picks' }, c.topics.map(t => el('a', { class: 'pick', href: link(t) }, el('span', { class: 'pick__text' }, el('b', {}, t.title), el('span', {}, t.lead)))))));
$('#thHome').append(filter, ...cards);
function sift() {
  const sems = [...new Set(COURSES.map(c => c.sem))].sort(), sem = sems.includes(saved('sem')) ? saved('sem') : '', open = COURSES.filter(c => !sem || c.sem === sem), pick = sem || sems.length === 1, code = pick && open.some(c => c.code === saved('course')) ? saved('course') : ''; // courses of all semesters at once would be too many to pick from
  const row = (name, k, now, options) => el('div', { role: 'group', 'aria-label': name }, el('span', {}, name), options.map(([v, text]) => el('button', { type: 'button', class: 'th-chip', 'aria-pressed': String(v === now), onclick: () => { sessionStorage.setItem('th-' + k, v); sift(); filter.querySelector(`[aria-label="${name}"] [aria-pressed="true"]`).focus(); } }, text)));
  filter.replaceChildren(row('Semester', 'sem', sem, [['', 'All'], ...sems.map(s => [s, s])]), pick ? row('Course', 'course', code, [['', 'All'], ...open.map(c => [c.code, c.title])]) : '');
  COURSES.forEach((c, i) => { cards[i].hidden = !open.includes(c) || (code && c.code !== code); });
}
sift();

async function show() {
  const t = TOPICS.find(x => '#' + x.id === location.hash);
  $('#thHome').hidden = !!t; $('.tk').hidden = !t;
  if (!t) { document.title = 'Theory · Simulator'; return; }
  document.title = `${t.title} · Simulator`; $('#title').textContent = t.title; $('#lead').textContent = t.lead;
  const course = COURSES.find(c => c.topics.includes(t));
  nav.replaceChildren(el('a', { class: 'tk-link', href: 'theory.html' }, 'All topics'), el('p', { class: 'tk-cat' }, course.title), ...course.topics.map(x => el('a', { class: 'tk-link', href: link(x), 'aria-current': x === t && 'page' }, x.title)));
  nav.querySelector('[aria-current="page"]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (!pages.has(t.id)) { const host = el('section', { 'aria-labelledby': 'title' }); pages.set(t.id, host); $('#topic').append(host); (await import(`./theory/topic-${t.id}.js`)).mount(host); }
  for (const [id, host] of pages) host.hidden = id !== t.id;
}
addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
show();
