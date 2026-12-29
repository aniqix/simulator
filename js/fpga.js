// The FPGA board page: Verilog on one side, the DE2-115 that runs it on the other.
import { mountChrome, $, $$, el, toast } from './shared/site.js';
import { icon } from './shared/icons.js';
import { addPinch } from './shared/pinch.js';
import { projectsButton } from './shared/projects.js';
import { shareCircuit, takeSharedCircuit, SHARE_ICON } from './shared/share.js';
import { wideButton } from './shared/wide.js';
import { FpgaBoard } from './fpga/board.js';
import { PINS, PARTS, pinOf } from './fpga/pins.js';
import { EXAMPLES, DEMO } from './fpga/examples.js';
import { EXERCISES, HIDDEN } from './fpga/exercises.js';
import { doneSet, markDone } from './shared/lab-side.js';
import { Waves } from './fpga/waves.js';
import { Terminal } from './fpga/terminal.js';

mountChrome('fpga');

const STORE = 'bn-fpga', NAME = /^[^\\/:*?"<>|\x00-\x1f]{1,56}\.(v|sv|vh|svh|txt|hex|mem)$/i, WAIT = 15000;
const code = $('#code'), gutter = $('#gutter'), notesBox = $('#notes'), status = $('#status'), tabs = $('#files'), pick = $('#example'), back = $('#back'), topBox = $('#top'), go = $('#program'), info = $('#info'), speed = $('#speed'), hint = $('#hint'), main = $('main');

/** A design that was saved, shared or imported, checked before it is used. */
function clean(x) {
  const files = Object.entries(x?.files ?? {}).filter(([n, t]) => NAME.test(n) && typeof t === 'string').slice(0, 40).map(([n, t]) => [n, t.replace(/\r\n?/g, '\n')]);
  return files.length ? { v: 1, files: Object.fromEntries(files), top: typeof x.top === 'string' ? x.top : '', sw: x.sw & 0x3ffff } : null;
}
let saved = {}; try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* unreadable, start fresh */ }
let d = clean(saved) ?? clean(EXAMPLES[0]), mine = clean(saved.mine), flash = clean(saved.flash), open = saved.open in d.files ? saved.open : Object.keys(d.files)[0];
const paths = (l) => (Array.isArray(l) ? l.filter(p => typeof p === 'string').slice(-400) : []), wave = { on: paths(saved.wave?.on), off: paths(saved.wave?.off), base: Object.fromEntries(Object.entries(saved.wave?.base ?? {}).filter(([, b]) => b === 'h' || b === 'b').slice(-400)) };
const tasks = EXERCISES.flatMap(([, l]) => l), work = Object.fromEntries(tasks.map(e => [e.id, clean({ files: saved.work?.[e.id] })?.files]).filter(([, f]) => f)); let task = clean(saved) ? tasks.find(e => e.id === saved.task) ?? null : null;
const baud = $('#baud'); if ([...baud.options].some(o => o.value === saved.baud)) baud.value = saved.baud;
const keep = () => { if (task) work[task.id] = d.files; try { localStorage.setItem(STORE, JSON.stringify({ ...d, open, mine, flash, wave, baud: baud.value, task: task?.id, work })); } catch { toast('This browser has no room left to save your code. Save the files to the computer.', 'bad'); } };
const ready = [...EXAMPLES, ...tasks].map(e => e.files).concat(DEMO).map(f => JSON.stringify(f)), edited = () => !ready.includes(JSON.stringify(d.files)) && Object.values(d.files).some(t => t.trim());
const say = (t) => { status.textContent = t; };

// ---- the worker that checks code, and the one that is the chip
const spawn = () => new Worker(new URL('./fpga/worker.js', import.meta.url), { type: 'module' });
/** Sends a worker something and waits for its answer, but not for ever. */
function ask(w, m, type) {
  return new Promise((done) => {
    const end = (r) => { clearTimeout(t); w.removeEventListener('message', hear); done(r); }, fail = (text) => { w.terminate(); end({ ok: false, dead: true, notes: [{ kind: 'error', text }] }); };
    const hear = ({ data }) => { if (data.type === type && data.id === m.id) end(data); }, t = setTimeout(() => fail('This design takes too long to build. A very long loop or a very large memory can cause that.'), WAIT);
    w.addEventListener('message', hear); w.addEventListener('error', (e) => { e.preventDefault(); fail(`The simulator itself failed here${e.message ? `: ${e.message}` : ''}.`); }, { once: true }); w.postMessage(m);
  });
}
let checker = null, asked = 0;
async function check({ files, top }) { const w = checker ??= spawn(), r = await ask(w, { type: 'check', id: ++asked, files, top }, 'checked'); if (r.dead && checker === w) checker = null; return { ...r, ok: !r.choose && !r.notes.some(n => n.kind === 'error' && !n.bench) }; }

