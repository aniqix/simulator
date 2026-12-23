// Analog lab experiments: breadboard reference build + circuit diagram + notes.
import { G } from './engine.js';
import { PRESETS } from './presets.js';

// ---- schematic helpers (grid units)
const two = (type, x1, y1, x2, y2, props = {}) => ({ type, p: [[x1 * G, y1 * G], [x2 * G, y2 * G]], ...props });
const one = (type, x, y, props = {}) => ({ type, p: [[x * G, y * G]], ...props });
const W = (x1, y1, x2, y2) => two('wire', x1, y1, x2, y2);
const preset = (id) => PRESETS.find(p => p.id === id).els;

// mains transformer with its corner at (x, y): T1 at (x + 5, y), the tap h lower, T2 at 2h
const XF = (x, y, volts, h = 4) => [
  two('AC', x, y + 2 * h, x, y, { wave: 'sine', label: '230 V' }), W(x, y, x + 3, y), W(x, y + 2 * h, x + 3, y + 2 * h), two('L', x + 3, y, x + 3, y + 2 * h, { label: ' ' }),
  W(x + 3.85, y + h - 1.4, x + 3.85, y + h + 1.4), W(x + 4.15, y + h - 1.4, x + 4.15, y + h + 1.4),
  two('L', x + 5, y + h, x + 5, y, { label: 'T1 ' + volts + ' V' }), two('L', x + 5, y + 2 * h, x + 5, y + h, { label: 'T2 ' + volts + ' V' }),
];

// ---- breadboard helpers
const R = (a, b, value) => ({ type: 'R', holes: [a, b], value });
const C = (a, b, value) => ({ type: 'C', holes: [a, b], value });
const CE = (plus, minus, value) => ({ type: 'CE', holes: [plus, minus], value });
const L = (a, b, value) => ({ type: 'L', holes: [a, b], value });
const D = (anode, cathode) => ({ type: 'D', holes: [anode, cathode] });
const LED = (anode, cathode, color = 'red') => ({ type: 'LED', holes: [anode, cathode], color });
const Z = (anode, cathode, vz) => ({ type: 'Z', holes: [anode, cathode], value: vz });
const NPN = (row, baseCol) => ({ type: 'NPN', holes: [row + (baseCol - 1), row + baseCol, row + (baseCol + 1)] }); // C B E
const BAT = (plus, minus, value) => ({ type: 'BAT', holes: [plus, minus], value });
const XFMR = (row, tapCol, value) => ({ type: 'XFMR', holes: [row + (tapCol - 1), row + tapCol, row + (tapCol + 1)], value }); // T1 CT T2
const OA = (col) => ({ type: 'OA', col: col - 1 }); // col = breadboard column of pin 1
const LM358 = (col) => ({ type: 'LM358', col: col - 1 });
const IC = (chip, col) => ({ type: 'IC', chip, col: col - 1 });
// inputs A and B of a gate are the two supplies: 0 V or 5 V, all four rows
const AB = [[0, 0], [0, 5], [5, 0], [5, 5]].map(([var1, var2]) => ({ var1, var2 }));
const w = (a, b) => ({ a, b });

const RAILS_TOP = [w('var1', 'tp2'), w('g1', 'tn3')];
const OPAMP_PWR = [w('p12', 'tp2'), w('g0', 'tn3'), w('m12', 'bp2'), w('g2', 'bn3'), w('a31', 'tp31'), w('j33', 'bp33')];

const DC = 0.02;

