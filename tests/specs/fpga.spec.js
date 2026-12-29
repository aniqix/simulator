// The FPGA board: the Verilog engine against values checked with Icarus Verilog, and the page around it.
const { test, expect } = require('@playwright/test');
const { watchErrors, openWith, expectCleanText } = require('./helpers.js');

test('24 designs give the values Icarus Verilog gives', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { compile } = await import('/js/fpga/compile.js'), text = (n) => fetch('/tests/fixtures/' + n).then(x => x.text());
    const files = { 'fpga-cases.v': await text('fpga-cases.v'), 'fpga-cases.sv': await text('fpga-cases.sv') }, parsed = parse(files), wrong = []; let read = 0;
    for (const [name, c] of Object.entries(JSON.parse(await text('fpga-cases.json')))) {
      const chip = compile(parsed, name, files, { clocks: ['clk'] });
      c.steps.forEach(([ins, outs], k) => { chip.poke(Object.fromEntries(c.ins.map((n, i) => [n, BigInt('0x' + ins[i])]))); chip.run(1); outs.forEach((v, i) => { if (v === null) return; read++; const got = BigInt(chip.read(c.outs[i])).toString(16); if (got !== v) wrong.push(`${name} step ${k} ${c.outs[i]}: ${got}, not ${v}`); }); });
    }
    return { read, wrong };
  });
  expect(r.wrong.slice(0, 5)).toEqual([]); expect(r.read).toBeGreaterThan(1500);
});

test('mistakes stop the build and name their line', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { compile } = await import('/js/fpga/compile.js');
    const said = (body) => { const files = { 'top.v': `module top(input CLOCK_50, input [3:0] KEY, input [17:0] SW, output [17:0] LEDR);\n${body}\nendmodule` }; try { const c = compile(parse(files), 'top', files); c.poke({}); c.run(10); return c.notes.map(n => `warn ${n.line} ${n.text}`).join(' ') || 'fine'; } catch (e) { if (!e.file) throw e; return `error ${e.line} ${e.message}`; } };
    return ['assign LEDR = SW', 'assign LEDR = sw;', 'reg q;\nalways @(posedge CLOCK_50) if (SW[0] = 1) q <= 1;', 'always @(*) LEDR = SW;', 'foo u1(CLOCK_50);', 'assign LEDR = SW;\nassign LEDR[3] = KEY[0];', 'reg q;\nalways #5 q = ~q;\nassign LEDR = q;',
      'reg q;\nalways @(*) if (SW[0]) q = SW[1];\nassign LEDR = q;', 'wire a;\nassign a = ~a;\nassign LEDR = a;', "assign LEDR = 4'b1021;", 'logic q;\nassign LEDR = q;', 'assign LEDR = SW;'].map(said);
  });
  const want = [/^error [23] .*;/, /^error 2 .*SW/, /^error 3 .*==/, /^error 2 .*LEDR/, /^error 2 .*foo/, /^error 3 .*LEDR/, /^error 3 /, /^warn 3 .*latch/i, /^error \d .*settle/, /^error 2 /, /^error 2 .*SystemVerilog|^error 2 .*\.sv/, /^fine$/];
  want.forEach((w, i) => expect(r[i]).toMatch(w));
});

test('the LCD follows its data sheet', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { Lcd } = await import('/js/fpga/lcd.js'), l = new Lcd(), text = () => String.fromCharCode(...l.view().codes); let t = 0; const send = (rs, v, wait = 2500, width = 20) => { l.enable(t, 1, rs, 0, v); t += width; l.enable(t, 0, rs, 0, v); t += wait; };
    l.power(0, true); send(0, 0x38); const early = l.lost; t += 1e6; for (const c of [0x38, 0x0c, 0x06]) send(0, c); send(0, 1, 90000); for (const c of 'Hi') send(1, c.charCodeAt(0)); send(0, 0xc0); send(1, 0x21); const a = text(), lost = l.lost;
    send(1, 0x41, 100); send(1, 0x42); const busy = l.lost - lost; send(1, 0x43, 2500, 3); return { early, a, busy, thin: l.thin, show: l.view().show };
  });
  expect(r.early).toBe(1); expect(r.a).toBe('Hi'.padEnd(16) + '!'.padEnd(16)); expect(r.busy).toBe(1); expect(r.thin).toBe(1); expect(r.show).toBe(true);
});

test('testbenches print what Icarus Verilog prints', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { Sim, benches } = await import('/js/fpga/sim.js'), text = (n) => fetch('/tests/fixtures/' + n).then(x => x.text()), out = [];
    for (const { files: list, text: want } of Object.values(JSON.parse(await text('fpga-bench.json')))) { const files = Object.fromEntries(await Promise.all(list.map(async n => [n, await text(n)]))), p = parse(files), s = new Sim(p, benches(p.modules)[0], files); out.push({ state: s.run(), got: s.out.join('').split('\n'), want: want.split('\n') }); }
    return out;
  });
  expect(r.length).toBe(2); for (const { state, got, want } of r) { expect(got).toEqual(want); expect(want.length).toBeGreaterThan(12); expect(state).toBe('finish'); }
});