const term = new Terminal((bytes) => chip?.postMessage({ type: 'send', bytes })); baud.addEventListener('change', () => { chip?.postMessage({ type: 'baud', baud: +baud.value }); keep(); });
let chip = null, live = null, on = true, run = true, keys = 0, paused = false, turn = 0, loading = false, heard = 0, onBoard = '';
const inputs = () => ({ sw: d.sw, key: 15 & ~keys }), feed = () => chip?.postMessage({ type: 'input', inputs: inputs() }), hold = () => chip?.postMessage({ type: 'pause', on: paused || document.hidden });
function drop() { chip?.terminate(); chip = live = null; board.lights(null); board.screen(null); hint.hidden = true; term.open(null); paintGlass({ text: 'No signal' }); paintSpeed(); }
/** Puts a design in the chip. The old one runs on until the new one has been built. */
async function load({ files, top }, name) {
  const mineNow = ++turn, w = spawn(); loading = true; board.lamp('load', true); paintSpeed(); const r = await ask(w, { type: 'program', files, top, inputs: inputs(), paused: paused || document.hidden, baud: +baud.value }, 'built');
  if (mineNow !== turn) { w.terminate(); return { ...r, late: true }; } loading = false; setTimeout(() => { if (!loading) board.lamp('load', false); }, 300); if (!r.ok) { w.terminate(); paintSpeed(); return r; }
  drop(); chip = w; live = { name: name ?? r.top, clocks: 0, rate: null, uses: r.uses }; heard = performance.now(); w.addEventListener('message', ({ data }) => { if (chip === w) hear(data); }); w.addEventListener('error', (e) => { if (chip === w) halt({ kind: 'error', text: `The simulator itself failed here: ${e.message}` }); }); feed(); hold(); term.open(live.uses); for (const b of $$('[data-view="monitor"]')) if (b !== main) b.hidden = !live.uses.vga; if (!live.uses.vga && main.dataset.view === 'monitor') setView('board'); paintHint(); paintSpeed(); return r;
}
function hear(m) {
  heard = performance.now(); if (m.type === 'stopped') { halt(m.note); return; } if (m.type !== 'frame') return;
  if (m.lights) board.lights(m.lights); if (m.lcd) { board.screen(m.lcd); live.lcd = m.lcd; paintHint(); } if (m.serial) { live.serial = m.serial; if (m.serial.got.length) term.write(m.serial.got); paintHint(); } if (m.vga) { live.vga = m.vga; paintGlass(m.vga); paintHint(); } live.clocks = m.clocks; live.rate = m.rate; paintSpeed();
}
function halt(note) { drop(); show({ notes: [note] }); say('The design stopped.'); }
let beat = performance.now(); setInterval(() => { const now = performance.now(); if (now - beat > 3000) heard = now; beat = now; if (chip && !paused && !document.hidden && now - heard > WAIT) halt({ kind: 'error', text: 'The design stopped answering. A loop that never ends can cause that.' }); }, 1000);
document.addEventListener('visibilitychange', () => { heard = performance.now(); hold(); });