export const AEXPERIMENTS = [
  // ------------------------------------------------------------ DC circuits
  {
    id: 'ohm', group: 'DC circuits', title: "Ohm's law",
    aim: 'Show that the current through a resistor is proportional to the voltage across it, V = IR.',
    theory: '<p>For a fixed resistance the V–I graph is a straight line through the origin, and its slope is R. Change VAR 1 in steps, record the multimeter and A1 readings, and plot V against I.</p>',
    settings: { var1: 5 }, window: DC, controls: ['var1'], plot: ['dmm', 'a1'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b10', 'b16', 1000)],
    wires: [...RAILS_TOP, w('tp10', 'a10'), w('a16', 'a1in'), w('a1out', 'tn22'), w('dmmV', 'd10'), w('dmmC', 'd16')],
    schematic: [two('V', 3, 12, 3, 4, { value: 5, label: 'VAR 1' }), W(3, 4, 8, 4), two('R', 8, 4, 14, 4, { value: 1000 }), two('AM', 14, 4, 18, 4, { label: 'A1' }), W(18, 4, 18, 12), W(18, 12, 3, 12), one('GND', 3, 12), W(8, 4, 8, 1), W(14, 4, 14, 1), two('VM', 14, 1, 8, 1, { label: 'DMM' })],
    expect: 'At 5 V the meter reads 5 V and A1 reads 5 mA. Doubling VAR 1 doubles the current.',
  },
  {
    id: 'series-parallel', group: 'DC circuits', title: 'Series and parallel resistors',
    aim: 'Verify R = R1 + R2 in series and 1/R = 1/R2 + 1/R3 in parallel.',
    theory: '<p>R2 = 2.2 kΩ and R3 = 3.3 kΩ in parallel give 1.32 kΩ. In series with R1 = 1 kΩ the total is 2.32 kΩ, so 10 V drives 4.31 mA. The voltage across the parallel pair is 4.31 mA × 1.32 kΩ = 5.69 V.</p>',
    settings: { var1: 10 }, window: DC, controls: ['var1'], plot: ['var1', 'a1'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b10', 'b15', 1000), R('a15', 'a22', 2200), R('c15', 'c22', 3300)],
    wires: [...RAILS_TOP, w('tp10', 'a10'), w('d22', 'a1in'), w('a1out', 'tn28'), w('dmmV', 'e15'), w('dmmC', 'e22')],
    schematic: [two('V', 3, 12, 3, 3, { value: 10, label: 'VAR 1' }), W(3, 3, 6, 3), two('R', 6, 3, 11, 3, { value: 1000 }), W(11, 3, 13, 3), W(13, 3, 13, 5), W(13, 3, 17, 3), W(17, 3, 17, 5), two('R', 13, 5, 13, 9, { value: 2200 }), two('R', 17, 5, 17, 9, { value: 3300 }), W(13, 9, 17, 9), W(15, 9, 15, 10), two('AM', 15, 10, 15, 12, { label: 'A1' }), W(15, 12, 3, 12), one('GND', 3, 12)],
    expect: 'A1 reads about 4.31 mA and the multimeter about 5.69 V.',
  },
  {
    id: 'divider', group: 'DC circuits', title: 'Voltage divider',
    aim: 'Measure Vout = Vin · R2 / (R1 + R2).',
    theory: '<p>The same current flows through both resistors, so the voltage splits in proportion to resistance. With 10 V, 1 kΩ and 2 kΩ, Vout = 6.67 V.</p>',
    settings: { var1: 10 }, window: DC, controls: ['var1'], record: ['var1', 'dmm'],
    parts: [R('b10', 'b16', 1000), R('c16', 'c22', 2000)],
    wires: [...RAILS_TOP, w('tp10', 'a10'), w('a22', 'tn23'), w('dmmV', 'd16'), w('dmmC', 'd22')],
    schematic: preset('divider'),
    expect: 'The multimeter reads 6.67 V.',
  },
  {
    id: 'kvl-kcl', group: 'DC circuits', title: 'KVL and KCL',
    aim: 'Check that currents into a node sum to zero and voltages round a loop sum to zero.',
    theory: '<p>Three branches meet at node M: R1 from VAR 1 (12 V), R2 to ground, and R3 to VAR 2 (5 V). A1 measures the current arriving through R1, A2 the current leaving towards VAR 2. KCL says I(R2) = A1 − A2.</p>',
    settings: { var1: 12, var2: 5 }, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'dmm', 'a1', 'a2'],
    parts: [R('b8', 'b13', 1000), R('c18', 'tn19', 2200), R('b23', 'b30', 470)],
    wires: [...RAILS_TOP, w('var2', 'bp2'), w('g2', 'bn3'), w('tp8', 'a8'), w('a13', 'a1in'), w('a1out', 'a18'), w('b18', 'a2in'), w('a2out', 'a23'), w('c30', 'bp31'), w('dmmV', 'd18'), w('dmmC', 'tn21')],
    schematic: preset('kvl'),
    expect: 'A1 ≈ 5.68 mA, A2 ≈ 2.81 mA, and the multimeter (across R2) ≈ 6.32 V, so R2 carries 2.87 mA = 5.68 − 2.81.',
  },
  {
    id: 'superposition', group: 'Network theorems', title: 'Superposition theorem',
    aim: 'Show that the current in R2 with both sources equals the sum of the currents with each source acting alone.',
    theory: '<p>Measure A1 with both sources. Then set VAR 2 to 0 V (an ideal source at 0 V is a short circuit) and measure again; then restore VAR 2, set VAR 1 to 0 V and measure. The two partial currents add up to the first reading.</p><p>Expected: 2.87 mA with both, 1.52 mA with VAR 1 only, 1.35 mA with VAR 2 only.</p>',
    settings: { var1: 12, var2: 5 }, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'a1'],
    parts: [R('b8', 'b14', 1000), R('a14', 'a22', 470), R('c14', 'c19', 2200)],
    wires: [...RAILS_TOP, w('var2', 'bp2'), w('g2', 'bn3'), w('tp8', 'a8'), w('c22', 'bp23'), w('a19', 'a1in'), w('a1out', 'tn26'), w('dmmV', 'd14'), w('dmmC', 'd19')],
    schematic: [two('V', 3, 13, 3, 3, { value: 12, label: 'VAR 1' }), W(3, 3, 5, 3), two('R', 5, 3, 10, 3, { value: 1000 }), W(10, 3, 12, 3), two('R', 12, 3, 17, 3, { value: 470 }), W(17, 3, 19, 3), two('V', 19, 13, 19, 3, { value: 5, label: 'VAR 2' }), two('R', 10, 3, 10, 9, { value: 2200 }), two('AM', 10, 9, 10, 13, { label: 'A1' }), W(3, 13, 10, 13), W(10, 13, 19, 13), one('GND', 3, 13)],
    expect: 'A1 reads 2.87 mA with both sources on.',
  },
  {
    id: 'thevenin', group: 'Network theorems', title: "Thevenin's theorem",
    aim: 'Replace a network by a single source Vth in series with Rth and show the load current is unchanged.',
    theory: '<p>Seen from the load, R1 = R2 = 1 kΩ and R3 = 470 Ω with 10 V reduce to Vth = 10 × 1k / 2k = 5 V and Rth = (1k ∥ 1k) + 470 = 970 Ω.</p><p>The top half of the board is the original network with a 1 kΩ load (A1). The bottom half is the Thevenin equivalent: VAR 2 set to Vth and the potentiometer set to Rth, driving an identical load (A2). Both ammeters read the same current, 5 / (970 + 1000) = 2.54 mA.</p>',
    settings: { var1: 10, var2: 5, pot: { r: 10000, pos: 0.903 } }, window: DC, controls: ['var1', 'var2', 'pot'], record: ['var1', 'var2', 'pot', 'a1', 'a2'],
    parts: [R('b8', 'b14', 1000), R('c14', 'tn15', 1000), R('d14', 'd20', 470), R('b20', 'b26', 1000), R('h14', 'h20', 1000)],
    wires: [...RAILS_TOP, w('var2', 'bp2'), w('g2', 'bn3'), w('tp8', 'a8'), w('a26', 'a1in'), w('a1out', 'tn28'), w('bp8', 'j8'), w('i8', 'pot1'), w('potw', 'i14'), w('g20', 'a2in'), w('a2out', 'bn22'), w('dmmV', 'c20'), w('dmmC', 'c26')],
    schematic: [two('V', 2, 10, 2, 2, { value: 10, label: 'VAR 1' }), W(2, 2, 4, 2), two('R', 4, 2, 9, 2, { value: 1000 }), two('R', 9, 2, 9, 10, { value: 1000 }), two('R', 9, 2, 14, 2, { value: 470 }), two('R', 14, 2, 14, 7, { value: 1000, label: 'RL' }), two('AM', 14, 7, 14, 10, { label: 'A1' }), W(2, 10, 9, 10), W(9, 10, 14, 10), one('GND', 2, 10),
      two('V', 20, 10, 20, 2, { value: 5, label: 'Vth' }), W(20, 2, 22, 2), two('R', 22, 2, 27, 2, { value: 970, label: 'Rth' }), two('R', 27, 2, 27, 7, { value: 1000, label: 'RL' }), two('AM', 27, 7, 27, 10, { label: 'A2' }), W(20, 10, 27, 10), one('GND', 20, 10)],
    expect: 'A1 and A2 both read about 2.54 mA.',
  },
  {
    id: 'norton', group: 'Network theorems', title: "Norton's theorem",
    aim: 'Replace the same network by a current source IN in parallel with RN and show the load current is unchanged.',
    theory: '<p>IN is the short-circuit current at the load terminals: IN = Vth / Rth = 5 V / 970 Ω = 5.15 mA, and RN = Rth = 970 Ω.</p><p>The bottom half uses the constant-current source set to IN, with the potentiometer set to RN in parallel, feeding a 1 kΩ load through A2. The load current is IN × RN / (RN + RL) = 2.54 mA, the same as A1 in the original network.</p>',
    settings: { var1: 10, cc: 0.005155, pot: { r: 10000, pos: 0.903 } }, window: DC, controls: ['var1', 'cc', 'pot'], record: ['cc', 'pot', 'a1', 'a2'],
    parts: [R('b8', 'b14', 1000), R('c14', 'tn15', 1000), R('d14', 'd20', 470), R('b20', 'b26', 1000), R('h10', 'h16', 1000)],
    wires: [...RAILS_TOP, w('g2', 'bn3'), w('tp8', 'a8'), w('a26', 'a1in'), w('a1out', 'tn28'), w('ccp', 'j10'), w('ccn', 'bn13'), w('i10', 'pot1'), w('potw', 'bn14'), w('g16', 'a2in'), w('a2out', 'bn19')],
    schematic: [two('V', 2, 10, 2, 2, { value: 10, label: 'VAR 1' }), W(2, 2, 4, 2), two('R', 4, 2, 9, 2, { value: 1000 }), two('R', 9, 2, 9, 10, { value: 1000 }), two('R', 9, 2, 14, 2, { value: 470 }), two('R', 14, 2, 14, 7, { value: 1000, label: 'RL' }), two('AM', 14, 7, 14, 10, { label: 'A1' }), W(2, 10, 9, 10), W(9, 10, 14, 10), one('GND', 2, 10),
      two('I', 20, 10, 20, 2, { value: 0.005155, label: 'IN' }), W(20, 2, 24, 2), two('R', 24, 2, 24, 10, { value: 970, label: 'RN' }), W(24, 2, 28, 2), two('R', 28, 2, 28, 7, { value: 1000, label: 'RL' }), two('AM', 28, 7, 28, 10, { label: 'A2' }), W(20, 10, 24, 10), W(24, 10, 28, 10), one('GND', 20, 10)],
    expect: 'A1 and A2 both read about 2.54 mA.',
  },
  {
    id: 'max-power', group: 'Network theorems', title: 'Maximum power transfer',
    aim: 'Find the load resistance that takes the most power from a source with 1 kΩ internal resistance.',
    theory: '<p>The potentiometer is the load. P = V × I peaks when RL = Rs = 1 kΩ, where the load gets 25 mW from 10 V. Turn the pot, record the multimeter and A1, and plot P against RL.</p>',
    settings: { var1: 10, pot: { r: 10000, pos: 0.9 } }, window: DC, controls: ['var1', 'pot'], plot: ['pot', 'power'], record: ['pot', 'dmm', 'a1', 'power'],
    parts: [R('b8', 'b14', 1000)],
    wires: [...RAILS_TOP, w('tp8', 'a8'), w('a14', 'a1in'), w('a1out', 'pot1'), w('potw', 'tn20'), w('dmmV', 'c14'), w('dmmC', 'tn22')],
    schematic: [two('V', 3, 12, 3, 4, { value: 10, label: 'VAR 1' }), W(3, 4, 5, 4), two('R', 5, 4, 10, 4, { value: 1000, label: 'Rs' }), two('AM', 10, 4, 14, 4, { label: 'A1' }), two('R', 14, 4, 14, 12, { value: 1000, label: 'RL (pot)' }), W(14, 12, 3, 12), one('GND', 3, 12)],
    expect: 'With the pot at 1 kΩ the multimeter reads 5 V and A1 5 mA, so P = 25 mW, the maximum.',
  },
  // ------------------------------------------------------------ RC, RL, RLC
  {
    id: 'rc-charge', group: 'RC and RLC', title: 'RC charging and discharging',
    aim: 'Observe the exponential charge and discharge of a capacitor and measure the time constant τ = RC.',
    theory: '<p>With 10 kΩ and 10 µF, τ = 0.1 s. Close S1 and CH1 (the capacitor) rises to 63 % of 5 V after one τ. Open S1 and close S2 to discharge it through the second 10 kΩ.</p>',
    settings: { var1: 5, s1: false, s2: false }, check: { s1: true }, window: 0.8, controls: ['var1', 's1', 's2'], scope: true,
    parts: [R('b12', 'b18', 10000), CE('c18', 'tn19', 10e-6), R('d18', 'd24', 10000)],
    wires: [...RAILS_TOP, w('tp8', 's1a'), w('s1b', 'a12'), w('a24', 's2a'), w('s2b', 'tn25'), w('ch1', 'e18'), w('ch2', 'c12')],
    schematic: preset('rc-charge'),
    expect: 'CH1 reaches about 3.2 V one time constant (0.1 s) after S1 closes.',
  },
  {
    id: 'rc-lowpass', group: 'RC and RLC', title: 'RC low-pass filter',
    aim: 'Measure the attenuation and phase shift of a first-order low-pass filter.',
    theory: '<p>fc = 1 / (2πRC) = 1 / (2π × 1 kΩ × 150 nF) ≈ 1.06 kHz. At fc the output (CH2) is 0.707 of the input (CH1) and lags by 45°. Sweep the generator from 100 Hz to 10 kHz and record the output amplitude.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 5, offset: 0 } }, window: 0.004, controls: ['fg'], scope: true,
    parts: [R('b8', 'b14', 1000), C('c14', 'tn15', 150e-9)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd14')],
    schematic: preset('rc-lowpass'),
    expect: 'At 1 kHz CH2 peaks at about 3.6 V against 5 V on CH1.',
  },
  {
    id: 'rc-highpass', group: 'RC and RLC', title: 'RC high-pass filter',
    aim: 'Measure the response of a first-order high-pass filter.',
    theory: '<p>Swap R and C and the filter passes high frequencies instead. The cut-off is the same 1.06 kHz; below it the output falls by 20 dB per decade and leads the input.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 5, offset: 0 } }, window: 0.004, controls: ['fg'], scope: true,
    parts: [C('b8', 'b14', 150e-9), R('c14', 'tn15', 1000)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd14')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 5, freq: 1000, offset: 0, wave: 'sine', label: 'FG' }), W(4, 4, 8, 4), two('C', 8, 4, 14, 4, { value: 150e-9 }), two('R', 14, 4, 14, 14, { value: 1000 }), W(14, 14, 4, 14), one('GND', 4, 14)],
    expect: 'At 1 kHz CH2 is about 0.7 of CH1 and leads it.',
  },
  {
    id: 'rc-pulse', group: 'RC and RLC', title: 'RC circuit with a pulse input',
    aim: 'Read the capacitor voltage at set times after each edge of a pulse and compare it with the charging and discharging equations.',
    theory: '<p>With R = 1 kΩ and C = 1 µF, τ = RC = 1 ms. After a rising edge the capacitor follows v = 5(1 − e<sup>−t/τ</sup>), after a falling edge v = 5e<sup>−t/τ</sup>. The pulse stays at each level for 5 ms = 5τ, so the capacitor gets within 1 % of the final value.</p><p>Raise the frequency and there is no time to finish: CH2 turns into a small triangle around the average, 2.5 V. Set the generator to sine and the output settles to a sine of amplitude Vm / √(1 + (ωRC)²) that lags by tan<sup>−1</sup>(ωRC).</p>',
    settings: { fg: { wave: 'square', freq: 100, amp: 2.5, offset: 2.5 } }, window: 0.02, controls: ['fg'], scope: true,
    parts: [R('b8', 'b14', 1000), C('c14', 'tn15', 1e-6)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd14')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 5, freq: 100, wave: 'square', label: 'FG' }), W(4, 4, 8, 4), two('R', 8, 4, 14, 4, { value: 1000 }), two('C', 14, 4, 14, 14, { value: 1e-6 }), W(14, 14, 4, 14), one('GND', 4, 14)],
    expect: 'After a rising edge CH2 is at 3.17 V at 1 ms, 4.33 V at 2 ms and 4.75 V at 3 ms. After a falling edge it is at 1.83 V at 1 ms.',
  },
  {
    id: 'band-pass', group: 'RC and RLC', title: 'RC band-pass filter',
    aim: 'Join a high-pass and a low-pass stage and find the lower cut-off, upper cut-off, centre frequency and bandwidth.',
    theory: '<p>The first stage (1 µF, 1 kΩ) blocks low frequencies: fL = 1 / (2πR1C1) = 159 Hz. The second (10 kΩ, 1 nF) blocks high ones: fH = 1 / (2πR2C2) = 15.9 kHz. The centre is f0 = √(fL · fH) = 1.59 kHz and the bandwidth fH − fL = 15.8 kHz.</p><p>R2 is ten times R1, so the second stage hardly loads the first. The cut-offs are where the output falls to 70.7 % of its largest value. To see the whole curve, unlock the board and open Analyse, then Bode plot.</p>',
    settings: { fg: { wave: 'sine', freq: 1590, amp: 5, offset: 0 } }, window: 0.0025, controls: ['fg'], scope: true,
    parts: [C('b8', 'b14', 1e-6), R('c14', 'tn15', 1000), R('d14', 'd20', 10000), C('c20', 'tn21', 1e-9)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'e20')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 5, freq: 1590, wave: 'sine', label: 'FG' }), W(4, 4, 7, 4), two('C', 7, 4, 12, 4, { value: 1e-6, label: 'C1' }), two('R', 12, 4, 12, 14, { value: 1000, label: 'R1' }), two('R', 12, 4, 19, 4, { value: 10000, label: 'R2' }), two('C', 19, 4, 19, 14, { value: 1e-9, label: 'C2' }), W(4, 14, 12, 14), W(12, 14, 19, 14), one('GND', 4, 14)],
    expect: 'At 1.59 kHz CH2 is 4.95 V, almost the full input. It falls to 70.7 % (3.5 V) near 157 Hz and near 16.1 kHz.',
  },
  {
    id: 'band-stop', group: 'RC and RLC', title: 'LC band-stop filter',
    aim: 'Remove a narrow band of frequencies with a series LC branch and measure its two cut-offs.',
    theory: '<p>At f0 = 1 / (2π√LC) = 1.59 kHz the inductor and capacitor cancel, so the branch is a short circuit and nothing reaches the output. Far below and far above f0 the branch is almost open and the output equals the input.</p><p>The bandwidth is R / (2πL) = 1.59 kHz. The cut-offs are fL = 984 Hz and fH = 2.58 kHz, and fL · fH = f0².</p>',
    settings: { fg: { wave: 'sine', freq: 984, amp: 5, offset: 0 } }, window: 0.004, controls: ['fg'], scope: true,
    parts: [R('b8', 'b14', 1000), L('c14', 'c20', 100e-3), C('b20', 'tn21', 100e-9)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd14')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 5, freq: 984, wave: 'sine', label: 'FG' }), W(4, 4, 8, 4), two('R', 8, 4, 14, 4, { value: 1000 }), two('L', 14, 4, 14, 9, { value: 100e-3 }), two('C', 14, 9, 14, 14, { value: 100e-9 }), W(14, 14, 4, 14), one('GND', 4, 14)],
    expect: 'At 984 Hz CH2 is 3.53 V, 70.7 % of the input. At 1.59 kHz it is almost zero, and at 2.58 kHz it is back at 3.53 V.',
  },
  {
    id: 'rlc', group: 'RC and RLC', title: 'Series RLC response',
    aim: 'Observe under-damped ringing in a series RLC circuit and relate it to f0 and damping.',
    theory: '<p>f0 = 1 / (2π√LC) ≈ 1.6 kHz with 10 mH and 1 µF. With only 22 Ω the circuit is under-damped, so the capacitor voltage (CH2) rings after each edge of the square wave. Critical damping needs R = 2√(L/C) = 200 Ω.</p>',
    settings: { fg: { wave: 'square', freq: 100, amp: 2, offset: 2 } }, window: 0.01, controls: ['fg'], scope: true,
    parts: [R('b8', 'b12', 22), L('c12', 'c18', 10e-3), C('d18', 'tn19', 1e-6)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'e18')],
    schematic: preset('rlc'),
    expect: 'CH2 overshoots to nearly 8 V and rings at about 1.6 kHz.',
  },
  // ------------------------------------------------------------ diodes
  {
    id: 'diode-vi', group: 'Diodes', title: 'Diode forward characteristic',
    aim: 'Plot the forward V–I curve of a silicon diode and find its cut-in voltage.',
    theory: '<p>Below about 0.5 V almost no current flows. Above it the current rises steeply while the diode voltage barely moves past 0.7 V. Step VAR 1 from 0 to 5 V, record the multimeter (Vd) and A1 (I), and plot.</p>',
    settings: { var1: 3 }, window: DC, controls: ['var1'], plot: ['dmm', 'a1'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b8', 'b13', 220), D('b18', 'tn19')],
    wires: [...RAILS_TOP, w('tp8', 'a8'), w('a13', 'a1in'), w('a1out', 'a18'), w('dmmV', 'c18'), w('dmmC', 'tn21')],
    schematic: [two('V', 3, 12, 3, 4, { value: 3, label: 'VAR 1' }), W(3, 4, 5, 4), two('R', 5, 4, 10, 4, { value: 220 }), two('AM', 10, 4, 14, 4, { label: 'A1' }), two('D', 14, 4, 14, 12), W(14, 12, 3, 12), one('GND', 3, 12)],
    expect: 'At 3 V the diode drops about 0.69 V and about 10.5 mA flows.',
  },
  {
    id: 'zener-vi', group: 'Diodes', title: 'Zener breakdown characteristic',
    aim: 'Plot the reverse V–I curve of a 5.1 V Zener diode and find its breakdown voltage and dynamic resistance.',
    theory: '<p>The Zener is connected backwards, cathode to the positive side. Below breakdown almost no current flows. Near 5.1 V the current rises steeply while the voltage hardly changes; that is the region a regulator uses.</p><p>Step VAR 1 from 0 to 15 V, record the multimeter (Vz) and A1 (Iz), and plot. The dynamic resistance is the change in Vz divided by the change in Iz on the steep part. Turn the diode around and it behaves like an ordinary silicon diode, about 0.7 V.</p>',
    settings: { var1: 10 }, window: DC, controls: ['var1'], plot: ['dmm', 'a1'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b8', 'b13', 470), Z('tn19', 'b18', 5.1)],
    wires: [...RAILS_TOP, w('tp8', 'a8'), w('a13', 'a1in'), w('a1out', 'a18'), w('dmmV', 'c18'), w('dmmC', 'tn21')],
    schematic: [two('V', 3, 12, 3, 4, { value: 10, label: 'VAR 1' }), W(3, 4, 5, 4), two('R', 5, 4, 10, 4, { value: 470 }), two('AM', 10, 4, 14, 4, { label: 'A1' }), two('Z', 14, 12, 14, 4, { vz: 5.1 }), W(14, 12, 3, 12), one('GND', 3, 12)],
    expect: 'At VAR 1 = 10 V the multimeter reads 5.10 V and A1 10.4 mA; at 15 V, 5.14 V and 21 mA. The dynamic resistance is about 3.6 Ω.',
  },
  {
    id: 'half-wave', group: 'Diodes', title: 'Half-wave rectifier with filter',
    aim: 'Rectify a sine wave and see how a reservoir capacitor smooths the output.',
    theory: '<p>The diode conducts only on positive half-cycles. Close S1 to add 100 µF across the 1 kΩ load; the output (CH2) becomes DC with a ripple of roughly I / (fC).</p>',
    settings: { fg: { wave: 'sine', freq: 50, amp: 12, offset: 0 }, s1: false }, check: { s1: true }, window: 0.06, controls: ['fg', 's1'], scope: true,
    parts: [D('b8', 'b13'), R('c13', 'tn14', 1000), CE('b19', 'tn20', 100e-6)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('d13', 's1a'), w('s1b', 'a19'), w('ch1', 'e8'), w('ch2', 'e13')],
    schematic: preset('half-wave'),
    expect: 'Without the capacitor CH2 shows half sine pulses peaking near 11.3 V.',
  },
  {
    id: 'centre-tap', group: 'Diodes', title: 'Centre-tap full-wave rectifier',
    aim: 'Use both half-cycles with two diodes and a centre-tapped transformer, with and without a filter capacitor.',
    theory: '<p>The centre tap is ground, so the two ends of the winding are always opposite. When T1 is positive D1 conducts, when T2 is positive D2 does, and both send current the same way through the load. Only one diode is in the path, so the peak is 9√2 − 0.7 = 12 V, and the average without a capacitor is about 2Vp / π.</p><p>The ripple frequency is 100 Hz, twice the mains. Close S1 to add 100 µF: the ripple becomes about I / (2fC). Each diode must stand twice the peak in reverse.</p>',
    settings: { s1: false }, check: { s1: true }, window: 0.06, controls: ['s1'], scope: true, record: ['dmm'],
    parts: [XFMR('e', 4, 9), D('c12', 'c20'), D('d16', 'd20'), R('b24', 'tn25', 1000), CE('b30', 'tn31', 100e-6)],
    wires: [w('g3', 'tn3'), w('a4', 'tn5'), w('a3', 'a12'), w('a5', 'a16'), w('e20', 'e24'), w('a24', 's1a'), w('s1b', 'a30'), w('ch1', 'b12'), w('ch2', 'd24'), w('dmmV', 'c24'), w('dmmC', 'tn22')],
    schematic: [...XF(0, 2, 9), W(5, 6, 7, 6), one('GND', 7, 6), W(5, 2, 8, 2), two('D', 8, 2, 12, 2, { label: 'D1' }), W(5, 10, 8, 10), two('D', 8, 10, 12, 10, { label: 'D2' }), W(12, 10, 14, 10), W(14, 10, 14, 2), W(12, 2, 14, 2), W(14, 2, 18, 2), two('R', 18, 2, 18, 12, { value: 1000 }), W(18, 2, 22, 2), two('SW', 22, 2, 22, 6, { label: 'S1' }), two('C', 22, 6, 22, 12, { value: 100e-6 }), W(22, 12, 18, 12), one('GND', 18, 12)],
    expect: 'With S1 open CH2 is a row of half sines, 12 V peak, and the multimeter reads 7.4 V. With S1 closed CH2 ripples between 11 V and 12 V and the multimeter reads 11.5 V.',
  },
  {
    id: 'bridge', group: 'Diodes', title: 'Full-wave bridge rectifier',
    aim: 'Rectify both half-cycles with four diodes and measure the DC output with and without a filter capacitor.',
    theory: '<p>T1 to T2 is 12 V rms, so Vm = 17 V. In each half-cycle two diodes conduct and the output peak is Vm − 2 × 0.7 V. Without a capacitor the average is about 2(Vm − 1.4) / π. An ideal bridge has a ripple factor of 0.48 and an efficiency of 81 %. Each diode stands only Vm in reverse, half of what the centre-tap circuit asks.</p><p>Close S1 to add 100 µF. The output stays near the peak and the ripple is about I / (2fC). The winding has no ground of its own. If you ground T2 as well, one diode is shorted, so put CH2 on the load only and read the input with the AC voltmeter.</p>',
    settings: { s1: false, acv: 15 }, check: { s1: true }, window: 0.06, controls: ['s1'], scope: true, record: ['acv', 'dmm'],
    parts: [XFMR('e', 4, 6), D('c12', 'c20'), D('d16', 'd20'), D('tn13', 'b12'), D('tn17', 'b16'), R('b24', 'tn25', 1000), CE('b30', 'tn31', 100e-6)],
    wires: [w('g3', 'tn3'), w('a3', 'a12'), w('a5', 'a16'), w('e20', 'e24'), w('a24', 's1a'), w('s1b', 'a30'), w('ch2', 'd24'), w('dmmV', 'c24'), w('dmmC', 'tn22'), w('acvA', 'b3'), w('acvB', 'b5')],
    schematic: [...XF(0, 2, 6, 5), W(5, 2, 13, 2), W(5, 12, 13, 12), two('D', 13, 2, 17, 7), two('D', 13, 12, 17, 7), two('D', 9, 7, 13, 2), two('D', 9, 7, 13, 12), W(17, 7, 21, 7), two('R', 21, 7, 21, 16, { value: 1000 }), W(21, 7, 25, 7), two('SW', 25, 7, 25, 11, { label: 'S1' }), two('C', 25, 11, 25, 16, { value: 100e-6 }), W(25, 16, 21, 16), W(21, 16, 9, 16), W(9, 16, 9, 7), one('GND', 9, 16)],
    expect: 'The AC voltmeter reads 12 V. With S1 open CH2 peaks at 15.5 V and the multimeter reads 9.5 V. With S1 closed the ripple is 1.2 V and the multimeter reads 14.8 V.',
  },
  {
    id: 'clipper', group: 'Diodes', title: 'Diode clipper',
    aim: 'Clip the positive half of a waveform at the diode forward voltage.',
    theory: '<p>While the input is below about 0.6 V the diode is off and the output follows the input. Above that it conducts and holds the output near 0.7 V; the resistor drops the rest.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 5, offset: 0 } }, window: 0.004, controls: ['fg'], scope: true,
    parts: [R('b8', 'b14', 1000), D('c14', 'tn15')],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd14')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 5, freq: 1000, offset: 0, wave: 'sine', label: 'FG' }), W(4, 4, 8, 4), two('R', 8, 4, 14, 4, { value: 1000 }), two('D', 14, 4, 14, 14), W(14, 14, 4, 14), one('GND', 4, 14)],
    expect: 'CH2 follows the negative half but flattens at about +0.65 V.',
  },
  {
    id: 'clipper-series', group: 'Diodes', title: 'Series clipper with bias',
    aim: 'Cut off everything below a chosen level with a diode and a battery in series with the signal.',
    theory: '<p>The diode conducts only when the input is above the battery and its own drop, 3 V + 0.7 V. Then the output is vin − 3.7 V; the rest of the time no current flows and the load holds the output at 0 V.</p><p>The other series clippers use the same three parts. Turn the battery around and it helps the diode: the output is vin + 2.3 V. Turn the diode around and the positive half is removed instead. Take the battery out and the level is the diode drop alone.</p>',
    settings: { fg: { wave: 'sine', freq: 50, amp: 10, offset: 0 } }, window: 0.06, controls: ['fg'], scope: true,
    parts: [BAT('b8', 'b14', 3), D('c14', 'c20'), R('b20', 'tn21', 1000)],
    wires: [w('g3', 'tn3'), w('fg', 'a8'), w('ch1', 'd8'), w('ch2', 'd20')],
    schematic: [two('AC', 4, 14, 4, 4, { amp: 10, freq: 50, wave: 'sine', label: 'FG' }), W(4, 4, 7, 4), two('V', 11, 4, 7, 4, { value: 3 }), two('D', 11, 4, 16, 4), two('R', 16, 4, 16, 14, { value: 1000 }), W(16, 14, 4, 14), one('GND', 4, 14)],
    expect: 'CH2 shows only the tops of the wave, up to 6.3 V. While the input is below about 3.7 V it stays at 0 V.',
  },
  {
    id: 'clipper-bias', group: 'Diodes', title: 'Parallel clipper with two bias levels',
    aim: 'Limit a waveform to different positive and negative levels, one side at a time and then both.',
    theory: '<p>D1 conducts when the output goes above VAR 1 + 0.7 V and holds it there. D2 conducts when the output goes below −(6 + 0.7) V, because the battery holds its anode at −6 V. In both cases the 1 kΩ resistor drops the rest.</p><p>Close S1 only for a positive clipper, S2 only for a negative one, both for a dual clipper. Turn VAR 1 down to 0 V and the positive level is the diode drop alone. A real bench supply cannot take current in, so put a 470 Ω resistor across VAR 1 in the lab.</p>',
    settings: { var1: 4, fg: { wave: 'sine', freq: 50, amp: 10, offset: 0 }, s1: true, s2: true }, window: 0.06, controls: ['var1', 'fg', 's1', 's2'], scope: true,
    parts: [R('b8', 'b14', 1000), D('b20', 'b26'), D('b38', 'b32'), BAT('tn40', 'a38', 6)],
    wires: [...RAILS_TOP, w('fg', 'a8'), w('c14', 's1a'), w('s1b', 'a20'), w('a26', 'tp27'), w('d14', 's2a'), w('s2b', 'a32'), w('ch1', 'd8'), w('ch2', 'e14')],
    schematic: [two('AC', 2, 14, 2, 4, { amp: 10, freq: 50, wave: 'sine', label: 'FG' }), W(2, 4, 5, 4), two('R', 5, 4, 10, 4, { value: 1000 }), W(10, 4, 14, 4), two('SW', 14, 4, 14, 7, { label: 'S1' }), two('D', 14, 7, 14, 10, { label: 'D1' }), two('V', 14, 14, 14, 10, { value: 4, label: 'VAR 1' }), W(14, 4, 21, 4), two('SW', 21, 4, 21, 7, { label: 'S2' }), two('D', 21, 10, 21, 7, { label: 'D2' }), two('V', 21, 10, 21, 14, { value: 6 }), W(21, 14, 14, 14), W(14, 14, 2, 14), one('GND', 2, 14)],
    expect: 'With both switches closed CH2 is cut at +4.7 V and −6.6 V. With only S1 closed the negative half is untouched.',
  },
  {
    id: 'clamper', group: 'Diodes', title: 'Positive and negative clamper',
    aim: 'Move a whole waveform up or down without changing its shape, and set the level with a bias voltage.',
    theory: '<p>With S1 closed the diode charges the capacitor on the first negative half-cycle. After that the capacitor acts as a small battery in series with the signal, so the whole wave sits above VAR 1 − 0.7 V. The peak-to-peak value stays the same.</p><p>S2 has the diode the other way round: the wave hangs below VAR 1 + 0.7 V. RC = 0.1 s is a hundred periods, so the capacitor hardly discharges between peaks. Use one switch at a time; with both closed the output is only held near VAR 1. Raise VAR 1 from 0 V to add bias.</p>',
    settings: { var1: 0, fg: { wave: 'sine', freq: 1000, amp: 5, offset: 0 }, s1: true, s2: false }, check: { s2: true }, window: 0.004, controls: ['var1', 'fg', 's1', 's2'], scope: true,
    parts: [C('b8', 'b14', 1e-6), R('c14', 'tn15', 100000), D('b26', 'b20'), D('b32', 'b38')],
    wires: [...RAILS_TOP, w('fg', 'a8'), w('d14', 's1a'), w('s1b', 'a20'), w('a26', 'tp27'), w('e14', 's2a'), w('s2b', 'a32'), w('a38', 'tp39'), w('ch1', 'd8'), w('ch2', 'a14')],
    schematic: [two('AC', 2, 14, 2, 4, { amp: 5, freq: 1000, wave: 'sine', label: 'FG' }), W(2, 4, 5, 4), two('C', 5, 4, 10, 4, { value: 1e-6 }), two('R', 10, 4, 10, 14, { value: 100000 }), W(10, 4, 16, 4), two('SW', 16, 4, 16, 7, { label: 'S1' }), two('D', 16, 10, 16, 7), W(16, 4, 22, 4), two('SW', 22, 4, 22, 7, { label: 'S2' }), two('D', 22, 7, 22, 10), W(16, 10, 19, 10), W(19, 10, 22, 10), two('V', 19, 14, 19, 10, { value: 0, label: 'VAR 1' }), W(19, 14, 10, 14), W(10, 14, 2, 14), one('GND', 2, 14)],
    expect: 'With S1 closed CH2 runs from −0.6 V to +9.4 V; with S2 instead, from −9.4 V to +0.6 V. With S1 and VAR 1 = 3 V it runs from 2.4 V to 12.4 V.',
  },
  {
    id: 'zener', group: 'Diodes', title: 'Zener voltage regulator',
    aim: 'Hold a load voltage steady with a Zener diode while the supply changes.',
    theory: '<p>The 5.1 V Zener sits reverse-biased across the load. Vary VAR 1 from 7 V to 15 V: the multimeter barely moves while the 220 Ω resistor drops the difference. Rs = (Vin − Vz) / (Iz + IL).</p>',
    settings: { var1: 12 }, window: DC, controls: ['var1'], plot: ['var1', 'dmm'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b8', 'b14', 220), Z('tn15', 'c14', 5.1), R('d14', 'd20', 1000)],
    wires: [...RAILS_TOP, w('tp8', 'a8'), w('a20', 'a1in'), w('a1out', 'tn22'), w('dmmV', 'e14'), w('dmmC', 'tn23')],
    schematic: preset('zener'),
    expect: 'The multimeter stays near 5.1 V and A1 near 5.1 mA for any VAR 1 above about 7 V.',
  },
  {
    id: 'led', group: 'Diodes', title: 'LED with a series resistor',
    aim: 'Limit LED current with a resistor and measure the forward voltage.',
    theory: '<p>R = (Vs − Vf) / I. With 5 V, a red LED (Vf ≈ 1.8 V) and 330 Ω you get about 10 mA. Remove the resistor in your head: the LED would draw far more and burn out.</p>',
    settings: { var1: 5, s1: true }, window: DC, controls: ['var1', 's1'], plot: ['dmm', 'a1'], record: ['var1', 'dmm', 'a1'],
    parts: [R('b12', 'b17', 330), LED('b22', 'tn23', 'red')],
    wires: [...RAILS_TOP, w('tp8', 's1a'), w('s1b', 'a12'), w('a17', 'a1in'), w('a1out', 'a22'), w('dmmV', 'c22'), w('dmmC', 'tn25')],
    schematic: preset('led'),
    expect: 'A1 reads about 9.7 mA and the multimeter about 1.8 V.',
  },
  // ------------------------------------------------------------ transistors
  {
    id: 'bjt-switch', group: 'Transistors', title: 'BJT as a switch',
    aim: 'Use a small base current to switch a larger collector current through an LED.',
    theory: '<p>With S1 closed, about 0.8 mA flows into the base through 10 kΩ. That saturates the BC547, so VCE drops to about 0.1 V and the LED lights. Open S1: no base current, no collector current.</p>',
    settings: { var1: 9, s1: true }, window: DC, controls: ['var1', 's1'], record: ['var1', 'dmm'],
    parts: [R('tp14', 'a14', 470), LED('b14', 'b20', 'green'), NPN('d', 21), R('a21', 'a27', 10000)],
    wires: [...RAILS_TOP, w('a22', 'tn23'), w('b27', 's1b'), w('s1a', 'tp29'), w('dmmV', 'c20'), w('dmmC', 'c22')],
    schematic: preset('bjt-switch'),
    expect: 'The multimeter (VCE) reads about 0.1 V with S1 closed and the full supply with S1 open.',
  },
  {
    id: 'bjt-ce', group: 'Transistors', title: 'BJT characteristics: common emitter',
    aim: 'Measure the input curve (IB against VBE) and the output curves (IC against VCE) of a BC547, then find β.',
    theory: '<p><b>Input curve:</b> hold VAR 2 (VCE) at 5 V, step VAR 1 from 0 to 15 V and plot A1 (IB) against the multimeter (VBE). It looks like a diode curve.</p><p><b>Output curves:</b> set VAR 1 for a base current, then step VAR 2 from 0 to 10 V and plot A2 (IC) against VAR 2. Below about 0.2 V the transistor is saturated; above it IC is nearly flat and equal to βIB. Repeat with other base currents to get the family. The small slope is the Early effect: the output resistance is ΔVCE / ΔIC.</p><p>For the whole family at once, unlock the board and open Analyse, then Curve tracer.</p>',
    settings: { var1: 5.7, var2: 5 }, window: DC, controls: ['var1', 'var2'], plot: ['var2', 'a2'], record: ['var1', 'var2', 'dmm', 'a1', 'a2'],
    parts: [NPN('c', 31), R('b20', 'b26', 100000)],
    wires: [...RAILS_TOP, w('tp20', 'a20'), w('a26', 'a1in'), w('a1out', 'a31'), w('a32', 'tn33'), w('var2', 'a2in'), w('a2out', 'a30'), w('dmmV', 'e31'), w('dmmC', 'tn35')],
    schematic: [two('V', 2, 15, 2, 8, { value: 5.7, label: 'VAR 1' }), W(2, 8, 4, 8), two('R', 4, 8, 8, 8, { value: 100000 }), two('AM', 8, 8, 12, 8, { label: 'A1' }), two('VM', 12, 15, 12, 8, { label: 'DMM' }), W(12, 8, 15, 8), one('NPN', 15, 8), W(17, 10, 17, 15), W(17, 6, 17, 3), two('AM', 22, 3, 17, 3, { label: 'A2' }), W(22, 3, 24, 3), two('V', 24, 15, 24, 3, { value: 5, label: 'VAR 2' }), W(2, 15, 12, 15), W(12, 15, 17, 15), W(17, 15, 24, 15), one('GND', 2, 15)],
    expect: 'A1 reads 0.050 mA, A2 7.5 mA and the multimeter 0.69 V, so β = 150. With VAR 2 at 10 V, A2 is 8.0 mA.',
  },
  {
    id: 'bjt-cb', group: 'Transistors', title: 'BJT characteristics: common base',
    aim: 'Measure the input curve (IE against VBE) and the output curves (IC against VCB) with the base grounded, then find α.',
    theory: '<p>The current source pulls IE out of the emitter. <b>Input curve:</b> hold VAR 2 (VCB) at 5 V, step the source from 0 to 10 mA and plot A1 (IE) against the multimeter (VBE).</p><p><b>Output curves:</b> hold IE and step VAR 2 from 0 to 10 V. The lines are almost perfectly flat, so the output resistance is very high, and IC already has its full value at VCB = 0. α = IC / IE is just under 1, and β = α / (1 − α).</p>',
    settings: { cc: 0.005, var2: 5 }, window: DC, controls: ['cc', 'var2'], plot: ['var2', 'a2'], record: ['cc', 'var2', 'dmm', 'a1', 'a2'],
    parts: [NPN('c', 31)],
    wires: [w('g1', 'tn3'), w('a31', 'tn31'), w('a32', 'a1in'), w('a1out', 'ccn'), w('ccp', 'tn34'), w('var2', 'a2in'), w('a2out', 'a30'), w('dmmV', 'e31'), w('dmmC', 'e32')],
    schematic: [W(5, 8, 9, 8), W(9, 8, 13, 8), one('NPN', 13, 8), W(5, 8, 5, 18), two('VM', 9, 11, 9, 8, { label: 'DMM' }), W(9, 11, 15, 11), W(15, 10, 15, 11), two('AM', 15, 11, 15, 14, { label: 'A1' }), two('I', 15, 14, 15, 18, { value: 0.005 }), W(15, 6, 15, 3), two('AM', 20, 3, 15, 3, { label: 'A2' }), W(20, 3, 22, 3), two('V', 22, 18, 22, 3, { value: 5, label: 'VAR 2' }), W(5, 18, 15, 18), W(15, 18, 22, 18), one('GND', 5, 18)],
    expect: 'A1 reads 5.00 mA, A2 4.97 mA and the multimeter 0.68 V, so α = 0.994. From VCB = 0 to 10 V, A2 changes by less than 0.01 mA.',
  },
  {
    id: 'bjt-cc', group: 'Transistors', title: 'BJT characteristics: common collector',
    aim: 'Measure the input curve (IB against VCB) and the output curves (IE against VCE) with the output taken from the emitter.',
    theory: '<p><b>Output curves:</b> set VAR 1 for a base current, step VAR 2 (VCE) from 0 to 10 V and plot A2 (IE) against VAR 2. They look like the common-emitter curves because IE = IC + IB. The current gain is γ = IE / IB = β + 1, the largest of the three connections.</p><p><b>Input curve:</b> hold VAR 2 and step VAR 1. The multimeter reads VCB = VCE − VBE, so with VCE fixed it falls slightly as IB rises.</p>',
    settings: { var1: 5.7, var2: 5 }, window: DC, controls: ['var1', 'var2'], plot: ['var2', 'a2'], record: ['var1', 'var2', 'dmm', 'a1', 'a2'],
    parts: [NPN('c', 31), R('b20', 'b26', 100000)],
    wires: [...RAILS_TOP, w('tp20', 'a20'), w('a26', 'a1in'), w('a1out', 'a31'), w('var2', 'a30'), w('a32', 'a2in'), w('a2out', 'tn34'), w('dmmV', 'e30'), w('dmmC', 'e31')],
    schematic: [two('V', 2, 16, 2, 8, { value: 5.7, label: 'VAR 1' }), W(2, 8, 4, 8), two('R', 4, 8, 8, 8, { value: 100000 }), two('AM', 8, 8, 12, 8, { label: 'A1' }), two('VM', 12, 8, 12, 3, { label: 'DMM' }), W(12, 3, 17, 3), W(12, 8, 15, 8), one('NPN', 15, 8), W(17, 6, 17, 3), W(17, 3, 23, 3), two('V', 23, 16, 23, 3, { value: 5, label: 'VAR 2' }), two('AM', 17, 10, 17, 16, { label: 'A2' }), W(2, 16, 17, 16), W(17, 16, 23, 16), one('GND', 2, 16)],
    expect: 'A1 reads 0.050 mA, A2 7.58 mA and the multimeter 4.31 V, so γ = 151.',
  },
  {
    id: 'ce-amp', group: 'Transistors', title: 'Common-emitter amplifier',
    aim: 'Bias a BJT with a voltage divider and measure its small-signal voltage gain.',
    theory: '<p>R1 and R2 set the base near 2.1 V, so about 1.4 mA flows in the emitter. The bypass capacitor shorts RE for the signal, giving a gain of roughly −(RC ∥ RL) / re with re = 25 mV / IE. The output (CH2) is an inverted, much larger copy of the 10 mV input (CH1).</p>',
    settings: { var1: 12, fg: { wave: 'sine', freq: 1000, amp: 0.01, offset: 0 } }, window: 0.003, controls: ['var1', 'fg'], scope: true,
    parts: [NPN('c', 31), R('tp31', 'a31', 47000), R('b31', 'tn34', 10000), R('tp28', 'a30', 4700), R('a32', 'tn35', 1000), CE('b32', 'tn37', 100e-6), CE('d31', 'd24', 10e-6), CE('d30', 'd40', 10e-6), R('a40', 'tn41', 10000)],
    wires: [...RAILS_TOP, w('fg', 'a24'), w('ch1', 'e24'), w('ch2', 'e40')],
    schematic: preset('ce-amp'),
    expect: 'CH2 swings about ±1.5 V, inverted, for a ±10 mV input.',
  },
  {
    id: 'ce-design', group: 'Transistors', title: 'Common-emitter amplifier design',
    aim: 'Check a voltage-divider design for a 12 V supply and a 10 kΩ load: the operating point, the gain and the effect of the bypass capacitor.',
    theory: '<p>RC = RL / 10 = 1 kΩ, so the load hardly matters. Half the supply across RC gives IC = 6 mA. RE = 560 Ω sets VE near 3.3 V, and the divider 13 kΩ and 6.8 kΩ holds the base about 0.6 V above that. The multimeter reads the collector voltage VC.</p><p>With S1 open the gain is about −(RC ∥ RL) / RE = −1.6 and depends only on resistors. Close S1 to bypass RE: the gain becomes −(RC ∥ RL) / re, with re = 25 mV / IE, more than a hundred times larger. The coupling and bypass capacitors set the lower cut-off: 44 Hz with S1 open, 580 Hz with S1 closed. The transistor sets the upper one, above 10 MHz here. To see the curve, unlock the board and open Analyse, then Bode plot.</p>',
    settings: { var1: 12, fg: { wave: 'sine', freq: 2000, amp: 0.005, offset: 0 }, s1: false }, check: { s1: true }, window: 0.0015, controls: ['var1', 'fg', 's1'], scope: true, record: ['var1', 'dmm'],
    parts: [NPN('c', 31), R('tp31', 'a31', 13000), R('b31', 'tn34', 6800), R('tp28', 'a30', 1000), R('a32', 'tn35', 560), C('d31', 'd24', 1e-6), C('d30', 'd40', 820e-9), R('a40', 'tn41', 10000), CE('b46', 'tn47', 100e-6)],
    wires: [...RAILS_TOP, w('fg', 'a24'), w('e32', 's1a'), w('s1b', 'a46'), w('ch1', 'e24'), w('ch2', 'e40'), w('dmmV', 'e30'), w('dmmC', 'tn38')],
    schematic: [two('AC', 2, 20, 2, 11, { amp: 0.005, freq: 2000, wave: 'sine', label: 'FG' }), W(2, 11, 4, 11), two('C', 4, 11, 8, 11, { value: 1e-6 }), W(8, 0, 12, 0), W(12, 0, 24, 0), two('R', 8, 0, 8, 9, { value: 13000 }), W(8, 9, 8, 11), two('R', 8, 11, 8, 20, { value: 6800 }), W(8, 11, 10, 11), one('NPN', 10, 11), two('R', 12, 0, 12, 7, { value: 1000 }), W(12, 7, 12, 9), two('R', 12, 13, 12, 20, { value: 560 }), W(12, 13, 16, 13), two('SW', 16, 13, 16, 16, { label: 'S1' }), two('C', 16, 16, 16, 20, { value: 100e-6 }), two('C', 12, 7, 20, 7, { value: 820e-9 }), two('R', 20, 7, 20, 20, { value: 10000 }), two('V', 24, 20, 24, 0, { value: 12, label: 'VAR 1' }), W(2, 20, 8, 20), W(8, 20, 12, 20), W(12, 20, 16, 20), W(16, 20, 20, 20), W(20, 20, 24, 20), one('GND', 2, 20)],
    expect: 'The multimeter reads 6.2 V, so IC = 5.8 mA. A ±5 mV input gives ±8 mV on CH2 with S1 open and about ±0.9 V with S1 closed, both inverted.',
  },
  {
    id: 'tuned-amp', group: 'Transistors', title: 'Tuned amplifier (LC collector load)',
    aim: 'Replace the collector resistor by a parallel L-C-R circuit and show that the amplifier picks out one frequency.',
    theory: '<p>A parallel LC circuit has its highest impedance at f0 = 1 / (2π√LC) = 50.3 kHz, so that is where the gain −gmZ is largest. Away from f0 either the inductor or the capacitor shorts the collector to the supply and the gain falls.</p><p>The resistor and the transistor’s own output resistance set how sharp the peak is: Q = R / (2πf0L), and the bandwidth is f0 / Q. Move the generator a few kHz either way and watch CH2 shrink, or unlock the board and open Analyse, then Bode plot. A larger R gives more gain and a narrower band.</p>',
    settings: { var1: 12, fg: { wave: 'sine', freq: 50330, amp: 0.005, offset: 0 } }, window: 1e-4, controls: ['var1', 'fg'], scope: true,
    parts: [NPN('c', 31), R('tp31', 'a31', 47000), R('b31', 'tn34', 10000), R('a32', 'tn35', 1000), CE('b32', 'tn37', 10e-6), L('tp14', 'a14', 1e-3), C('tp17', 'a17', 10e-9), R('tp20', 'a20', 4700), C('d31', 'd24', 100e-9), C('d30', 'd40', 10e-9), R('a40', 'tn41', 100000)],
    wires: [...RAILS_TOP, w('b14', 'b17'), w('c17', 'c20'), w('e20', 'e30'), w('fg', 'a24'), w('ch1', 'e24'), w('ch2', 'e40')],
    schematic: [two('AC', 2, 19, 2, 11, { amp: 0.005, freq: 50330, wave: 'sine', label: 'FG' }), W(2, 11, 4, 11), two('C', 4, 11, 8, 11, { value: 100e-9 }), W(8, 0, 12, 0), W(12, 0, 16, 0), W(16, 0, 20, 0), W(20, 0, 29, 0), two('R', 8, 0, 8, 9, { value: 47000 }), W(8, 9, 8, 11), two('R', 8, 11, 8, 19, { value: 10000 }), W(8, 11, 10, 11), one('NPN', 10, 11), two('L', 12, 0, 12, 7, { value: 1e-3 }), two('C', 16, 0, 16, 7, { value: 10e-9 }), two('R', 20, 0, 20, 7, { value: 4700 }), W(12, 7, 16, 7), W(16, 7, 20, 7), W(12, 7, 12, 9), two('R', 12, 13, 12, 19, { value: 1000 }), W(12, 13, 16, 13), two('C', 16, 13, 16, 19, { value: 10e-6 }), two('C', 20, 7, 25, 7, { value: 10e-9 }), two('R', 25, 7, 25, 19, { value: 100000 }), two('V', 29, 19, 29, 0, { value: 12, label: 'VAR 1' }), W(2, 19, 8, 19), W(8, 19, 12, 19), W(12, 19, 16, 19), W(16, 19, 25, 19), W(25, 19, 29, 19), one('GND', 2, 19)],
    expect: 'At 50.3 kHz CH2 swings ±1.1 V, a gain of 220. At 48.4 kHz and 52.3 kHz it is down to 70.7 %, so the bandwidth is 3.8 kHz.',
  },
  // ------------------------------------------------------------ op-amps
  {
    id: 'oa-inverting', group: 'Op-amps', title: 'Inverting amplifier',
    aim: 'Build an inverting amplifier with a µA741 and verify gain = −Rf / Rin.',
    theory: '<p>Negative feedback holds IN− at virtual ground, so the input current Vin / Rin all flows through Rf. With 10 kΩ and 1 kΩ the gain is −10: a 0.5 V input gives a 5 V output, inverted. The 741 needs ±12 V on pins 7 and 4.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 0.5, offset: 0 } }, window: 0.003, controls: ['fg'], scope: true,
    parts: [OA(30), R('h24', 'h31', 1000), R('i31', 'i38', 10000), R('h38', 'bn40', 10000)],
    wires: [...OPAMP_PWR, w('fg', 'j24'), w('b32', 'g38'), w('g32', 'bn34'), w('ch1', 'g24'), w('ch2', 'j38')],
    schematic: preset('inverting'),
    expect: 'CH2 is a 5 V peak sine, upside-down relative to CH1.',
  },
  {
    id: 'oa-noninverting', group: 'Op-amps', title: 'Non-inverting amplifier',
    aim: 'Verify gain = 1 + Rf / Rg for a non-inverting amplifier.',
    theory: '<p>The input goes straight to IN+, and the divider Rf–Rg feeds part of the output back to IN−. Gain = 1 + 10k / 2.2k ≈ 5.5, with the output in phase with the input.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 1, offset: 0 } }, window: 0.003, controls: ['fg'], scope: true,
    parts: [OA(30), R('h31', 'bn31', 2200), R('i31', 'i38', 10000), R('h38', 'bn40', 10000)],
    wires: [...OPAMP_PWR, w('fg', 'j32'), w('b32', 'g38'), w('ch1', 'i32'), w('ch2', 'j38')],
    schematic: preset('noninverting'),
    expect: 'CH2 peaks at about 5.5 V, in phase with CH1.',
  },
  {
    id: 'oa-follower', group: 'Op-amps', title: 'Voltage follower',
    aim: 'Show that a unity-gain buffer copies its input while drawing almost no current.',
    theory: '<p>The output is tied straight to IN−, so Vout = Vin. Its use is impedance: the input draws next to nothing, while the output can drive a load.</p>',
    settings: { fg: { wave: 'sine', freq: 1000, amp: 2, offset: 0 } }, window: 0.003, controls: ['fg'], scope: true,
    parts: [OA(30), R('c32', 'tn34', 10000)],
    wires: [...OPAMP_PWR, w('fg', 'j32'), w('b32', 'g31'), w('ch1', 'i32'), w('ch2', 'd32')],
    schematic: [two('AC', 4, 14, 4, 9, { amp: 2, freq: 1000, offset: 0, wave: 'sine', label: 'FG' }), W(4, 9, 14, 9), one('OA', 14, 8, { vsat: 10.5 }), W(14, 7, 14, 4), W(14, 4, 20, 4), W(20, 4, 20, 8), W(18, 8, 20, 8), W(20, 8, 24, 8), two('R', 24, 8, 24, 14, { value: 10000 }), W(4, 14, 24, 14), one('GND', 4, 14)],
    expect: 'CH1 and CH2 overlap exactly.',
  },
  {
    id: 'oa-summing', group: 'Op-amps', title: 'Summing amplifier',
    aim: 'Add a DC voltage and a sine wave with an inverting summer.',
    theory: '<p>Each input sends its own current into the virtual-ground node, and Rf turns the total back into a voltage: Vout = −Rf (V1 / R1 + V2 / R2). With all resistors 10 kΩ, Vout = −(VAR 1 + FG) = −(2 V + 1 V sin ωt), so CH2 swings between −1 V and −3 V.</p>',
    settings: { var1: 2, fg: { wave: 'sine', freq: 1000, amp: 1, offset: 0 } }, window: 0.003, controls: ['var1', 'fg'], scope: true,
    parts: [OA(30), R('h24', 'h31', 10000), R('g27', 'g31', 10000), R('i31', 'i38', 10000)],
    wires: [...OPAMP_PWR, w('fg', 'j24'), w('var1', 'j27'), w('b32', 'g38'), w('g32', 'bn34'), w('ch1', 'g24'), w('ch2', 'j38')],
    schematic: [two('AC', 2, 14, 2, 7, { amp: 1, freq: 1000, offset: 0, wave: 'sine', label: 'FG' }), W(2, 7, 6, 7), two('R', 6, 7, 14, 7, { value: 10000 }), two('V', 4, 14, 4, 10, { value: 2, label: 'VAR 1' }), W(4, 10, 8, 10), two('R', 8, 10, 12, 10, { value: 10000 }), W(12, 10, 12, 7), one('OA', 14, 8, { vsat: 10.5 }), W(14, 7, 14, 4), two('R', 14, 4, 20, 4, { value: 10000 }), W(20, 4, 20, 8), W(18, 8, 20, 8), W(14, 9, 14, 14), W(2, 14, 20, 14), one('GND', 2, 14)],
    expect: 'CH2 is a sine between about −1 V and −3 V.',
  },
  {
    id: 'oa-comparator', group: 'Op-amps', title: 'Comparator',
    aim: 'Turn a sine wave into a square wave by comparing it with a reference.',
    theory: '<p>With no feedback the 741 swings to a rail whenever its inputs differ. IN+ gets the sine and IN− gets VAR 1 as the reference, so the output is +10.5 V while the sine is above the reference and −10.5 V below it. Raise VAR 1 and the high part of the square wave gets shorter.</p>',
    settings: { var1: 2.5, fg: { wave: 'sine', freq: 1000, amp: 5, offset: 0 } }, window: 0.003, controls: ['var1', 'fg'], scope: true,
    parts: [OA(30), R('d32', 'tn34', 10000)],
    wires: [...OPAMP_PWR, w('fg', 'j32'), w('var1', 'j31'), w('ch1', 'i32'), w('ch2', 'c32')],
    schematic: preset('comparator'),
    expect: 'CH2 is a square wave between about +10.5 V and −10.5 V, high for less than half of each cycle.',
  },
  {
    id: 'oa-integrator', group: 'Op-amps', title: 'Integrator',
    aim: 'Integrate a square wave into a triangle wave.',
    theory: '<p>The capacitor in the feedback path makes Vout = −(1 / RC) ∫ Vin dt. A ±1 V square wave at 1 kHz with RC = 1 ms gives a triangle of about 0.5 V peak-to-peak. The 1 MΩ resistor across C stops the output drifting into a rail.</p>',
    settings: { fg: { wave: 'square', freq: 1000, amp: 1, offset: 0 } }, window: 0.004, controls: ['fg'], scope: true,
    parts: [OA(30), R('h24', 'h31', 10000), C('i31', 'i38', 100e-9), R('j31', 'j38', 1e6)],
    wires: [...OPAMP_PWR, w('fg', 'j24'), w('b32', 'g38'), w('g32', 'bn34'), w('ch1', 'g24'), w('ch2', 'h38')],
    schematic: preset('integrator'),
    expect: 'CH2 is a triangle wave about 0.5 V peak-to-peak.',
  },
  // ------------------------------------------------------------ measurements
  {
    id: 'wheatstone', group: 'Measurements', title: 'Wheatstone bridge',
    aim: 'Find an unknown resistance by balancing a Wheatstone bridge.',
    theory: '<p>The bridge is balanced when no voltage appears between its two middle points, which happens when R1 / Rx = R2 / Rv. Here R1 = R2 = 1 kΩ, so at balance the potentiometer Rv equals the unknown Rx.</p><p>Turn the potentiometer until the multimeter (acting as the null detector) reads 0 V, then read Rx straight off the pot. The unknown here is 1.5 kΩ.</p>',
    settings: { var1: 10, pot: { r: 10000, pos: 0.5 } }, window: DC, controls: ['var1', 'pot'], plot: ['pot', 'dmm'], record: ['pot', 'dmm'],
    parts: [R('b8', 'b14', 1000), R('c8', 'c20', 1000), R('d14', 'tn15', 1500)],
    wires: [...RAILS_TOP, w('tp8', 'a8'), w('d20', 'pot1'), w('potw', 'tn22'), w('dmmV', 'e14'), w('dmmC', 'e20')],
    schematic: [two('V', 2, 12, 2, 2, { value: 10, label: 'VAR 1' }), W(2, 2, 8, 2), two('R', 8, 2, 8, 7, { value: 1000, label: 'R1' }), two('R', 8, 7, 8, 12, { value: 1500, label: 'Rx' }), W(8, 2, 16, 2), two('R', 16, 2, 16, 7, { value: 1000, label: 'R2' }), two('R', 16, 7, 16, 12, { value: 1500, label: 'Rv (pot)' }), W(8, 12, 16, 12), W(2, 12, 8, 12), one('GND', 2, 12), two('VM', 16, 7, 8, 7, { label: 'DMM' })],
    expect: 'At first the meter reads about −2.3 V. It reaches 0 V when the pot (1–W) is set to 1.5 kΩ.',
  },
  // ------------------------------------------------------------ practical circuits
  {
    id: 'ne555-astable', group: 'Practical circuits', title: '555 timer LED blinker',
    aim: 'Build an astable 555 oscillator and measure its frequency and duty cycle.',
    theory: '<p>The capacitor charges through R1 + R2 and discharges through R2 alone, swinging between 1/3 and 2/3 of the supply. f = 1.44 / ((R1 + 2R2) C) and the duty cycle is (R1 + R2) / (R1 + 2R2).</p><p>With R1 = 1 kΩ, R2 = 10 kΩ and C = 10 µF: f ≈ 6.9 Hz, duty ≈ 52 %. CH1 shows the output, CH2 the capacitor voltage.</p>',
    settings: { var1: 9 }, window: 1, controls: ['var1'], scope: true,
    parts: [{ type: 'NE555', col: 29 }, R('tp25', 'b26', 1000), R('d26', 'd38', 10000), CE('a38', 'tn39', 10e-6), C('a33', 'tn34', 10e-9), R('h32', 'h37', 470), LED('i37', 'bn38', 'red')],
    wires: [...RAILS_TOP, w('g2', 'bn3'), w('tp4', 'bp4'), w('a30', 'tp31'), w('j30', 'bn31'), w('j33', 'bp34'), w('a31', 'a26'), w('d32', 'g31'), w('c32', 'c38'), w('ch1', 'g32'), w('ch2', 'e38')],
    schematic: [two('V', 2, 14, 2, 1, { value: 9, label: 'VAR 1' }), W(2, 1, 20, 1), two('R', 8, 1, 8, 5, { value: 1000, label: 'R1' }), two('R', 8, 5, 8, 9, { value: 10000, label: 'R2' }), two('C', 8, 9, 8, 14, { value: 10e-6 }), W(8, 9, 12, 9), W(8, 5, 12, 5), W(2, 14, 20, 14), one('GND', 2, 14), two('R', 16, 7, 20, 7, { value: 470 }), two('LED', 20, 7, 20, 14)],
    expect: 'The LED blinks about 7 times a second. CH2 swings between 3 V and 6 V.',
  },
  {
    id: 'lm7805', group: 'Practical circuits', title: '7805 regulated 5 V supply',
    aim: 'Show that a 7805 holds its output at 5 V while the input changes.',
    theory: '<p>The 7805 needs its input at least about 2 V above its output (the dropout voltage). Vary VAR 1 from 5 V to 15 V and record the output: below about 7 V the output follows the input minus 2 V; above it the output stays at 5 V.</p>',
    settings: { var1: 12 }, window: DC, controls: ['var1'], plot: ['var1', 'dmm'], record: ['var1', 'dmm', 'a1'],
    parts: [{ type: 'LM7805', holes: ['c20', 'c21', 'c22'] }, R('b22', 'b28', 1000)],
    wires: [...RAILS_TOP, w('a20', 'tp19'), w('a21', 'tn22'), w('a28', 'a1in'), w('a1out', 'tn29'), w('dmmV', 'd22'), w('dmmC', 'tn25')],
    schematic: [two('V', 2, 10, 2, 3, { value: 12, label: 'VAR 1' }), W(2, 3, 7, 3), two('REG', 7, 3, 12, 3, { label: '7805' }), two('R', 14, 3, 14, 7, { value: 1000 }), W(12, 3, 14, 3), two('AM', 14, 7, 14, 10, { label: 'A1' }), W(2, 10, 14, 10), one('GND', 2, 10)],
    expect: 'The multimeter reads 5.00 V and A1 5 mA for any VAR 1 above about 7 V.',
  },
  {
    id: 'dc-adapter', group: 'Practical circuits', title: 'DC adapter with a 7805',
    aim: 'Build a complete 5 V supply from the mains transformer to the regulated output, and load it.',
    theory: '<p>Transformer, rectifier, filter, regulator. The centre-tap rectifier and 470 µF give about 12 V with a little 100 Hz ripple (CH1). The 7805 removes the ripple and holds 5 V (CH2) as long as its input never falls below about 7 V.</p><p>Close S1 to add a 120 Ω load. The ripple on CH1 grows, because the capacitor must supply more current between the peaks, but CH2 does not move. The regulator burns (Vin − 5) × I as heat. Without the 7805 the output would be CH1: higher than 5 V, with ripple, and changing with the load.</p>',
    settings: { s1: false }, check: { s1: true }, window: 0.06, controls: ['s1'], scope: true, record: ['dmm', 'a1'],
    parts: [XFMR('e', 4, 9), D('c12', 'c20'), D('d16', 'd20'), CE('b20', 'tn21', 470e-6), { type: 'LM7805', holes: ['e25', 'e26', 'e27'] }, C('b27', 'tn28', 100e-9), R('b33', 'b39', 470), R('b46', 'tn47', 120)],
    wires: [w('g3', 'tn3'), w('a4', 'tn5'), w('a3', 'a12'), w('a5', 'a16'), w('a20', 'a25'), w('a26', 'tn26'), w('a27', 'a33'), w('a39', 'a1in'), w('a1out', 'tn40'), w('c33', 's1a'), w('s1b', 'a46'), w('ch1', 'b25'), w('ch2', 'd33'), w('dmmV', 'e33'), w('dmmC', 'tn35')],
    schematic: [...XF(0, 2, 9), W(5, 6, 7, 6), one('GND', 7, 6), W(5, 2, 7, 2), two('D', 7, 2, 10, 2, { label: 'D1' }), W(5, 10, 7, 10), two('D', 7, 10, 10, 10, { label: 'D2' }), W(10, 10, 11, 10), W(11, 10, 11, 2), W(10, 2, 11, 2), W(11, 2, 13, 2), two('C', 13, 2, 13, 14, { value: 470e-6 }), W(13, 2, 15, 2), two('REG', 15, 2, 19, 2, { label: '7805' }), W(17, 2.6, 17, 14), W(19, 2, 20, 2), two('C', 20, 2, 20, 14, { value: 100e-9 }), W(20, 2, 24, 2), two('R', 24, 2, 24, 9, { value: 470 }), two('AM', 24, 9, 24, 14, { label: 'A1' }), W(24, 2, 28, 2), two('SW', 28, 2, 28, 6, { label: 'S1' }), two('R', 28, 6, 28, 14, { value: 120 }), W(13, 14, 17, 14), W(17, 14, 20, 14), W(20, 14, 24, 14), W(24, 14, 28, 14), one('GND', 13, 14)],
    expect: 'CH1 ripples between 11.5 V and 11.8 V while CH2 stays at 5.00 V. With S1 closed CH1 ripples between 10.7 V and 11.7 V and CH2 is still 5.00 V.',
  },
  {
    id: 'mosfet-switch', group: 'Practical circuits', title: 'MOSFET switch (IRF540)',
    aim: 'Switch a load with an N-channel MOSFET driven from a 5 V logic signal.',
    theory: '<p>A MOSFET is voltage-controlled: once the gate is a few volts above the source it conducts, and almost no gate current flows. S1 connects the gate to 5 V; the 10 kΩ pull-down turns it firmly off when S1 opens. With the LED lit, VDS (multimeter) is only a few millivolts.</p>',
    settings: { var1: 12, var2: 5, s1: true }, window: DC, controls: ['var1', 'var2', 's1'], record: ['var2', 'dmm'],
    parts: [{ type: 'IRF540', holes: ['c20', 'c21', 'c22'] }, R('tp16', 'a16', 1000), LED('b16', 'b21', 'green'), R('a20', 'tn19', 10000)],
    wires: [...RAILS_TOP, w('a22', 'tn23'), w('var2', 's1a'), w('s1b', 'b20'), w('dmmV', 'd21'), w('dmmC', 'd22')],
    schematic: [two('V', 2, 12, 2, 2, { value: 12, label: 'VAR 1' }), W(2, 2, 14, 2), two('R', 14, 2, 14, 5, { value: 1000 }), two('LED', 14, 5, 14, 8), W(14, 8, 14, 9), two('R', 10, 9, 10, 12, { value: 10000 }), two('SW', 6, 9, 10, 9), W(2, 12, 14, 12), W(14, 9, 14, 12), one('GND', 2, 12)],
    expect: 'With S1 closed the LED lights and VDS is close to 0 V. Open S1 and the LED goes out.',
  },
  {
    id: 'lm358-comparator', group: 'Practical circuits', title: 'Single-supply comparator (LM358)',
    aim: 'Turn on an LED when a voltage rises past a set threshold, using an LM358 on a single 5 V supply.',
    theory: '<p>The LM358 works from one supply and its output can swing down to 0 V, which suits battery and 5 V circuits. Two 10 kΩ resistors set a 2.5 V reference on IN−. The potentiometer feeds IN+: turn it past 2.5 V (the multimeter shows IN+) and the output jumps high, lighting the LED.</p>',
    settings: { var1: 5, pot: { r: 10000, pos: 0.7 } }, window: DC, controls: ['var1', 'pot'], plot: ['pot', 'dmm'], record: ['pot', 'dmm'],
    parts: [{ type: 'LM358', col: 29 }, R('tp26', 'a26', 10000), R('b26', 'tn27', 10000), R('h30', 'h25', 330), LED('i25', 'bn23', 'yellow')],
    wires: [...RAILS_TOP, w('g2', 'bn3'), w('a30', 'tp31'), w('j33', 'bn34'), w('pot1', 'tp37'), w('pot3', 'tn38'), w('potw', 'j32'), w('c26', 'i31'), w('dmmV', 'g32'), w('dmmC', 'tn29')],
    schematic: [two('V', 2, 12, 2, 2, { value: 5, label: 'VAR 1' }), W(2, 2, 18, 2), two('R', 6, 2, 6, 7, { value: 10000 }), two('R', 6, 7, 6, 12, { value: 10000 }), W(6, 7, 10, 7), one('OA', 10, 8, { vsat: 3.5 }), two('R', 10, 2, 10, 12, { value: 10000, label: 'pot' }), two('R', 14, 8, 18, 8, { value: 330 }), two('LED', 18, 8, 18, 12), W(2, 12, 18, 12), one('GND', 2, 12)],
    expect: 'With the pot at 3 kΩ (W–3 = 7 kΩ) IN+ is 3.5 V, so the LED is on. Below 2.5 V it goes off.',
  },
];

// ------------------------------------------------------------ gates from diodes and transistors, data converters
AEXPERIMENTS.push(
  {
    id: 'diode-or', group: 'Logic gates', title: 'Diode OR gate',
    aim: 'Build Y = A + B from two diodes and a resistor. A is VAR 1 and B is VAR 2: 0 V is 0 and 5 V is 1.',
    theory: '<p>A diode conducts when its input is HIGH and pulls the output up to 5 − 0.6 V. The other diode is then reverse-biased, so the two inputs never disturb each other. With both inputs at 0 V nothing conducts and the LED is off.</p><p>The HIGH level comes out one diode drop lower. After a few of these gates in a row it is no longer a clear 1, which is why real gates use transistors.</p>',
    settings: { var1: 5, var2: 0 }, check: AB, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'dmm'],
    parts: [D('b8', 'b14'), D('d10', 'd14'), R('a14', 'a20', 1000), LED('b20', 'tn21')],
    wires: [w('g1', 'tn3'), w('var1', 'a8'), w('var2', 'a10'), w('dmmV', 'e14'), w('dmmC', 'tn16')],
    schematic: [two('V', 2, 12, 2, 4, { value: 5, label: 'A' }), W(2, 4, 6, 4), two('D', 6, 4, 10, 4, { label: 'D1' }), two('V', 5, 12, 5, 7, { value: 5, label: 'B' }), W(5, 7, 6, 7), two('D', 6, 7, 10, 7, { label: 'D2' }), W(10, 7, 12, 7), W(12, 7, 12, 4), W(10, 4, 12, 4), two('R', 12, 4, 18, 4, { value: 1000 }), two('LED', 18, 4, 18, 12), W(12, 7, 13, 7), two('VM', 13, 7, 13, 12, { label: 'Y' }), W(2, 12, 5, 12), W(5, 12, 13, 12), W(13, 12, 18, 12), one('GND', 2, 12)],
    expect: 'Y is 0 V only for 0 + 0. Every other row gives about 4.4 V and lights the LED with 2.6 mA.',
  },
  {
    id: 'diode-and', group: 'Logic gates', title: 'Diode AND gate',
    aim: 'Build Y = A · B from two diodes and a pull-up resistor. A is VAR 1 and B is VAR 2: 0 V is 0 and 5 V is 1.',
    theory: '<p>The 4.7 kΩ resistor pulls the output up. An input at 0 V takes that current through its diode and holds the output at 0.6 V, too little to light the LED. Only when both inputs are HIGH are both diodes off and the LED lights.</p><p>The input at 0 V must be able to take 2.4 mA in. Many bench supplies cannot, so in the lab connect a LOW input to ground.</p>',
    settings: { var1: 5, var2: 5 }, check: AB, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'dmm'],
    parts: [R('tp14', 'a14', 4700), D('b14', 'b8'), D('d14', 'd10'), R('c14', 'c20', 1000), LED('b20', 'tn21')],
    wires: [w('p12', 'tp2'), w('g1', 'tn3'), w('var1', 'a8'), w('var2', 'a10'), w('dmmV', 'e14'), w('dmmC', 'tn16')],
    schematic: [two('V', 2, 14, 2, 6, { value: 5, label: 'A' }), W(2, 6, 6, 6), two('D', 10, 6, 6, 6, { label: 'D1' }), two('V', 5, 14, 5, 9, { value: 5, label: 'B' }), W(5, 9, 6, 9), two('D', 10, 9, 6, 9, { label: 'D2' }), W(10, 9, 12, 9), W(12, 9, 12, 6), W(10, 6, 12, 6), two('R', 12, 1, 12, 6, { value: 4700 }), W(12, 1, 22, 1), two('V', 22, 14, 22, 1, { value: 12, label: '+12 V' }), two('R', 12, 6, 18, 6, { value: 1000 }), two('LED', 18, 6, 18, 14), W(12, 9, 13, 9), two('VM', 13, 9, 13, 14, { label: 'Y' }), W(2, 14, 5, 14), W(5, 14, 13, 14), W(13, 14, 18, 14), W(18, 14, 22, 14), one('GND', 2, 14)],
    expect: 'Y is about 3.5 V and the LED is lit only for 1 · 1. Every other row gives about 0.6 V.',
  },
  {
    id: 'bjt-not', group: 'Logic gates', title: 'Transistor NOT gate',
    aim: 'Build an inverter from one BJT. The input A is VAR 2: 0 V is 0 and 5 V is 1. VAR 1 is the 5 V supply.',
    theory: '<p>With A = 0 the transistor is off. The collector is pulled up through 470 Ω and the LED lights. With A = 1 the base current saturates the transistor, the collector falls and there is too little voltage left for the LED.</p><p>To be sure of saturation, IB must be larger than IC / β. Here IC is about 8 mA, so 0.05 mA would do and the 8.2 kΩ resistor gives about eight times that. The 100 Ω in the emitter lifts the LOW level to nearly 1 V.</p>',
    settings: { var1: 5, var2: 0 }, check: [{ var1: 5, var2: 0 }, { var1: 5, var2: 5 }], window: DC, controls: ['var2'], record: ['var2', 'dmm'],
    parts: [NPN('d', 21), R('tp20', 'a20', 470), R('b15', 'b21', 8200), R('a22', 'tn23', 100), R('c20', 'c28', 560), LED('b28', 'tn29')],
    wires: [...RAILS_TOP, w('var2', 'a15'), w('dmmV', 'e20'), w('dmmC', 'tn16')],
    schematic: [two('V', 2, 16, 2, 8, { value: 5, label: 'A' }), W(2, 8, 4, 8), two('R', 4, 8, 9, 8, { value: 8200 }), one('NPN', 9, 8), two('R', 11, 1, 11, 5, { value: 470 }), W(11, 5, 11, 6), two('R', 11, 10, 11, 16, { value: 100 }), W(11, 5, 16, 5), two('R', 16, 5, 16, 10, { value: 560 }), two('LED', 16, 10, 16, 16), W(16, 5, 20, 5), two('VM', 20, 5, 20, 16, { label: 'Y' }), W(11, 1, 24, 1), two('V', 24, 16, 24, 1, { value: 5, label: 'VAR 1' }), W(2, 16, 11, 16), W(11, 16, 16, 16), W(16, 16, 20, 16), W(20, 16, 24, 16), one('GND', 2, 16)],
    expect: 'A = 0 gives about 3.5 V and the LED is lit. A = 1 gives about 1 V and it is off.',
  },
  {
    id: 'bjt-or', group: 'Logic gates', title: 'Transistor OR gate',
    aim: 'Build Y = A + B from two transistors in parallel. A is VAR 1 and B is VAR 2: 0 V is 0 and 5 V is 1.',
    theory: '<p>Both transistors share the supply and one emitter resistor. A HIGH input turns its transistor on and the emitter follows the base, about 0.7 V lower. If either one conducts, the output is HIGH.</p><p>The load current comes from the 12 V supply through the transistor, not from the input. That is the gain over the diode OR gate: the input gives only a few microamperes.</p>',
    settings: { var1: 5, var2: 0 }, check: AB, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'dmm'],
    parts: [NPN('d', 15), NPN('d', 27), R('b9', 'b15', 10000), R('b27', 'b33', 10000), R('a16', 'tn17', 4700), R('e28', 'e38', 1000), LED('b38', 'tn39')],
    wires: [w('p12', 'tp2'), w('g1', 'tn3'), w('tp14', 'a14'), w('tp26', 'a26'), w('var1', 'a9'), w('var2', 'a33'), w('c16', 'c28'), w('dmmV', 'b16'), w('dmmC', 'tn21')],
    schematic: [two('V', 1, 16, 1, 6, { value: 5, label: 'A' }), W(1, 6, 3, 6), two('R', 3, 6, 7, 6, { value: 10000 }), one('NPN', 7, 6), two('V', 11, 16, 11, 6, { value: 5, label: 'B' }), W(11, 6, 12, 6), two('R', 12, 6, 16, 6, { value: 10000 }), one('NPN', 16, 6), W(9, 4, 9, 1), W(18, 4, 18, 1), W(9, 1, 18, 1), W(18, 1, 32, 1), W(9, 8, 9, 10), W(9, 10, 18, 10), W(18, 8, 18, 10), two('R', 18, 10, 18, 16, { value: 4700 }), W(18, 10, 23, 10), two('VM', 23, 10, 23, 16, { label: 'Y' }), W(23, 10, 23, 7), two('R', 23, 7, 28, 7, { value: 1000 }), two('LED', 28, 7, 28, 16), two('V', 32, 16, 32, 1, { value: 12, label: '+12 V' }), W(1, 16, 11, 16), W(11, 16, 18, 16), W(18, 16, 23, 16), W(23, 16, 28, 16), W(28, 16, 32, 16), one('GND', 1, 16)],
    expect: 'Y is 0 V only for 0 + 0. Every other row gives about 4.1 V and lights the LED.',
  },
  {
    id: 'bjt-and', group: 'Logic gates', title: 'Transistor AND gate',
    aim: 'Build Y = A · B from two transistors in series. A is VAR 1 and B is VAR 2: 0 V is 0 and 5 V is 1.',
    theory: '<p>The current has to pass through both transistors, so both bases must be HIGH. Then the LED lights and the emitter resistor carries the output voltage. If either transistor is off, the path is broken.</p><p>With A = 0 and B = 1 the output is not exactly 0: the base current of the lower transistor still flows through the emitter resistor. It stays below 0.8 V, the highest voltage a TTL input accepts as LOW.</p>',
    settings: { var1: 5, var2: 5 }, check: AB, window: DC, controls: ['var1', 'var2'], record: ['var1', 'var2', 'dmm'],
    parts: [R('tp10', 'a10', 1000), LED('b10', 'b14'), NPN('d', 15), NPN('d', 21), R('c8', 'c15', 10000), R('b21', 'b28', 10000), R('a22', 'tn23', 1000)],
    wires: [w('p12', 'tp2'), w('g1', 'tn3'), w('var1', 'a8'), w('var2', 'a28'), w('a16', 'a20'), w('dmmV', 'c22'), w('dmmC', 'tn17')],
    schematic: [two('V', 2, 20, 2, 9, { value: 5, label: 'A' }), W(2, 9, 6, 9), two('R', 6, 9, 11, 9, { value: 10000 }), one('NPN', 11, 9), two('V', 5, 20, 5, 13, { value: 5, label: 'B' }), W(5, 13, 6, 13), two('R', 6, 13, 11, 13, { value: 10000 }), one('NPN', 11, 13), two('LED', 13, 3, 13, 7), two('R', 13, -1, 13, 3, { value: 1000 }), W(13, -1, 22, -1), two('V', 22, 20, 22, -1, { value: 12, label: '+12 V' }), two('R', 13, 15, 13, 20, { value: 1000 }), W(13, 15, 18, 15), two('VM', 18, 15, 18, 20, { label: 'Y' }), W(2, 20, 5, 20), W(5, 20, 13, 20), W(13, 20, 18, 20), W(18, 20, 22, 20), one('GND', 2, 20)],
    expect: 'Y is about 3.9 V and the LED is lit only for 1 · 1. The other rows give 0 V, or 0.4 V with A = 0 and B = 1.',
  },
  {
    id: 'dac-3bit', group: 'Data converters', title: '3-bit weighted-resistor DAC',
    aim: 'Turn a 3-bit number into a voltage with three resistors and an op-amp. A 74293 counter supplies the numbers 0 to 7.',
    theory: '<p>Each bit drives its own resistor into the virtual ground: 10 kΩ for the MSB, 20 kΩ for the middle bit and 40 kΩ for the LSB. Half the resistance gives twice the current, so the currents carry the weights 4, 2 and 1. Rf adds them: Vout = −VH · Rf · (Q2 / 10k + Q1 / 20k + Q0 / 40k).</p><p>The counter runs through all eight codes, so the scope shows the whole truth table as a staircase. With Rf = 10 kΩ the ideal step is VH / 4 = 1.1 V. A TTL LOW is 0.15 V and not 0, so the real step is a little smaller and the staircase does not start at exactly 0. The weak point of this circuit is the wide range of exact resistors it needs; an R-2R ladder needs only two values.</p>',
    settings: { var1: 5, fg: { wave: 'square', freq: 1000, amp: 2.5, offset: 2.5 } }, window: 0.016, controls: ['fg'], scope: true,
    parts: [OA(30), IC('74293', 7), R('g24', 'g31', 10000), R('h23', 'h31', 20000), R('j22', 'j31', 40000), R('i31', 'i38', 10000)],
    wires: [...OPAMP_PWR, w('var1', 'a7'), w('j13', 'bn13'), w('c8', 'c9'), w('a9', 'tn9'), w('fg', 'a11'), w('b12', 'b10'), w('h10', 'f24'), w('g11', 'f23'), w('c12', 'f22'), w('b32', 'g38'), w('g32', 'bn34'), w('ch1', 'c11'), w('ch2', 'j38')],
    schematic: [two('AC', 1, 15, 1, 8, { amp: 2.5, freq: 1000, wave: 'square', label: 'Clock' }), W(1, 8, 4, 8), two('BOX', 4, 3, 9, 13, { label: '74293' }), W(9, 5, 11, 5), two('R', 11, 5, 17, 5, { value: 10000, label: 'Q2' }), W(9, 8, 11, 8), two('R', 11, 8, 17, 8, { value: 20000, label: 'Q1' }), W(9, 11, 11, 11), two('R', 11, 11, 17, 11, { value: 40000, label: 'Q0' }), W(17, 5, 19, 5), W(17, 8, 19, 8), W(17, 11, 19, 11), W(19, 5, 19, 8), W(19, 8, 19, 11), W(19, 8, 21, 8), one('OA', 21, 9), W(21, 8, 21, 5), two('R', 21, 5, 27, 5, { value: 10000, label: 'Rf' }), W(27, 5, 27, 9), W(25, 9, 27, 9), W(27, 9, 29, 9), two('VM', 29, 9, 29, 15, { label: 'CH2' }), W(21, 10, 21, 15), W(1, 15, 21, 15), W(21, 15, 29, 15), one('GND', 1, 15)],
    expect: 'CH2 is a staircase going down from −0.26 V to −7.7 V in seven steps of about 1.06 V, then it starts again. CH1 is the clock: every falling edge moves CH2 one step.',
  },
  {
    id: 'flash-adc', group: 'Data converters', title: '3-bit flash ADC',
    aim: 'Turn a voltage into a 3-bit number with seven comparators and a priority encoder. Turn the potentiometer and read the three LEDs.',
    theory: '<p>Eight equal resistors divide the reference (VAR 2 = 4 V) into steps of 0.5 V. Every comparator compares the input with its own step, so all those below the input switch at the same moment. This is why a flash ADC is the fastest kind, and also why it is expensive: n bits need 2ⁿ − 1 comparators.</p><p>The comparator outputs go LOW when the input is above the step, because the 74148 has active-low inputs. It reports the highest one. Its outputs are active-low too, so each LED sits between +5 V and an output and lights for a 1. Red is the MSB, yellow the middle bit and green the LSB.</p>',
    settings: { var1: 5, var2: 4, pot: { r: 10000, pos: 0.54 } }, check: [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ pot: { r: 10000, pos: 0.05 + 0.1 * k } })), window: DC, controls: ['pot'], record: ['pot', 'dmm'],
    parts: [
      R('tn2', 'a2', 1000), R('b2', 'b5', 1000), R('c5', 'c8', 1000), R('b8', 'b11', 1000), R('c11', 'c14', 1000), R('b14', 'b17', 1000), R('c17', 'c20', 1000), R('b20', 'b22', 1000),
      LM358(23), LM358(29), LM358(35), LM358(41), IC('74148', 48),
      R('bp58', 'j58', 330), LED('i58', 'i53', 'red'), R('bp59', 'j59', 330), LED('h59', 'h54', 'yellow'), R('tp58', 'a58', 330), LED('c58', 'c55', 'green'),
    ],
    wires: [
      w('var1', 'tp3'), w('g1', 'tn4'), w('tp5', 'bp5'), w('g2', 'bn3'), w('var2', 'a22'),
      ...[23, 29, 35, 41].flatMap(c => [w('a' + c, 'tp' + c), w('j' + (c + 3), 'bn' + (c + 3))]),
      w('a48', 'tp47'), w('j55', 'bn55'), w('j52', 'bn52'), w('a54', 'tn55'),
      // the ladder steps to IN+ of the comparators
      w('d2', 'g25'), w('d5', 'd26'), w('d8', 'g31'), w('d11', 'd32'), w('d14', 'g37'), w('d17', 'd38'), w('d20', 'g43'),
      // the input to every IN−
      w('pot1', 'tp8'), w('pot3', 'tn9'), w('potw', 'h24'), w('g24', 'd25'), w('b25', 'g30'), w('h30', 'd31'), w('b31', 'g36'), w('h36', 'd37'), w('b37', 'g42'),
      // comparators to the encoder, lowest step first
      w('h23', 'b53'), w('b24', 'b52'), w('h29', 'b51'), w('b30', 'h48'), w('h35', 'h49'), w('b36', 'h50'), w('h41', 'h51'),
      // the spare half of the last LM358 is a follower at 0 V
      w('b42', 'b43'), w('a44', 'tn44'),
      w('dmmV', 'i24'), w('dmmC', 'tn21'),
    ],
    schematic: (() => {
      const e = [two('V', 0, 35, 0, 0, { value: 4, label: 'VAR 2' }), W(0, 0, 4, 0), two('AC', 7, 35, 7, 31, { label: 'Vin' }), W(7, 31, 7, 27), W(0, 35, 4, 35), W(4, 35, 7, 35), one('GND', 0, 35), two('BOX', 17, 1, 22, 29, { label: '74148' })];
      for (let k = 7; k >= 1; k--) {
        const y = 4 * (7 - k) + 4; // comparator k, the highest step on top
        e.push(two('R', 4, y - 4 + (k < 7 ? 1 : 0), 4, y + 1, { value: 1000 }), W(4, y + 1, 9, y + 1), one('OA', 9, y), W(9, y - 1, 7, y - 1), W(13, y, 17, y));
        if (k > 1) e.push(W(7, y - 1, 7, y + 3));
      }
      e.push(two('R', 4, 29, 4, 33, { value: 1000 }), W(4, 33, 4, 35));
      ['A2', 'A1', 'A0'].forEach((n, i) => e.push(W(22, 6 + 8 * i, 25, 6 + 8 * i), two('LED', 32, 6 + 8 * i, 25, 6 + 8 * i, { label: n }), two('R', 38, 6 + 8 * i, 32, 6 + 8 * i, { value: 330 })));
      e.push(W(38, 6, 38, 14), W(38, 14, 38, 22), two('V', 38, 35, 38, 22, { value: 5, label: 'VAR 1' }), W(7, 35, 38, 35));
      return e;
    })(),
    expect: 'Vin is about 2.7 V, so the LEDs show 101 = 5 (2.5 V to 3 V). The number goes up by one at 0.5, 1, 1.5, 2, 2.5, 3 and 3.5 V.',
  },
);

for (const e of AEXPERIMENTS) {
  const uses = (id) => e.wires.some(x => x.a === id || x.b === id);
  // clip the probe grounds to the nearest ground rail (bottom if it is grounded)
  const low = e.wires.some(x => /^g\d$/.test(x.a) && /^bn/.test(x.b));
  if (uses('ch1')) e.wires.push(w('ch1g', low ? 'bn8' : 'tn50'));
  if (uses('ch2')) e.wires.push(w('ch2g', low ? 'bn7' : 'tn51'));
}

export const AGROUPS = [...new Set(AEXPERIMENTS.map(e => e.group))];