test('a testbench that is wrong or never ends says so', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { Sim } = await import('/js/fpga/sim.js');
    const said = (body) => { const files = { 'tb.v': `module tb;\nreg clk = 0; reg [3:0] n = 0; reg a; wire y = ~a;\n${body}\nendmodule` }; let s; try { s = new Sim(parse(files), 'tb', files); } catch (e) { if (!e.file) throw e; return `stop ${e.line} ${e.message}`; } const state = s.run(); return [state, s.when(s.now), s.error && `${s.error.line} ${s.error.message}`, ...s.after().map(n => `${n.line} ${n.text}`)].filter(Boolean).join(' '); };
    return ['initial begin a = 0; #7 $finish; end', 'always #5 clk = ~clk;', 'initial forever n = n + 1;', 'always clk = ~clk;', 'initial @(posedge clk) $finish;', 'initial y = 1;', 'initial force a = 1;', 'initial begin #5 a = 1; $stop; end'].map(said);
  });
  const want = [/^finish 7 ns$/, /^quiet /, /^error 0 3 Time stands still/, /^stop 3 .*no # or @/, /^idle 0 3 .*still waiting/, /^stop 3 y .*must be a reg/, /^stop 3 Not supported: force/, /^stop 5 ns$/];
  want.forEach((w, i) => expect(r[i]).toMatch(w));
});

test('the RS-232 cable keeps the exact time of each bit', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { compile } = await import('/js/fpga/compile.js'), { Serial } = await import('/js/fpga/serial.js'), all = Array.from({ length: 256 }, (_, i) => i);
    const board = (body, baud, bytes, clocks) => {
      const pc = new Serial(), files = { 'u.v': `module u(input CLOCK_50, input UART_RXD, output reg UART_TXD, output reg [15:0] LEDR = 0);\n${body}\nendmodule` }; pc.speed(baud); const c = compile(parse(files), 'u', files, { hooks: [{ watch: 'UART_TXD', args: [], call: (t, v) => pc.line(t, v) }] });
      c.poke({ UART_RXD: 1 }); pc.line(0, c.read('UART_TXD')); pc.queue.push(...bytes); while (c.clocks < clocks) { const [v, left] = pc.drive(c.clocks); c.poke({ UART_RXD: v }); c.run(Math.min(left, clocks - c.clocks)); } pc.listen(c.clocks); return { got: pc.got.join(), bad: pc.bad, stuck: pc.stuck(c.clocks), low: c.read('LEDR') };
    }, LOOP = 'always @(*) UART_TXD = UART_RXD;\nalways @(posedge CLOCK_50) if (!UART_RXD) LEDR <= LEDR + 1;';
    return { all: all.join(), slow: board(LOOP, 9600, all, 50e6 / 9600 * 2570), fast: board(LOOP, 115200, all, 50e6 / 115200 * 2570), A: board(LOOP, 115200, [0x41], 9000), stuck: board('always @(*) UART_TXD = 0;', 115200, [], 20000), glitch: board('always @(posedge CLOCK_50) UART_TXD <= 1;', 115200, [], 20000) };
  });
  expect(r.slow.got).toBe(r.all); expect(r.fast.got).toBe(r.all); expect(r.A.low).toBe(3038); // an A has 7 bits at 0, each 50,000,000 / 115200 clocks long
  expect(r.stuck).toMatchObject({ got: '', bad: 1, stuck: true }); expect(r.glitch).toMatchObject({ got: '', bad: 0, stuck: false });
});

// a picture whose every pixel tells its place, in any timing
const VIDEO = ({ H = [640, 16, 96, 48], V = [480, 10, 2, 33], clk = 'pix', en = 'if (pix)', inv = '~', blank = 'on', vs = 'v' } = {}) => { const sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0); return { 'v.v': `module v(input CLOCK_50, output [7:0] VGA_R, VGA_G, VGA_B, output VGA_CLK, VGA_BLANK_N, VGA_HS, VGA_VS);
reg pix = 0; always @(posedge CLOCK_50) pix <= ~pix;
reg [10:0] x = 0, y = 0; always @(posedge CLOCK_50) ${en} begin x <= (x == ${sum(H, 4) - 1}) ? 0 : x + 1; if (x == ${sum(H, 4) - 1}) y <= (y == ${sum(V, 4) - 1}) ? 0 : y + 1; end
wire on = x < ${H[0]} && y < ${V[0]}, h = ${inv}(x >= ${sum(H, 2)} && x < ${sum(H, 3)}), v = ${inv}(y >= ${sum(V, 2)} && y < ${sum(V, 3)});
assign VGA_CLK = ${clk}, VGA_BLANK_N = ${blank}, VGA_HS = h, VGA_VS = ${vs}, VGA_R = x[7:0], VGA_G = y[7:0], VGA_B = {x[9:8], y[9:8], 4'd5};
endmodule` }; };

test('the monitor puts every pixel in its place and explains a wrong signal', async ({ page }) => {
  await page.goto('about.html'); const S = { H: [800, 56, 120, 64], V: [600, 37, 6, 23], clk: '~CLOCK_50', en: '', inv: '' }, sets = [{}, { clk: '~pix' }, { clk: 'CLOCK_50' }, { inv: '' }, S, { clk: "1'b0" }, { clk: 'CLOCK_50', en: '' }, { blank: "1'b0" }, { vs: "1'b1" }].map(VIDEO);
  const r = await page.evaluate(async (sets) => {
    const { parse } = await import('/js/fpga/parse.js'), { compile } = await import('/js/fpga/compile.js'), { Monitor, VIDEO } = await import('/js/fpga/monitor.js'), into = new Uint32Array(1 << 17);
    return sets.map(files => {
      const c = compile(parse(files), 'v', files, { hooks: [{ ...VIDEO, into }] }), m = new Monitor(true); while (c.clocks < 2.8e6) { c.run(99991); m.take(into, c.samples(), c.clocks); } const s = m.state(c.clocks), w = m.mode?.w; let wrong = 0;
      m.fresh?.forEach((p, i) => { const x = i % w, y = i / w | 0; if (p !== ((0xff000000 | x & 255 | (y & 255) << 8 | ((x >> 8) << 6 | (y >> 8) << 4 | 5) << 16) >>> 0)) wrong++; }); return [s.mode ?? s.text, m.fresh?.length ?? 0, wrong, s.hint];
    });
  }, sets), VGA = ['640 x 480, 60 Hz', 307200, 0, ''];
  expect(r.slice(0, 5)).toEqual([VGA, VGA, VGA, VGA, ['800 x 600, 72 Hz', 480000, 0, '']]);
  expect(r[5]).toEqual(['No signal', 0, 0, expect.stringMatching(/^VGA_CLK does not move/)]); expect(r[6]).toEqual(['Out of range', 0, 0, expect.stringMatching(/62\.5 kHz with 525 lines/)]); expect(r[7][3]).toMatch(/VGA_BLANK_N stays at 0/); expect(r[8]).toEqual(['No signal', 0, 0, expect.stringMatching(/^VGA_VS does not move/)]);
});