function paintSpeed() {
  const mhz = live?.rate / 1e6; speed.textContent = !on ? 'Power off' : !chip ? (loading ? 'Loading' : 'No design in the chip') : paused ? `${live.name}: paused at clock ${live.clocks.toLocaleString('en-US')}` : live.rate === null ? live.name : mhz > 49 ? `${live.name}: 50 MHz` : `${live.name}: ${mhz >= 10 ? mhz.toFixed(0) : mhz.toPrecision(2)} of 50 MHz`;
  speed.title = chip && !paused && mhz <= 49 ? 'This device cannot keep up with the real clock, so everything on the board runs slower than on a real one.' : ''; stepBtn.disabled = !chip || !paused;
}
const glass = $('#glass'), osd = $('#osd'), modeBox = $('#mode');
/** The glass of the monitor. Without a mode it is black and may say why, as a real one does. */
function paintGlass({ text, mode = '', w, h, image }) {
  const g = glass.getContext('2d'); if (image) { if (glass.width !== w || glass.height !== h) { glass.width = w; glass.height = h; } g.putImageData(new ImageData(new Uint8ClampedArray(image), w, h), 0, 0); } else if (!mode) g.clearRect(0, 0, glass.width, glass.height);
  if (osd.textContent !== text) osd.textContent = text; if (modeBox.textContent !== mode) modeBox.textContent = mode;
}
function paintHint() {
  const { lcd, uses, serial, vga } = live, text = uses.lcd && !uses.lcdOn ? 'The LCD has no power. Add the output LCD_ON to the top module and set it to 1.' : lcd?.thin ? 'Some LCD_EN pulses were shorter than 12 clocks (240 ns), so the LCD did not see them.' : lcd?.lost ? `The LCD was still busy and missed ${lcd.lost === 1 ? '1 byte' : `${lcd.lost.toLocaleString('en-US')} bytes`}. It needs 40 µs after each byte, 1.6 ms after a clear, and 20 ms after the start.` : serial?.stuck ? 'UART_TXD stays at 0, so the terminal sees no bytes. The line must rest at 1 between them.' : serial?.bad ? `The terminal got ${serial.bad === 1 ? '1 byte' : `${serial.bad.toLocaleString('en-US')} bytes`} without a stop bit. At ${baud.value} baud one bit lasts ${Math.round(50e6 / baud.value)} clocks.` : vga?.hint ?? '';
  if (hint.textContent !== text) hint.textContent = text; hint.hidden = !text;
}

// ---- the board
let told = '';
function tell(id) {
  told = id; const m = /^(SW|KEY|LEDR|LEDG|HEX)(\d+)$/.exec(id), [title, does] = PARTS[id] ?? [id]; let text = does ?? 'Only drawn here, not simulated.';
  if (m) { const n = +m[2]; text = { SW: () => `${pinOf('SW', n)}. ${d.sw >> n & 1 ? 'Up, logic 1' : 'Down, logic 0'}.`, KEY: () => `${pinOf('KEY', n)}. ${keys >> n & 1 ? 'Pressed, logic 0' : 'Not pressed, logic 1'}.`, HEX: () => `Segments 0 to 6 on pins ${PINS[id][1].join(', ')}. A segment lights on 0.` }[m[1]]?.() ?? `${pinOf(m[1], n)}. Lights on 1.`; }
  info.replaceChildren(el('b', {}, title), ' ', text, flash && (id === 'mode' || id === 'epcs') ? el('button', { type: 'button', class: 'btn btn--sm btn--ghost', onclick: restore }, 'Restore the factory demo') : '');
}
function restore() { flash = null; keep(); tell(told); toast('The flash chip holds the factory demo again. Turn the power off and on to see it.', 'ok'); }
const twins = new Map(), put = (id, v) => { board.put(id, v); const t = twins.get(id); t?.setAttribute(id.startsWith('KEY') ? 'aria-pressed' : 'aria-checked', v); };
function act(a) {
  if (a.type === 'part') { tell(a.id); return; }
  if (a.type === 'switch') { d.sw ^= 1 << a.n; put(`SW${a.n}`, !!(d.sw >> a.n & 1)); feed(); keep(); }
  else if (a.type === 'key') { keys = a.down ? keys | 1 << a.n : keys & ~(1 << a.n); put(`KEY${a.n}`, a.down); feed(); tell(`KEY${a.n}`); }
  else if (a.type === 'mode') { run = !run; put('mode', run); }
  else if (a.type === 'power') { on = !on; turn++; loading = false; put('power', on); board.lamp('poweron', on); board.lamp('load', false); onBoard = ''; drop(); if (on) wake(); }
}
/** Power came on: the chip loads whatever the flash holds, unless SW19 stands at PROG. */
function wake() { if (run) load(flash ?? { files: DEMO, top: '' }, flash ? undefined : 'Factory demo'); }

