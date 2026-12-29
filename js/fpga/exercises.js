// Small problems with a hidden testbench each. Their ports are pins of the board, so an answer also runs there.
import { HEX7 } from './examples.js';

/** The name of the hidden file. No file of the user can have it. */
export const HIDDEN = '<check>.v';
const port = (p) => { const [, dir, bits = '', name] = /^(\w+) *(\[.*?\])? *(\w+)$/.exec(p); return { out: dir === 'output', bits, name }; };
/**
 * A testbench that runs the module name beside the right values. For each output X, run sets X_want, and "look;" compares them once.
 * The inputs get their first value at 5 ns, because always @(*) waits for a change. The counters are in a memory, which the waves do not draw: n[0] cases, n[1] wrong ones, n[2] is free for run.
 */
function bench(name, ports, tasks, run) {
  const all = ports.map(port), ins = all.filter(p => !p.out), outs = all.filter(p => p.out), told = ins.filter(p => p.name !== 'CLOCK_50'), names = (l, f) => l.map(f).join(', ');
  return `\`timescale 1ns / 1ns
module exercise;
${ins.map(p => `reg ${p.bits} ${p.name};`).join('\n')}
${outs.map(p => `wire ${p.bits} ${p.name}; reg ${p.bits} ${p.name}_want = 0;`).join('\n')}
reg wrong = 0; integer n [0:2];
${name} dut (${names(all, p => `.${p.name}(${p.name})`)});
task look; begin
  n[0] = n[0] + 1; wrong = {${names(outs, p => p.name)}} !== {${names(outs, p => `${p.name}_want`)}}; if (wrong) n[1] = n[1] + 1;
  if (wrong && n[1] == 1) begin $write("First wrong case at %0d ns: ${names(told, p => `${p.name} = %b`)}.", $time, ${names(told, p => p.name)}); ${outs.map(p => `if (${p.name} !== ${p.name}_want) $write(" ${p.name} is %b and should be %b.", ${p.name}, ${p.name}_want);`).join(' ')} $display; end
end endtask
${tasks}
initial begin
  n[0] = 0; n[1] = 0; n[2] = 0; #5 ${run}
  if (n[1] == 0) $display("All %0d cases are right.", n[0]); else $display("%0d of %0d cases are right.", n[0] - n[1], n[0]); $finish;
end
endmodule`;
}
/** Every value of the one input: 2^bits cases. */
const every = (input, bits, want) => (name, ports) => bench(name, ports, '', `${input} = 0; repeat (${2 ** bits}) begin ${want} #5 look; #5 ${input} = ${input} + 1; end`);
/**
 * KEY1 is the clock and KEY0 the reset. tick(1, v) is a clock with the reset pressed; want runs at each clock. SW changes while the clock is low, so that
 * the wrong edge reads an old value. The look before the clock finds outputs that do not wait for it; with a reset it is left out, so that both kinds of reset pass.
 */
const ticks = (want, run) => (name, ports) => { const sw = ports.map(port).find(p => p.name === 'SW'); return bench(name, ports, `task tick(input r, input ${sw?.bits ?? ''} v); begin KEY[0] = !r; #5 KEY[1] = 0; #5 ${sw ? 'SW = v; ' : ''}#3 if (!r) look; #2 KEY[1] = 1; ${want} #3 look; #2; end endtask`, run); };

const CLOCK = 'KEY1 is the clock: it ticks when you let the key go.', RESET = 'at once or at the next tick', KEYS = 'input  [1:0] KEY';
const make = (id, name, module, ports, task, check) => ({ id, name, module, ports, task, check: check(module, ports), files: { [`${module}.v`]: `module ${module} (\n${ports.map(p => `    ${p}`).join(',\n')}\n);\n    // Your code goes here.\n\nendmodule\n` } });