test('each exercise takes a right answer and finds a mistake', async ({ page }) => {
  await page.goto('about.html');
  const r = await page.evaluate(async () => {
    const { parse } = await import('/js/fpga/parse.js'), { Sim } = await import('/js/fpga/sim.js'), { EXERCISES, HIDDEN } = await import('/js/fpga/exercises.js'), text = (n) => fetch('/tests/fixtures/' + n).then(x => x.text()), right = await text('fpga-right.v'), wrong = await text('fpga-wrong.v');
    const said = (e, code) => { const files = { 'a.v': code, [HIDDEN]: e.check }, s = new Sim(parse(files), 'exercise', files), state = s.run(); return `${state} ${s.out.join('').trim().split('\n').at(-1).replace(/\d+/g, 'n')}${s.notes.some(n => n.file === HIDDEN) ? ' with a note' : ''}`; };
    return EXERCISES.flatMap(([, l]) => l).map(e => [e.id, said(e, right), said(e, wrong), said(e, Object.values(e.files)[0])]);
  });
  expect(r.length).toBe(16); for (const [id, ...all] of r) expect([id, ...all]).toEqual([id, 'finish All n cases are right.', 'finish n of n cases are right.', 'finish n of n cases are right.']);
});

// ---- the page
const light = (page, name) => page.locator(`[data-light="${name}"]`).evaluate(e => +e.getAttribute('opacity') > 0.5);
const isLit = (page, name, on = true) => expect.poll(() => light(page, name), { message: `${name} ${on ? 'on' : 'off'}` }).toBe(on);
const digit = (page, k) => page.evaluate((k) => [0, 1, 2, 3, 4, 5, 6].map(i => +(+document.querySelector(`[data-light="HEX${k}[${i}]"]`).getAttribute('opacity') > 0.5)).join(''), k);
const speed = (page) => page.locator('#speed'), status = (page) => page.locator('#status'), part = (page, id) => page.locator(`[data-part="${id}"]`);
const demo = (page) => expect(speed(page)).toHaveText(/^Factory demo: .*50 MHz/, { timeout: 15000 });
const example = async (page, id) => { await page.locator('#example').selectOption(id); await page.locator('#program').click(); await expect(status(page)).toHaveText('Running on the board', { timeout: 15000 }); };
const design = (files, more = {}) => ({ 'bn-fpga': { v: 1, files, ...more } });
const lcd = (page) => part(page, 'lcd');

test('the board starts with the demo and runs a design', async ({ page }) => {
  const w = watchErrors(page); await page.goto('fpga.html'); await demo(page); await expect(lcd(page)).toHaveAttribute('aria-label', 'LCD: Welcome to the / Altera DE2-115');
  await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^switches/, { timeout: 15000 }); await expect(lcd(page)).toHaveAttribute('aria-label', 'LCD: blank');
  await part(page, 'SW3').click(); await isLit(page, 'LEDR3'); await isLit(page, 'LEDR2', false); await expect(page.locator('#info')).toHaveText('SW3 PIN_AD27. Up, logic 1.');
  await part(page, 'SW3').click(); await isLit(page, 'LEDR3', false);
  const k = await part(page, 'KEY2').boundingBox(); await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await page.mouse.down(); await isLit(page, 'LEDG2'); await page.mouse.up(); await isLit(page, 'LEDG2', false);
  await part(page, 'SW17').focus(); await page.keyboard.press('Space'); await isLit(page, 'LEDR17'); await expect(part(page, 'SW17')).toHaveAttribute('aria-checked', 'true');
  await part(page, 'KEY0').focus(); await page.keyboard.down('Space'); await isLit(page, 'LEDG0'); await page.keyboard.up('Space'); await isLit(page, 'LEDG0', false);
  await part(page, 'eth0').click(); await expect(page.locator('#info')).toHaveText('Ethernet port 0 Only drawn here, not simulated.'); await expectCleanText(page); w.done();
});

test('the examples do what they say', async ({ page }) => {
  const w = watchErrors(page); await page.goto('fpga.html'); await demo(page);
  await example(page, 'counter'); expect(await digit(page, 0)).toBe('1111110'); for (let i = 0; i < 3; i++) { await part(page, 'KEY1').focus(); await page.keyboard.press('Enter', { delay: 60 }); await page.waitForTimeout(60); } await expect.poll(() => digit(page, 0)).toBe('1111001');
  await example(page, 'lcd'); await expect(lcd(page)).not.toHaveAttribute('aria-label', 'LCD: blank'); await expect(page.locator('#hint')).toBeHidden();
  await example(page, 'blink'); await isLit(page, 'LEDR0'); await isLit(page, 'LEDR0', false); w.done();
});