const tool = (html, title, onclick, more = {}) => el('button', { type: 'button', title, 'aria-label': title, html, onclick, ...more });
const pauseBtn = tool('', '', () => { paused = !paused; paintPause(); hold(); paintSpeed(); }), stepBtn = tool('Step', 'Run one clock. Pause first', () => chip?.postMessage({ type: 'step', n: 1 }));
const paintPause = () => { const t = paused ? 'Run the clock again' : 'Stop the clock'; pauseBtn.innerHTML = icon(paused ? 'play' : 'pause') + `<span>${paused ? 'Run' : 'Pause'}</span>`; pauseBtn.title = t; pauseBtn.setAttribute('aria-label', t); };
const board = new FpgaBoard($('#host'), act); addPinch(board, { minW: 200, maxW: 1464 });
const strip = (k, cls, attrs) => { const b = el('button', { type: 'button', class: cls, 'aria-label': k, ...attrs }, el('i'), k); twins.set(k, b); return b; };
$('#strip').append(...Array.from({ length: 18 }, (_, i) => 17 - i).map(n => strip(`SW${n}`, 'fp-sw', { role: 'switch', onclick: () => { act({ type: 'switch', n }); tell(`SW${n}`); } })), el('div', { class: 'fp-keys' }, ...[3, 2, 1, 0].map(n => {
  const set = (down) => { if (!!(keys >> n & 1) !== down) act({ type: 'key', n, down }); }, space = (e) => e.key === ' ' || e.key === 'Enter';
  return strip(`KEY${n}`, 'fp-key', { onpointerdown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); set(true); }, onpointerup: () => set(false), onpointercancel: () => set(false), onkeydown: (e) => { if (space(e)) set(true); }, onkeyup: (e) => { if (space(e)) set(false); }, onblur: () => set(false), oncontextmenu: (e) => e.preventDefault() });
})));
const paintSwitches = () => { for (let n = 0; n < 18; n++) put(`SW${n}`, !!(d.sw >> n & 1)); };

/** The first lines of the code, as the little picture in the project list. */
const thumb = ({ files }) => { const esc = (s) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), rows = Object.values(files).join('\n').split('\n').filter(l => l.trim()).slice(0, 9); return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100"><rect width="160" height="100" fill="#edefe4"/><g font-family="monospace" font-size="8" fill="#2b3322" xml:space="preserve">${rows.map((l, i) => `<text x="6" y="${13 + i * 10}">${esc(l.slice(0, 32))}</text>`).join('')}</g></svg>`); };
const picture = () => (main.dataset.view === 'waves' ? waves : board), fitBtn = tool(icon('focus'), '', () => picture().fit());
$('#tools').append(el('div', { class: 'stage-toolbar' }, el('div', { class: 'tool-group fp-clock' }, pauseBtn, stepBtn), el('div', { class: 'tool-group fp-zoom' }, tool(icon('zoomOut'), 'Zoom out', () => picture().zoom(1.3)), tool(icon('zoomIn'), 'Zoom in', () => picture().zoom(1 / 1.3)), fitBtn),
  el('div', { class: 'tool-group' }, projectsButton({ kind: 'fpga', noun: 'design', example: 'Traffic light', getData: () => d, loadData: (x) => { const c = clean(x); if (c) use(c, '', true); else toast('There is no Verilog code in that project.', 'bad'); }, thumb, isEmpty: () => !edited() }), tool(SHARE_ICON + '<span>Share</span>', 'Send this design to a friend as a link', () => shareCircuit({ v: 1, files: d.files, top: d.top, sw: d.sw }, 'My FPGA design', 'design'), { class: 'tb-share' })), el('div', { class: 'tool-group' }, wideButton(board.svg, () => picture().fit()))));