export const EXERCISES = [
  ['Gates', [
    make('keys', 'Key lights', 'key_lights', ['input  [3:0] KEY', 'output [3:0] LEDG'], 'LEDG3 to LEDG0 each light while the key with the same number is pressed. A pressed key gives 0.', every('KEY', 4, 'LEDG_want = ~KEY;')),
    make('stairs', 'Stair light', 'stairs', ['input  [1:0] SW', 'output LEDR'], 'SW0 is at the foot of the stairs and SW1 at the top. Moving either switch changes LEDR0. With both down the light is off.', every('SW', 2, 'LEDR_want = SW[0] + SW[1];')),
    make('two', 'Two out of three', 'two_of_three', ['input  [2:0] SW', 'output LEDR'], 'LEDR0 lights when at least two of the switches SW2, SW1 and SW0 are up.', every('SW', 3, 'LEDR_want = SW == 3 || SW > 4;')),
    make('mirror', 'Mirror', 'mirror', ['input  [7:0] SW', 'output [7:0] LEDR'], 'The lights show the switches in reverse order: SW0 drives LEDR7, SW1 drives LEDR6, and so on up to SW7 and LEDR0.', every('SW', 8, 'LEDR_want = {SW[0], SW[1], SW[2], SW[3], SW[4], SW[5], SW[6], SW[7]};')),
  ]],
  ['Blocks', [
    make('pick', 'Pick a pair', 'pick_pair', ['input  [9:0] SW', 'output [1:0] LEDR'], 'SW9 and SW8 are a number from 0 to 3. LEDR1 and LEDR0 show the pair of switches with that number: 0 is SW1 and SW0, 1 is SW3 and SW2, 2 is SW5 and SW4, 3 is SW7 and SW6.', every('SW', 10, 'LEDR_want = SW[7:0] >> 2 * SW[9:8];')),
    make('highest', 'Highest switch', 'highest', ['input  [3:0] SW', 'output [2:0] LEDR'], 'LEDR1 and LEDR0 give the number of the highest switch that is up, out of SW3 to SW0. LEDR2 lights when any of the four is up. With all four down, all three lights are off.', every('SW', 4, 'LEDR_want = SW > 7 ? 7 : SW > 3 ? 6 : SW > 1 ? 5 : SW > 0 ? 4 : 0;')),
    make('add', 'Adder', 'adder', ['input  [7:0] SW', 'output [4:0] LEDR'], 'SW7 to SW4 and SW3 to SW0 are two numbers from 0 to 15. LEDR4 to LEDR0 show their sum, with the carry on LEDR4.', every('SW', 8, 'LEDR_want = SW / 16 + SW % 16;')),
    make('compare', 'Below, equal, above', 'compare', ['input  [7:0] SW', 'output [2:0] LEDR'], 'SW3 to SW0 is a and SW7 to SW4 is b. Both are two\'s complement numbers from -8 to 7. LEDR2 lights when a < b, LEDR1 when a = b and LEDR0 when a > b.', every('SW', 8, 'LEDR_want = {$signed(SW[3:0]) < $signed(SW[7:4]), SW[3:0] == SW[7:4], $signed(SW[3:0]) > $signed(SW[7:4])};')),
    make('digit', 'One digit', 'digit', ['input  [3:0] SW', 'output [6:0] HEX0'], 'HEX0 shows the number on SW3 to SW0 from 0 to 9 and stays dark from 10 to 15. HEX0[0] is segment a and HEX0[6] is segment g. A segment lights on 0. The 6 has its top line, the 9 its bottom line, and the 7 uses a, b and c.', every('SW', 4, `case (SW) ${HEX7.match(/4'h\d: seg = .*;/g).join(' ').replace(/seg/g, 'HEX0_want')} default: HEX0_want = ~0; endcase`)),
  ]],
  ['Registers', [
    make('store', 'Store a number', 'store', [KEYS, 'input  [8:0] SW', 'output [7:0] LEDR'], `${CLOCK} At a tick, LEDR7 to LEDR0 take the value of SW7 to SW0, but only while SW8 is up. KEY0 pressed sets them to 0, ${RESET}.`, ticks('if (!KEY[0]) LEDR_want = 0; else if (SW[8]) LEDR_want = SW[7:0];', 'tick(1, 0); repeat (40) tick(0, $random); tick(0, 511); tick(1, 511); repeat (10) tick(0, $random);')),
    make('nine', 'Count to nine', 'count_nine', [KEYS, 'input  SW', 'output [3:0] LEDR'], `${CLOCK} While SW0 is up, LEDR3 to LEDR0 count one up at each tick, and after 9 comes 0. While it is down they hold. KEY0 pressed sets the count to 0, ${RESET}.`, ticks('LEDR_want = !KEY[0] ? 0 : (LEDR_want + SW) % 10;', 'tick(1, 0); repeat (23) tick(0, 1); repeat (3) tick(0, 0); repeat (40) tick(0, $random); tick(0, 1); tick(1, 1); repeat (12) tick(0, 1);')),
    make('running', 'Running light', 'running', [KEYS, 'input  SW', 'output [7:0] LEDR'], `${CLOCK} KEY0 pressed lights LEDR0 alone, ${RESET}. At each tick the light moves one place: to the next higher number while SW0 is down, to the next lower one while it is up. LEDR7 and LEDR0 are neighbours, so it never stops.`, ticks('LEDR_want = !KEY[0] ? 1 : SW ? {LEDR_want[0], LEDR_want[7:1]} : {LEDR_want[6:0], LEDR_want[7]};', 'tick(1, 0); repeat (10) tick(0, 0); repeat (12) tick(0, 1); repeat (40) tick(0, $random); tick(1, 1); repeat (3) tick(0, 0);')),
    make('toggle', 'One key, on and off', 'one_key', ['input  CLOCK_50', KEYS, 'output LEDR'], 'Each press of KEY1 changes LEDR0 once, however long the key is held. KEY0 pressed turns the light off. The clock is CLOCK_50, and the light may take up to 4 clocks to follow.', (name, ports) => bench(name, ports, 'always #10 CLOCK_50 = ~CLOCK_50;\ntask clocks(input [4:0] k); begin repeat (k) @(posedge CLOCK_50); #2 look; end endtask', 'CLOCK_50 = 0; KEY = 2; clocks(5); KEY[0] = 1; clocks(5); repeat (2) begin repeat (7) begin KEY[1] = 0; LEDR_want = ~LEDR_want; clocks(5); clocks($random); KEY[1] = 1; clocks(5); clocks($random); end KEY[0] = 0; LEDR_want = 0; clocks(5); KEY[0] = 1; clocks(5); end')),
  ]],
  ['State machines', [
    make('odd', 'Odd number of ones', 'odd_ones', [KEYS, 'input  SW', 'output LEDR'], `${CLOCK} Each tick reads one bit from SW0. LEDR0 lights when the number of ones read so far is odd. KEY0 pressed starts again from none, ${RESET}.`, ticks('LEDR_want = KEY[0] && LEDR_want != SW;', 'tick(1, 1); repeat (40) tick(0, $random); tick(0, 1); if (!LEDR_want) tick(0, 1); tick(1, 1); repeat (6) tick(0, $random);')),
    make('find', 'Find 1 0 1', 'find_101', [KEYS, 'input  SW', 'output LEDR'], `${CLOCK} Each tick reads one bit from SW0. After the tick LEDR0 is 1 if the last three bits were 1, 0, 1, and 0 if not. The last 1 can also begin the next 1 0 1. KEY0 pressed forgets all bits, ${RESET}.`, ticks('n[2] = KEY[0] ? n[2] * 2 + SW : 0; LEDR_want = (n[2] & 7) == 5;', 'tick(1, 1); tick(0, 0); tick(0, 1); tick(0, 0); tick(0, 1); tick(0, 0); tick(0, 1); tick(0, 1); tick(0, 0); tick(0, 0); tick(0, 1); repeat (80) tick(0, $random); tick(0, 1); tick(0, 0); tick(1, 0); tick(0, 1); tick(1, 0); tick(0, 1); tick(0, 0); tick(0, 1);')),
    make('traffic', 'Traffic light', 'traffic', [KEYS, 'output LEDG', 'output [1:0] LEDR'], `${CLOCK} LEDG0 is green, LEDR1 yellow and LEDR0 red, and exactly one is lit. KEY0 pressed starts with green, ${RESET}. Tick 4 after that changes to yellow, tick 5 to red and tick 8 back to green, and so on.`, ticks('n[2] = KEY[0] ? (n[2] + 1) % 8 : 0; LEDG_want = n[2] < 4; LEDR_want = n[2] < 4 ? 0 : n[2] == 4 ? 2 : 1;', 'tick(1, 0); repeat (26) tick(0, 0); tick(1, 0); repeat (6) tick(0, 0); tick(1, 0); repeat (9) tick(0, 0);')),
  ]],
];