test('power, RUN and PROG treat a design as the real board does', async ({ page }) => {
  const w = watchErrors(page); await page.goto('fpga.html'); await demo(page); await example(page, 'switches');
  await part(page, 'power').click(); await expect(speed(page)).toHaveText('Power off'); await page.locator('#program').click(); await expect(page.locator('.toast')).toHaveText(/board is off/);
  await part(page, 'power').click(); await demo(page); // a design loaded at RUN is gone
  await part(page, 'mode').click(); await page.locator('#program').click(); await expect(status(page)).toHaveText('Written to the flash chip', { timeout: 15000 }); await expect(speed(page)).toHaveText('No design in the chip');
  await part(page, 'power').click(); await part(page, 'power').click(); await expect(speed(page)).toHaveText('No design in the chip'); // still at PROG
  await part(page, 'power').click(); await part(page, 'mode').click(); await part(page, 'power').click(); await expect(speed(page)).toHaveText(/^switches/, { timeout: 15000 });
  await page.reload(); await expect(speed(page)).toHaveText(/^switches/, { timeout: 15000 }); // the flash keeps it
  await part(page, 'epcs').click(); await page.getByRole('button', { name: 'Restore the factory demo' }).click(); await part(page, 'power').click(); await part(page, 'power').click(); await demo(page); w.done();
});

test('an error blocks Program and the old design runs on', async ({ page }) => {
  await page.goto('fpga.html'); await demo(page); await example(page, 'switches');
  await page.locator('#code').fill('module bad(input [17:0] SW, output [17:0] LEDR);\nassign LEDR = SW\nendmodule'); await page.locator('#program').click();
  await expect(status(page)).toHaveText('The code has an error'); await expect(page.locator('#notes li.error')).toHaveCount(1); await expect(speed(page)).toHaveText(/^switches/); await part(page, 'SW5').click(); await isLit(page, 'LEDR5');
  await page.locator('#notes button').click(); expect(await page.evaluate(() => document.activeElement.id)).toBe('code'); await expect(page.locator('#gutter .error')).toHaveCount(1);
  await page.locator('#code').fill('module good(input [17:0] SW, output [17:0] LEDR, output [7:0] UART);\nassign LEDR = ~SW;\nassign UART = 0;\nendmodule'); await page.locator('#code').press('Control+Enter');
  await expect(speed(page)).toHaveText(/^good/, { timeout: 15000 }); await expect(page.locator('#notes li.warn')).toHaveText(/UART/); await isLit(page, 'LEDR0'); await isLit(page, 'LEDR5', false);
});

test('pause and step move one clock at a time', async ({ page }) => {
  await openWith(page, 'fpga.html', design({ 'c.v': 'module c(input CLOCK_50, output [7:0] LEDG);\nreg [7:0] q = 0;\nalways @(posedge CLOCK_50) q <= q + 1;\nassign LEDG = q;\nendmodule' })); await demo(page); const step = page.getByRole('button', { name: /^Run one clock/ });
  await expect(step).toBeDisabled(); await page.getByRole('button', { name: 'Stop the clock' }).click(); await page.locator('#program').click(); await expect(speed(page)).toHaveText('c: paused at clock 0', { timeout: 15000 });
  await step.click(); await expect(speed(page)).toHaveText('c: paused at clock 1'); await isLit(page, 'LEDG0'); await step.click(); await isLit(page, 'LEDG1'); await isLit(page, 'LEDG0', false);
  await page.getByRole('button', { name: 'Run the clock again' }).click(); await expect(speed(page)).toHaveText(/MHz$/);
});

test('several files, the top module and the hints', async ({ page }) => {
  const HALF = 'module half(input a, output y);\nassign y = ~a;\nendmodule\n';
  await openWith(page, 'fpga.html', design({ 'one.v': 'module one(input [17:0] SW, output [17:0] LEDR);\nhalf h(SW[0], LEDR[0]);\nassign LEDR[17:1] = 0;\nendmodule', 'half.v': HALF })); await demo(page);
  await expect(page.locator('#files button')).toHaveText(['one.v', 'half.v']); await page.locator('#program').click(); await isLit(page, 'LEDR0'); await expect(page.locator('#topPick')).toBeHidden();
  page.once('dialog', d => d.accept('two')); await page.locator('#add').click(); await expect(page.locator('#files button')).toHaveText(['one.v', 'half.v', 'two.v']);
  await page.locator('#code').fill('module two(output [17:0] LEDR, output LCD_EN, LCD_RS, LCD_RW, output [7:0] LCD_DATA);\nassign LEDR = 4;\nassign {LCD_EN, LCD_RS, LCD_RW, LCD_DATA} = 0;\nendmodule'); await expect(page.locator('#topPick')).toBeVisible();
  await page.locator('#program').click(); await expect(status(page)).toHaveText('Choose the top module'); await page.locator('#top').selectOption('two'); await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^two/, { timeout: 15000 }); await isLit(page, 'LEDR2'); await expect(page.locator('#hint')).toHaveText(/LCD_ON/);
  page.once('dialog', d => d.accept()); await page.locator('#remove').click(); await expect(page.locator('#files button')).toHaveText(['one.v', 'half.v']); await page.locator('#files button', { hasText: 'half.v' }).click(); await expect(page.locator('#code')).toHaveValue(HALF);
  await page.reload(); await expect(page.locator('#files [aria-selected="true"]')).toHaveText('half.v');
});