// ---- the editor
let notes = [], timer = 0, looks = 0;
function paintGutter() {
  const bad = new Map(); for (const n of notes) if (n.file === open && n.line && bad.get(n.line) !== 'error') bad.set(n.line, n.kind);
  gutter.replaceChildren(...code.value.split('\n').map((_, k) => el('span', { class: bad.get(k + 1) || '' }, String(k + 1)))); gutter.scrollTop = code.scrollTop;
}
function paintFiles() {
  const names = Object.keys(d.files); if (names.join('/') !== [...tabs.children].map(b => b.textContent).join('/')) tabs.replaceChildren(...names.map(n => el('button', { type: 'button', role: 'tab', 'aria-controls': 'code', onclick: () => openFile(n) }, n)));
  names.forEach((n, i) => { tabs.children[i].setAttribute('aria-selected', n === open); tabs.children[i].classList.toggle('is-bad', notes.some(x => x.file === n && x.kind === 'error')); });
}
function openFile(n) { open = n; code.value = d.files[n]; code.scrollTop = code.scrollLeft = 0; paintFiles(); tabs.scrollLeft += tabs.querySelector('[aria-selected="true"]').getBoundingClientRect().left - tabs.getBoundingClientRect().left - 20; paintGutter(); keep(); }
/** Shows what a check or a build found: the notes, the marked lines and the choice of top module. */
function show(r) {
  notes = r.notes; const many = Object.keys(d.files).length > 1; paintFiles(); paintGutter();
  notesBox.replaceChildren(...notes.slice(0, 12).map(n => el('li', { class: n.kind }, n.file in d.files && n.line ? el('button', { type: 'button', onclick: () => goTo(n.file, n.line) }, `${many ? n.file + ' l' : 'L'}ine ${n.line}`) : el('b', {}, n.kind === 'error' ? 'Error' : 'Note'), el('span', {}, n.text))));
  if (r.tops) { $('#topPick').hidden = r.tops.length < 2; topBox.replaceChildren(...(r.choose ? [el('option', { value: '' }, 'Choose')] : []), ...r.tops.map(n => el('option', { value: n }, n))); topBox.value = r.choose ? '' : r.top ?? ''; }
}
function goTo(file, line) { if (file !== open) openFile(file); const rows = code.value.split('\n'), from = rows.slice(0, line - 1).reduce((s, r) => s + r.length + 1, 0); setView('code'); code.focus(); code.setSelectionRange(from, from + (rows[line - 1]?.length ?? 0)); code.scrollTop = Math.max(0, (line - 4) * 20); }
const errors = (r) => { const l = r.notes.filter(x => x.kind === 'error'); return l.length ? (l.every(x => x.bench) ? 'The testbench has an error' : 'The code has an error') : r.choose ? 'Choose the top module' : ''; };
async function look() { paintRan(); const n = ++looks, r = await check(d); if (n !== looks) return; show(r); say(errors(r) || (onBoard ? (onBoard === JSON.stringify([d.files, d.top]) ? 'Running on the board' : 'Changed since the last Program') : '')); }

code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });
code.addEventListener('input', () => { d.files[open] = code.value; if (code.value.split('\n').length !== gutter.childElementCount) paintGutter(); clearTimeout(timer); timer = setTimeout(() => { keep(); look(); }, 500); pick.value = ''; rule(''); });
code.addEventListener('keydown', (e) => {
  const type = (t) => { e.preventDefault(); document.execCommand('insertText', false, t); }, a = code.selectionStart, start = code.value.lastIndexOf('\n', a - 1) + 1, line = code.value.slice(start, a);
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (e.shiftKey) simulate(); else program(); } else if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) type('\n' + /^[ \t]*/.exec(line)[0]);
  else if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) { const part = code.value.slice(start, code.selectionEnd); if (code.value.slice(a, code.selectionEnd).includes('\n')) { code.setSelectionRange(start, code.selectionEnd); type(part.replace(/^(?=.)/gm, '    ')); code.setSelectionRange(start, code.selectionStart); } else type(' '.repeat(4 - line.length % 4)); }
});
addEventListener('pagehide', keep);

/** Another design comes into the editor. What was there is kept once, behind "Back to my code". The answer to an exercise is kept with the exercise. */
function use(next, text, sure, exercise = null) {
  if (task) keep(); else if (edited()) { if (!mine) mine = d; else if (!sure && !confirm('This replaces the code you have now. Save it under Projects first if you want to keep it. Go on?')) { paintTask(); return; } }
  d = next; task = exercise; paintTask(); if (mine && JSON.stringify(mine.files) === JSON.stringify(d.files)) mine = null; back.hidden = !mine; notes = []; openFile(Object.keys(d.files)[0]); paintSwitches(); feed(); if (told) tell(told); look().then(() => { if (text && !notes.length) say(text); });
}
pick.append(...EXAMPLES.map(e => el('option', { value: e.id }, e.name)), el('option', { value: 'demo' }, 'Factory demo'));
pick.addEventListener('change', () => { const e = EXAMPLES.find(x => x.id === pick.value); pick.value = ''; use(clean({ files: e?.files ?? DEMO, sw: d.sw }), `${e?.about ?? 'The design a new board starts with.'} Press ${e?.press ?? 'Program'} to run it.`); });
back.addEventListener('click', () => { const m = mine; mine = null; use(m, ''); });
topBox.addEventListener('change', () => { d.top = topBox.value; keep(); look(); });

