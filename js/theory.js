import { mountChrome, mountFooter, $, el } from './shared/site.js';

const TOPICS = [
  { id: 'bias', group: 'Analog', title: 'Transistor bias', lead: 'Where a transistor settles, how far its output can swing, and what a different β does to it.' },
  { id: 'diode', group: 'Analog', title: 'Diode circuits', lead: 'How diodes cut a waveform, shift it, turn AC into DC, and hold a voltage steady.' },
  { id: 'junction', group: 'Analog', title: 'PN junction', lead: 'What bias and doping do to the depletion region, the barrier and the current.' },
  { id: 'mosfet', group: 'Analog', title: 'FET amplifier', lead: 'Where a MOSFET or a JFET settles on its curves, and how large a signal it can amplify.' },
  { id: 'response', group: 'Analog', title: 'Frequency response', lead: 'Why the gain falls at high frequency, and what Miller’s theorem does with a capacitor from input to output.' },
  { id: 'convert', group: 'Digital', title: 'DAC and ADC', lead: 'How a code becomes a voltage, and how three converters find the code of a voltage.' },
  { id: 'timing', group: 'Digital', title: 'Flip-flops and counters', lead: 'Timing diagrams that follow the inputs you draw, and the delays that decide how fast a counter can run.' },
  { id: 'fsm', group: 'Digital', title: 'State machines', lead: 'A machine that finds a pattern in a stream of bits, from its state diagram to its flip-flop equations.' },
  { id: 'logic', group: 'Digital', title: 'TTL and CMOS', lead: 'What the transistors inside a gate do, and how many gates one output can drive.' },
  { id: 'pla', group: 'Digital', title: 'PLA', lead: 'Two planes of connections that make any function. Write a function, or join the lines yourself.' },
];

mountChrome('theory');
mountFooter();
const nav = $('#thNav'), pages = new Map();
nav.append(...[...new Set(TOPICS.map(t => t.group))].flatMap(g => [el('p', { class: 'tk-cat' }, g), ...TOPICS.filter(t => t.group === g).map(t => el('a', { class: 'tk-link', href: '#' + t.id }, t.title))]));

async function show() {
  const t = TOPICS.find(x => '#' + x.id === location.hash) || TOPICS[0];
  document.title = `${t.title} · Simulator`; $('#title').textContent = t.title; $('#lead').textContent = t.lead;
  for (const a of nav.querySelectorAll('a')) a.setAttribute('aria-current', a.hash === '#' + t.id ? 'page' : 'false');
  nav.querySelector('[aria-current="page"]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (!pages.has(t.id)) { const host = el('section', { 'aria-labelledby': 'title' }); pages.set(t.id, host); $('#topic').append(host); (await import(`./theory/topic-${t.id}.js`)).mount(host); }
  for (const [id, host] of pages) host.hidden = id !== t.id;
}
addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
show();