test('typing, opening files and going back to my own code', async ({ page }) => {
  await page.goto('fpga.html'); await demo(page); const code = page.locator('#code');
  await page.locator('#open').setInputFiles([{ name: 'mine.v', mimeType: 'text/plain', buffer: Buffer.from('module mine(output [17:0] LEDR);\r\nassign LEDR = 1;\r\nendmodule\r\n') }, { name: 'tb_mine.v', mimeType: 'text/plain', buffer: Buffer.from('`timescale 1ns/1ps\nmodule tb_mine;\nwire [17:0] LEDR;\nmine u(LEDR);\ninitial begin #10 $display("%b", LEDR); $finish; end\nendmodule\n') }]);
  await expect(page.locator('#files button')).toHaveText(['mine.v', 'tb_mine.v']); await expect(page.locator('#topPick')).toBeHidden(); await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^mine/, { timeout: 15000 }); await isLit(page, 'LEDR0');
  await code.fill('begin'); await code.press('End'); await code.press('Enter'); await code.press('Tab'); await code.pressSequentially('a;'); await code.press('Enter'); await code.pressSequentially('b;'); await expect(code).toHaveValue('begin\n    a;\n    b;');
  await page.locator('#example').selectOption('blink'); await expect(page.locator('#files button')).toHaveText(['blink.v']); await page.locator('#back').click(); await expect(page.locator('#files button')).toHaveText(['mine.v', 'tb_mine.v']); await expect(code).toHaveValue('begin\n    a;\n    b;');
});

test('a design travels as a link and as a project', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']); const files = { 'gift.v': 'module gift(input [17:0] SW, output [17:0] LEDR);\nassign LEDR = SW ^ 1;\nendmodule' };
  await openWith(page, 'fpga.html', design(files, { sw: 6 })); await demo(page); await page.getByRole('button', { name: /^Send this design/ }).click(); await expect(page.locator('.toast')).toHaveText(/exact design/); const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.locator('.tb-proj').click(); await page.locator('.proj-dlg input.input').fill('Gift'); await page.getByRole('button', { name: 'Save this design', exact: true }).click(); await page.getByRole('button', { name: 'Close' }).click(); await page.locator('#example').selectOption('lcd');
  await page.locator('.tb-proj').click(); await page.locator('.proj-dlg').getByRole('button', { name: 'Open', exact: true }).click(); await expect(page.locator('#code')).toHaveValue(files['gift.v']);
  const other = await context.newPage(); await other.addInitScript(() => localStorage.removeItem('bn-fpga')); await other.goto(link); await expect(other.locator('#code')).toHaveValue(files['gift.v']); expect(new URL(other.url()).hash).toBe(''); await expect(part(other, 'SW2')).toHaveAttribute('aria-checked', 'true');
  await other.locator('#program').click(); await isLit(other, 'LEDR0'); await isLit(other, 'LEDR1'); await isLit(other, 'LEDR3', false);
});

test('the phone shows the board or the code @phone', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 }); const w = watchErrors(page); await page.goto('fpga.html'); await demo(page);
  await expect(page.locator('#code')).toBeHidden(); await page.getByRole('tab', { name: 'Code' }).click(); await expect(page.locator('#code')).toBeVisible(); await expect(page.locator('#host')).toBeHidden();
  await page.locator('#program').click(); await expect(page.locator('#host')).toBeVisible({ timeout: 15000 }); await page.locator('#strip').getByRole('switch', { name: 'SW9' }).click(); await isLit(page, 'LEDR9'); await expect(part(page, 'SW9')).toHaveAttribute('aria-checked', 'true');
  await page.locator('#strip').getByRole('button', { name: 'KEY3' }).focus(); await page.keyboard.down('Space'); await isLit(page, 'LEDG3'); await page.keyboard.up('Space'); await isLit(page, 'LEDG3', false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0); await expectCleanText(page); w.done();
});

// ---- the terminal on the RS-232 port
const screen = (page) => page.locator('#screen'), keys = (page) => page.locator('#keys input'), LOOP = { 'loop.v': 'module loop(input CLOCK_50, input UART_RXD, output UART_TXD);\nassign UART_TXD = UART_RXD;\nendmodule' };

test('the serial example sends a byte to the terminal', async ({ page }) => {
  const w = watchErrors(page); await page.goto('fpga.html'); await demo(page); await expect(page.locator('#term')).toBeHidden(); await example(page, 'serial'); await expect(screen(page)).toBeVisible(); await expect(keys(page)).toBeHidden(); await expect(page.locator('#notes li')).toHaveCount(0);
  const press = async () => { await part(page, 'KEY1').focus(); await page.keyboard.press('Enter', { delay: 60 }); }; await part(page, 'SW6').click(); await part(page, 'SW0').click(); await press(); await expect(screen(page)).toHaveText('A'); await part(page, 'SW1').click(); await press(); await expect(screen(page)).toHaveText('AC');
  await part(page, 'SW6').click(); await press(); await expect(screen(page)).toHaveText('AC‹03›'); await page.locator('#wipe').click(); await part(page, 'SW6').click(); await part(page, 'SW1').click();
  await page.locator('#baud').selectOption('9600'); await press(); await expect(screen(page)).toHaveText('‹FF›'); // the whole byte is over before the slow side has read its first bit
  await part(page, 'rs232').click(); await expect(page.locator('#info')).toHaveText(/PIN_G9/); await example(page, 'switches'); await expect(page.locator('#term')).toBeHidden(); await expectCleanText(page); w.done();
});

test('keys reach the board and only its answer is shown @phone', async ({ page }) => {
  const w = watchErrors(page); await openWith(page, 'fpga.html', design(LOOP)); await demo(page); await page.locator('#program').click(); await keys(page).click(); await page.keyboard.type('hallo'); await expect(screen(page)).toHaveText('hallo');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace'); await page.keyboard.type('ello'); await expect(screen(page)).toHaveText('hello'); await page.keyboard.press('Enter'); await expect(keys(page)).toHaveValue(''); await page.keyboard.type('J'); await expect(screen(page)).toHaveText('Jello'); // Enter sends CR alone, which goes back to the start of the line
  await keys(page).fill('J' + 'x'.repeat(1200)); await expect(screen(page)).toHaveText('J' + 'x'.repeat(1200)); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0); w.done();
});