// ---- exercises: a hidden testbench runs the code beside the right values
const taskPick = $('#exercise'), verdict = $('#verdict'), after = () => { const done = doneSet(), at = tasks.indexOf(task); return [...tasks.slice(at + 1), ...tasks.slice(0, at)].find(e => !done.has(`fpga-${e.id}`)); };
function paintTask() {
  const done = doneSet(), n = tasks.filter(e => done.has(`fpga-${e.id}`)).length; taskPick.replaceChildren(el('option', { value: '' }, n ? `Exercises ${n}/${tasks.length}` : 'Exercises'), ...EXERCISES.map(([g, l]) => el('optgroup', { label: g }, ...l.map(e => el('option', { value: e.id }, `${done.has(`fpga-${e.id}`) ? '✓ ' : ''}${e.name}`))))); taskPick.value = task?.id ?? '';
  $('#task').hidden = !task; if (task) $('#taskText').replaceChildren(el('b', {}, `${task.name}.`), ` ${task.task}`); rule('');
}
/** What the check says: right, wrong or nothing yet. */
function rule(text, kind = '') { if (verdict.textContent !== text) verdict.textContent = text; verdict.className = kind; $('#next').hidden = kind !== 'right' || !after(); }
const start = (e) => { use(clean({ files: work[e.id] ?? e.files, sw: d.sw }), '', false, e); if (task === e && !phone.matches) setView('board'); };
taskPick.addEventListener('change', () => { const e = tasks.find(x => x.id === taskPick.value); if (e) start(e); else paintTask(); });
$('#next').addEventListener('click', () => start(after()));
$('#afresh').addEventListener('click', () => { if (edited() && !confirm('Start this exercise over? Your code for it is deleted.')) return; use(clean({ files: task.files, sw: d.sw }), '', true, task); });
$('#judge').addEventListener('click', async () => {
  clearTimeout(timer); looks++; keep(); rule('Checking'); const job = task, files = JSON.stringify(d.files), r = await check(d); if (task !== job || JSON.stringify(d.files) !== files) return; show(r); if (!r.ok) { rule(`${errors(r)}.`, 'wrong'); if (r.choose) topBox.focus(); return; } simulate(task);
});
/** The hidden testbench has ended. Its last line counts the right cases, and the one before tells the first wrong one. */
function judged(m) {
  const said = out.textContent.trim().split('\n'), [last, first = ''] = said.reverse(), right = m.state === 'finish' && /^All \d+ cases are right\.$/.test(last), s = m.waves?.signals.find(x => x.path === 'wrong'); if (said.length < (right ? 2 : 3)) outBox.hidden = true;
  if (right) { markDone(`fpga-${task.id}`); paintTask(); waves.fit(); rule(`${last} Press Program to try it on the board.`, 'right'); return; }
  if (m.state !== 'finish' || !s) { rule(`${m.notes.find(n => n.kind === 'error')?.text ?? 'The check could not come to its end.'}`, 'wrong'); return; }
  const t = m.waves.tracks[s.track], at = t.t[t.a.indexOf(1)]; waves.mark = null; waves.view(at - 60, at + 60); waves.put(at);
  rule(`${last} ${first}${/ is [01]*z/.test(first) ? ' A z means that nothing drives this output yet.' : / is [01]*x/.test(first) ? ' An x means that a register or a wire has no value yet.' : ''}`, 'wrong');
}