test('a line that rests at 0 is explained, and the speed is remembered', async ({ page }) => {
  await openWith(page, 'fpga.html', design({ 'low.v': 'module low(input CLOCK_50, input UART_RXD, output UART_TXD);\nassign UART_TXD = 0;\nendmodule' })); await demo(page); await page.locator('#program').click(); await expect(page.locator('#hint')).toHaveText(/UART_TXD stays at 0/); await page.locator('#baud').selectOption('19200');
  await page.reload(); await demo(page); await expect(page.locator('#baud')).toHaveValue('19200'); await expect(page.locator('#hint')).toBeHidden();
});

// ---- the monitor on the VGA port
const glass = (page) => page.locator('#glass'), pixels = (page, at) => glass(page).evaluate((c, at) => at.map(([x, y]) => [...c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)].map(v => +(v > 127)).join('')).join(' '), at);
const square = (page) => glass(page).evaluate((c) => { const { data } = c.getContext('2d').getImageData(0, 400, 640, 1); for (let x = 0; x < 640; x++) if (data[x * 4] > 127) return x; return -1; });

test('the VGA example draws on the monitor and the keys move its square', async ({ page }) => {
  const w = watchErrors(page), button = page.locator('#side').getByRole('button', { name: 'Monitor' }); await page.goto('fpga.html'); await demo(page); await expect(button).toBeHidden(); await example(page, 'vga'); await expect(page.locator('#notes li')).toHaveCount(0);
  await expect(page.locator('#mode')).toHaveText('640 x 480, 60 Hz'); await expect(glass(page)).toBeVisible(); await expect(page.locator('#host')).toBeHidden(); await expect(page.locator('#hint')).toBeHidden(); await expect(page.locator('#osd')).toHaveText('');
  expect(await pixels(page, [40, 120, 200, 280, 360, 440, 520, 600].map(x => [x, 100]))).toBe('111 110 011 010 101 100 001 000'); expect(await pixels(page, [[79, 0], [80, 0], [639, 479], [0, 319], [0, 320]])).toBe('111 110 000 111 000'); expect(await square(page)).toBe(288);
  const key = (n) => page.locator('#strip').getByRole('button', { name: `KEY${n}` }); await key(3).focus(); await page.keyboard.down('Space'); await expect.poll(() => square(page)).toBeLessThan(260); await page.keyboard.up('Space');
  await key(0).focus(); await page.keyboard.down('Space'); await expect.poll(() => square(page)).toBeGreaterThan(300); await page.locator('#tools').getByRole('button', { name: 'Stop the clock' }).click(); await page.waitForTimeout(100); const still = await square(page); await page.waitForTimeout(200); expect(await square(page)).toBe(still);
  await page.locator('#side').getByRole('button', { name: 'Board' }).click(); await expect(page.locator('#host')).toBeVisible(); await expect(glass(page)).toBeHidden(); await part(page, 'vga').click(); await expect(page.locator('#info')).toHaveText(/^VGA port A monitor/); await button.click(); await expect(glass(page)).toBeVisible();
  await page.locator('#tools').getByRole('button', { name: 'Run the clock again' }).click(); await example(page, 'switches'); await expect(button).toBeHidden(); await expect(page.locator('#host')).toBeVisible(); await expectCleanText(page); w.done();
});

test('a wrong VGA signal is explained on the page @phone', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 }); const w = watchErrors(page), tab = page.getByRole('tab', { name: 'Monitor' }); await openWith(page, 'fpga.html', design(VIDEO({ clk: 'CLOCK_50', en: '' }))); await demo(page); await expect(tab).toBeHidden(); await page.locator('#program').click();
  await expect(page.locator('#osd')).toHaveText('Out of range'); await expect(page.locator('#hint')).toHaveText(/62\.5 kHz/); await expect(tab).toHaveAttribute('aria-selected', 'true'); await page.getByRole('tab', { name: 'Code' }).click(); await expect(glass(page)).toBeHidden(); await page.locator('#code').fill(VIDEO()['v.v']); await page.locator('#program').click();
  await expect(page.locator('#mode')).toHaveText('640 x 480, 60 Hz'); await expect(page.locator('#hint')).toBeHidden(); await expect(page.locator('#osd')).toHaveText(''); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0); await expectCleanText(page); w.done();
});

// ---- Simulate and the waves
const ran = (page) => page.locator('#ran'), row = (page, name) => page.locator('.wv-row', { has: page.locator('.wv-name', { hasText: new RegExp(`^${name}(\\[|$)`) }) });
const simulate = async (page, text) => { await page.locator('#simulate').click(); await expect(ran(page)).toHaveText(text, { timeout: 15000 }); };