const asName = (n) => { n = n?.trim(); if (!n) return null; if (!/\.\w+$/.test(n)) n += '.v'; if (!NAME.test(n)) { toast('A file name ends in .v or .sv and has no \\ / : * ? " < > |.', 'bad'); return null; } if (Object.keys(d.files).some(x => x.toLowerCase() === n.toLowerCase())) { toast(`There is already a file called ${n}.`, 'bad'); return null; } return n; };
$('#add').addEventListener('click', () => { const n = asName(prompt('Name of the new file', 'part.v')); if (n) { d.files[n] = ''; openFile(n); code.focus(); look(); } });
$('#rename').addEventListener('click', () => { const n = asName(prompt('New name for this file', open)); if (n) { d.files = Object.fromEntries(Object.entries(d.files).map(([k, t]) => [k === open ? n : k, t])); openFile(n); look(); } });
$('#remove').addEventListener('click', () => { if (d.files[open].trim() && !confirm(`Delete ${open}? This cannot be undone.`)) return; delete d.files[open]; if (!Object.keys(d.files).length) d.files['design.v'] = ''; openFile(Object.keys(d.files)[0]); look(); });
/** Opened files join the design. An untouched example makes room for them. */
$('#open').addEventListener('change', async (e) => {
  const list = [...e.target.files], got = {}; e.target.value = ''; if (!list.length) return;
  for (const f of list) { if (!NAME.test(f.name) || f.size > 1e6) { toast(`${f.name} is ${f.size > 1e6 ? 'too large' : 'not a Verilog file'}.`, 'bad'); return; } const raw = await f.arrayBuffer(); let t = new TextDecoder().decode(raw); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(raw); got[f.name] = t; }
  const clash = Object.keys(got).filter(n => n in d.files && d.files[n] !== got[n].replace(/\r\n?/g, '\n')); if (edited() && clash.length && !confirm(`Replace ${clash.join(', ')} in this design?`)) return;
  d = clean({ ...d, files: edited() ? { ...d.files, ...got } : got }); openFile(list[0].name); look();
});
$('#save').addEventListener('click', () => { const a = el('a', { href: URL.createObjectURL(new Blob([code.value], { type: 'text/plain' })), download: open }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); });

// ---- Program
async function program() {
  if (go.disabled) return; if (!on) { toast('The board is off. Press its red power button first.'); return; } clearTimeout(timer); looks++; keep(); go.disabled = true; say('Building');
  const job = { files: { ...d.files }, top: d.top }, r = run ? await load(job) : await check(job); go.disabled = false; if (r.late) { say(''); return; } show(r); if (!r.ok) { say(errors(r)); setView('code'); if (r.choose) topBox.focus(); return; }
  if (run && live?.uses.vga) { setView('monitor'); tell('vga'); } else setView('board'); if (run) { onBoard = JSON.stringify([job.files, job.top]); say('Running on the board'); return; }
  flash = clean(job); onBoard = ''; turn++; drop(); keep(); say('Written to the flash chip'); tell('mode'); toast('Written to the flash chip. Set SW19 to RUN, then turn the power off and on.', 'ok');
}
go.addEventListener('click', program);