test('Simulate runs the testbench and shows its waves and output', async ({ page }) => {
  const w = watchErrors(page); await page.goto('fpga.html'); await demo(page); await page.locator('#example').selectOption('testbench'); await expect(status(page)).toHaveText(/Press Simulate/);
  await simulate(page, 'Finished at 1.28 µs'); await expect(page.locator('#out')).toHaveText(/on for 12 of 16 clocks[^]*PASS\n$/); await expect(page.locator('#host')).toBeHidden(); await expect(row(page, 'SW').locator('output')).toHaveText('15'); await expect(page.locator('.wv-group')).toHaveText(['tb_dimmer', 'dut']);
  // arrow keys go from one change to the next, and the values follow the cursor
  const wave = page.locator('.wv-canvas'), say = page.locator('#cursor'); await wave.focus(); await page.keyboard.press('Home'); await expect(row(page, 'SW').locator('output')).toHaveText('4'); await page.keyboard.press('ArrowRight'); await expect(say).toHaveText('Cursor at 10 ns. 10 ns from the last one, 1/T = 100 MHz.'); await expect(row(page, 'count').locator('output')).toHaveText('1');
  // a click close to a change goes exactly to it: SW becomes 12 at 320 ns, a quarter of the way
  const b = await wave.boundingBox(), at = (await row(page, 'SW').boundingBox()).y + 14; await page.mouse.click(b.x + b.width / 4 + 4, at); await expect(say).toHaveText(/^Cursor at 320 ns\./); await expect(row(page, 'SW').locator('output')).toHaveText('12');
  await row(page, 'SW').locator('.wv-base').click(); await expect(row(page, 'SW').locator('output')).toHaveText('c'); await row(page, 'SW').locator('.wv-base').click(); await expect(row(page, 'SW').locator('output')).toHaveText('1100');
  // the picture has the signal colours in it: red for 1 and blue for 0
  const seen = await wave.evaluate((c) => { const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let red = 0, blue = 0; for (let i = 0; i < data.length; i += 4) { if (data[i] > 200 && data[i + 1] < 90 && data[i + 2] < 90) red++; if (data[i] < 80 && data[i + 2] > 170) blue++; } return red > 200 && blue > 200; }); expect(seen).toBe(true);
  await page.locator('#signals').click(); await expect(row(page, 'LEDR')).toHaveCount(2); await row(page, 'errors').getByRole('checkbox').uncheck(); await page.locator('#signals').click(); await expect(row(page, 'errors')).toHaveCount(0); await expect(row(page, 'LEDR')).toHaveCount(1);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#picture').click()]); expect(file.suggestedFilename()).toBe('tb_dimmer.png');
  // the same files go on the board, and the choices are still there after a reload
  await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^dimmer/, { timeout: 15000 }); await expect(page.locator('#host')).toBeVisible(); await expect(page.locator('.wv-canvas')).toBeHidden(); await page.reload(); await demo(page);
  await page.locator('#side').getByRole('button', { name: 'Waves' }).click(); await expect(page.locator('#noWaves')).toBeVisible(); await simulate(page, 'Finished at 1.28 µs'); await expect(row(page, 'errors')).toHaveCount(0); await expect(row(page, 'SW').locator('output')).toHaveText('1111');
  await page.locator('#code').press('End'); await page.keyboard.type(' '); await expect(ran(page)).toHaveText(/code has changed since$/); await expectCleanText(page); w.done();
});

test('no testbench, a broken one, two of them and one without an end', async ({ page }) => {
  const DUT = 'module inv(input [17:0] SW, output [17:0] LEDR);\nassign LEDR = ~SW;\nendmodule', tb = (name, body) => `module ${name};\nreg [17:0] SW = 0; wire [17:0] LEDR;\ninv u(SW, LEDR);\n${body}\nendmodule`, code = page.locator('#code');
  await openWith(page, 'fpga.html', design({ 'inv.v': DUT })); await demo(page); await page.locator('#simulate').click(); await expect(status(page)).toHaveText('There is no testbench here'); await expect(page.locator('#notes')).toHaveText(/module without ports/); await expect(page.locator('#host')).toBeVisible();
  page.once('dialog', d => d.accept('tb.v')); await page.locator('#add').click(); await code.fill(tb('tb', 'initial begin #5 SV = 1; $finish; end')); await expect(status(page)).toHaveText('The testbench has an error'); await expect(page.locator('#gutter .error')).toHaveText('4');
  await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^inv/, { timeout: 15000 }); await isLit(page, 'LEDR0'); // the design itself is fine
  await page.locator('#simulate').click(); await expect(status(page)).toHaveText('The code has an error'); await code.fill(tb('tb', 'reg clk = 0;\nalways #5 clk = ~clk;\nalways @(posedge clk) SW <= SW + 1;')); await simulate(page, /^Paused at .* only clocks are left$/); const first = await row(page, 'SW').locator('output').textContent();
  await page.locator('#goOn').click(); await expect(row(page, 'SW').locator('output')).not.toHaveText(first); await expect(ran(page)).toHaveText(/^Paused/);
  await code.fill(tb('tb', 'reg clk = 0;\nalways #5 clk = ~clk;\ninitial #900000000 $finish;')); await page.locator('#simulate').click(); await page.locator('#halt').click(); await expect(ran(page)).toHaveText(/^Stopped at/); await expect(page.locator('#halt')).toBeHidden();
  await code.fill(tb('one', 'initial #5 $finish;') + '\n' + tb('two', 'initial #8 $finish;')); await simulate(page, 'Finished at 5 ns'); await page.locator('#benches').selectOption('two'); await expect(ran(page)).toHaveText('Finished at 8 ns');
});

test('the phone shows the waves in a tab of their own @phone', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 }); const w = watchErrors(page); await page.goto('fpga.html'); await demo(page); await page.getByRole('tab', { name: 'Waves' }).click(); await expect(page.locator('#noWaves')).toBeVisible();
  await page.getByRole('tab', { name: 'Code' }).click(); await page.locator('#example').selectOption('testbench'); await simulate(page, 'Finished at 1.28 µs'); await expect(page.getByRole('tab', { name: 'Waves' })).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('#code')).toBeHidden();
  const b = await page.locator('.wv-canvas').boundingBox(); expect(b.width).toBeGreaterThan(200); expect(b.height).toBeGreaterThan(300); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0); await expectCleanText(page); w.done();
});