// ---- Simulate: a testbench runs in its own worker and fills the waves
const ranBox = $('#ran'), out = $('#out'), outBox = $('#outBox'), benchBox = $('#benches'), cursor = $('#cursor'), sim = $('#simulate'), haltBtn = $('#halt'), onBtn = $('#goOn'), HOW = 'Pick a time on the waves to read all values there. A second pick measures the time between the two.';
const waves = new Waves($('#wave'), cursor, wave, keep); let bench = null, ran = '', ranText = '', chosen = '', judging = null;
const paintRan = () => { ranBox.textContent = ranText + (ran && ranText && ran !== JSON.stringify(d.files) ? '. The code has changed since' : ''); }, tellRan = (t) => { ranText = t; paintRan(); };
const busy = (on) => { haltBtn.hidden = !on; if (on) onBtn.hidden = true; };
/** Runs the testbench in the files, or the hidden one of an exercise. */
function simulate(exercise = null) {
  judging = exercise; clearTimeout(timer); looks++; keep(); bench?.terminate(); const w = bench = new Worker(new URL('./fpga/bench.js', import.meta.url), { type: 'module' }); ran = JSON.stringify(d.files); out.textContent = ''; say(''); tellRan('Building'); busy(true);
  w.addEventListener('message', ({ data }) => { if (bench === w) hearBench(data); }); w.addEventListener('error', (e) => { e.preventDefault(); if (bench === w) hearBench({ type: 'end', state: 'bad', notes: [{ kind: 'error', text: `The simulator itself failed here${e.message ? `: ${e.message}` : ''}.` }] }); }); w.postMessage({ type: 'run', files: { ...d.files, ...(exercise && { [HIDDEN]: exercise.check }) }, top: exercise ? 'exercise' : chosen, near: open });
}
function hearBench(m) {
  if (judging && judging !== task) judging = null; if (judging && m.notes) m.notes = [...(m.notes.some(n => n.file === HIDDEN) ? [{ kind: 'error', text: `The check needs the module ${task.module} with these ports: ${task.ports.join(', ').replace(/ +/g, ' ')}.` }] : []), ...m.notes.filter(n => n.file !== HIDDEN)];
  if (m.benches) { $('#benchPick').hidden = !!judging || m.benches.length < 2; benchBox.replaceChildren(...m.benches.map(n => el('option', { value: n }, n))); if (m.top) benchBox.value = m.top; }
  if (m.text) { out.append(m.text); outBox.hidden = false; out.scrollTop = out.scrollHeight; } if (m.type === 'begin') { $('#noWaves').hidden = true; outBox.hidden = true; if (!judging || !phone.matches) setView('waves'); tellRan('Running'); return; } if (m.type === 'time') { tellRan(`Running, ${m.at}`); return; }
  busy(false); show(m); const { at } = m; onBtn.hidden = !['quiet', 'stop', 'halt'].includes(m.state);
  tellRan({ finish: `Finished at ${at}`, stop: `Stopped at ${at} by $stop`, idle: `Ended at ${at}, nothing more can happen`, quiet: `Paused at ${at}. There is no $finish and only clocks are left`, halt: `Stopped at ${at}`, full: `Stopped at ${at}, too many changes to keep`, error: `Stopped at ${at} by an error`, none: 'There is no testbench here', bad: 'The code has an error' }[m.state] + (!m.waves && waves.data ? '. These waves are from the run before' : ''));
  if (!m.waves && judging) { say(''); judged(m); return; } if (!m.waves) { outBox.hidden = true; say(m.state === 'none' ? 'There is no testbench here' : errors(m)); if (phone.matches) setView('code'); return; } for (const id of ['wave', 'cursor', 'signals', 'picture']) $(`#${id}`).hidden = false; cursor.textContent = HOW; waves.show(m.waves); if (judging) judged(m); else if (m.state === 'error') say(ranText);
}
sim.addEventListener('click', () => simulate()); benchBox.addEventListener('change', () => { chosen = benchBox.value; simulate(); });
haltBtn.addEventListener('click', () => { const w = bench; w.postMessage({ type: 'stop' }); setTimeout(() => { if (bench === w && !haltBtn.hidden) { w.terminate(); bench = null; busy(false); tellRan('Stopped'); } }, 3000); });
onBtn.addEventListener('click', () => { busy(true); tellRan('Running'); bench.postMessage({ type: 'on' }); });
$('#signals').addEventListener('click', (e) => { const on = !waves.edit; e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Done' : 'Signals'; waves.setEdit(on); });
$('#picture').addEventListener('click', async () => { const a = el('a', { href: URL.createObjectURL(await waves.picture()), download: `${waves.data.top}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); });

// the board, its monitor or the waves; a phone shows the code in the same place too
const phone = matchMedia('(max-width: 760px)');
function setView(v) {
  if (v === 'code' && !phone.matches) return; main.dataset.view = v; for (const b of $$('#views button')) b.setAttribute('aria-selected', String(b.dataset.view === v)); for (const b of $$('#side button')) b.setAttribute('aria-pressed', String(b.dataset.view === (v === 'code' ? 'board' : v)));
  fitBtn.title = v === 'waves' ? 'Show the whole run' : 'Show the whole board'; fitBtn.setAttribute('aria-label', fitBtn.title);
}
$$('#views button, #side button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view))); setView('board');

paintPause(); put('power', true); put('mode', true); for (let n = 0; n < 4; n++) put(`KEY${n}`, false); board.lamp('poweron', true); paintSwitches(); back.hidden = !mine; info.textContent = 'Pick any part of the board to see its name and pin.'; openFile(open); paintTask(); wake();
const sent = await takeSharedCircuit(), shared = clean(sent); if (shared) use(shared, 'Opened the shared design. Press Program to run it.'); else { if (sent) toast('That link does not hold a design for this board.', 'bad'); look(); }