// ---- exercises
const TWO = (e) => `module two_of_three (input [2:0] SW, output LEDR);\nassign LEDR = ${e};\nendmodule`, judge = async (page, text) => { await page.locator('#judge').click(); await expect(page.locator('#verdict')).toHaveText(text, { timeout: 15000 }); };

test('an exercise is checked, ticked and kept', async ({ page }) => {
  const w = watchErrors(page), code = page.locator('#code'), task = page.locator('#task'), list = page.locator('#exercise'), back = page.locator('#back'); await openWith(page, 'fpga.html', design({ 'own.v': 'module own(input [17:0] SW, output [17:0] LEDR);\nassign LEDR = SW;\nendmodule' })); await demo(page); await expect(task).toBeHidden();
  await list.selectOption('two'); await expect(task).toHaveText(/^\s*Two out of three\. LEDR0 lights/); await expect(code).toHaveValue(/^module two_of_three \([^]*Your code goes here/); await expect(back).toBeVisible(); await judge(page, /^0 of 8 cases are right\. First wrong case at 10 ns: SW = 000\. LEDR is z and should be 0\. A z means/);
  await code.fill(TWO('SW == 3 || SW == 5 || SW == 6')); await expect(page.locator('#verdict')).toHaveText(''); await judge(page, '7 of 8 cases are right. First wrong case at 80 ns: SW = 111. LEDR is 0 and should be 1.'); await expect(page.locator('#cursor')).toHaveText('Cursor at 80 ns.'); await expect(row(page, 'LEDR_want').locator('output')).toHaveText('1'); await expect(page.locator('#outBox')).toBeHidden(); await expect(page.locator('#next')).toBeHidden();
  await code.fill('module other(input [2:0] SW, output LEDR);\nassign LEDR = 0;\nendmodule'); await judge(page, 'The check needs the module two_of_three with these ports: input [2:0] SW, output LEDR.'); await code.fill(TWO('SW[3')); await judge(page, 'The code has an error.');
  await code.fill(TWO('SW > 2 && SW != 4;\ninitial $display("mine")')); await judge(page, /^All 8/); await expect(page.locator('#out')).toBeVisible(); await expect(page.locator('#out')).toHaveText(/^mine\nAll 8/);
  await code.fill(TWO('SW[0] & SW[1] | SW[0] & SW[2] | SW[1] & SW[2]')); await judge(page, 'All 8 cases are right. Press Program to try it on the board.'); await expect(list.locator('option:checked')).toHaveText('✓ Two out of three'); await expect(list.locator('option').first()).toHaveText('Exercises 1/16'); await page.locator('#program').click(); await expect(speed(page)).toHaveText(/^two_of_three.*MHz/, { timeout: 15000 }); await part(page, 'SW0').click(); await isLit(page, 'LEDR0', false); await part(page, 'SW2').click(); await isLit(page, 'LEDR0');
  // the answer is kept with its exercise, and the own code beside them
  await page.locator('#judge').click(); await page.locator('#next').click(); await expect(list).toHaveValue('mirror'); await expect(page.locator('#host')).toBeVisible(); await list.selectOption('two'); await expect(code).toHaveValue(TWO('SW[0] & SW[1] | SW[0] & SW[2] | SW[1] & SW[2]')); await page.reload(); await demo(page); await expect(list).toHaveValue('two'); await expect(code).toHaveValue(/SW\[0\] & SW\[1\]/);
  page.once('dialog', d => d.accept()); await page.locator('#afresh').click(); await expect(code).toHaveValue(/Your code goes here/); await back.click(); await expect(code).toHaveValue(/^module own/); await expect(task).toBeHidden(); await expect(list).toHaveValue(''); await expect(back).toBeHidden(); await expectCleanText(page); w.done();
});

test('a clocked exercise on the phone, then by hand on the board @phone', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 390, height: 844 }); const w = watchErrors(page), code = page.locator('#code'), nine = (n) => `module count_nine(input [1:0] KEY, input SW, output reg [3:0] LEDR);\nalways @(posedge KEY[1]) if (!KEY[0]) LEDR <= 0; else if (SW) LEDR <= LEDR == ${n} ? 0 : LEDR + 1;\nendmodule`; await page.goto('fpga.html'); await demo(page); await page.getByRole('tab', { name: 'Code' }).click(); await page.locator('#exercise').selectOption('nine');
  await code.fill(nine(10)); await judge(page, /First wrong case at 223 ns: KEY = 11, SW = 1\. LEDR is 1010 and should be 0000\.$/); await expect(code).toBeVisible(); await page.getByRole('tab', { name: 'Waves' }).click(); await expect(page.locator('#cursor')).toHaveText('Cursor at 223 ns.'); await page.getByRole('tab', { name: 'Code' }).click(); await code.fill(nine(9)); await judge(page, /^All 160 cases are right/); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.locator('#program').click(); await expect(page.locator('#host')).toBeVisible({ timeout: 15000 }); await page.locator('#strip').getByRole('switch', { name: 'SW0', exact: true }).click(); const key = page.locator('#strip').getByRole('button', { name: 'KEY1' }); for (let i = 0; i < 3; i++) { await key.focus(); await page.keyboard.press('Space', { delay: 80 }); await page.waitForTimeout(80); } await isLit(page, 'LEDR0'); await isLit(page, 'LEDR1'); await isLit(page, 'LEDR2', false); await expectCleanText(page); w.done();
});

test('the breadboard next to it still fits its window', async ({ page }) => {
  await page.goto('digital.html'); await expect(page.locator('.subnav a')).toHaveText(['Breadboard', 'FPGA board']); const [bottom, height] = await page.evaluate(() => [document.querySelector('.lab-main').getBoundingClientRect().bottom, innerHeight]); expect(bottom).toBeLessThanOrEqual(height);
});
