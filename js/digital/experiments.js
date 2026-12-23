// Lab experiments: reference wiring, expected behaviour and the theory blurb.
import { CHIPS } from './chips.js';
import { holeId, pinHole, railHasHole, COLS } from './model.js';

// ---------- a tiny builder so each experiment reads like a wiring list ----------
function builder() {
  const chips = [], wires = [], used = new Set();
  const take = (id) => { used.add(id); return id; };
  const rail = (row, near) => {
    for (let d = 0; d < COLS; d++) {
      for (const c of [near - d, near + d]) {
        if (c < 0 || c >= COLS || !railHasHole(c)) continue;
        const id = holeId(row, c);
        if (!used.has(id)) return take(id);
      }
    }
    throw new Error('rail full');
  };
  const api = {
    chips, wires,
    wire(a, b, note) { wires.push({ a, b, note }); },
    chip(type, col) {
      const c = { type, col };
      chips.push(c);
      const def = CHIPS[type];
      for (let p = 1; p <= def.pins; p++) used.add(pinHole(c, p));
      const h = {
        def, c,
        // a free hole in the same strip as the pin
        p(pin) {
          const hole = pinHole(c, pin);
          const col = +hole.slice(1) - 1;
          const rows = hole[0] === 'f' ? ['g', 'h', 'i', 'j'] : ['d', 'c', 'b', 'a'];
          for (const r of rows) { const id = holeId(r, col); if (!used.has(id)) return take(id); }
          throw new Error('strip full at pin ' + pin);
        },
        top(pin) { return pinHole(c, pin)[0] === 'e'; },
        col(pin) { return +pinHole(c, pin).slice(1) - 1; },
      };
      return h;
    },
    hi(near, top = true) { return rail(top ? 'tp' : 'bp', near); },
    lo(near, top = false) { return rail(top ? 'tn' : 'bn', near); },
    power(h) {
      const v = h.def.vcc, g = h.def.gnd;
      api.wire(h.p(v), h.top(v) ? api.hi(h.col(v), true) : api.hi(h.col(v), false), `${h.def.id} VCC`);
      api.wire(h.p(g), h.top(g) ? api.lo(h.col(g), true) : api.lo(h.col(g), false), `${h.def.id} GND`);
    },
    rails() {
      api.wire('vcc1', rail('tp', 1), 'supply');
      api.wire('gnd1', rail('bn', 1), 'supply');
      api.wire('vcc2', rail('bp', 2), 'supply');
      api.wire('gnd2', rail('tn', 2), 'supply');
    },
  };
  return api;
}

export { builder };
export const make = (fn) => { const b = builder(); b.rails(); fn(b); return { chips: b.chips, wires: b.wires }; };

const bits = (n, k) => Array.from({ length: k }, (_, i) => (n >> i) & 1);
const pulse = 'pb1';

// the segments a 7447 drives for the digit n
const seg7 = (n) => {
  const o = CHIPS['7447'].eval((p) => ({ 7: n & 1, 1: n >> 1 & 1, 2: n >> 2 & 1, 6: n >> 3 & 1, 3: 1, 4: 1, 5: 1 })[p] ?? 0, {});
  return { a: o[13], b: o[12], c: o[11], d: o[10], e: o[9], f: o[15], g: o[14] };
};

// ---------- basic gates ----------
const GATE_INFO = {
  '7408': { name: 'AND', sym: 'A·B', f: (a, b) => a & b, pins: [1, 2, 3] },
  '7432': { name: 'OR', sym: 'A+B', f: (a, b) => a | b, pins: [1, 2, 3] },
  '7400': { name: 'NAND', sym: '(A·B)′', f: (a, b) => +!(a & b), pins: [1, 2, 3] },
  '7402': { name: 'NOR', sym: '(A+B)′', f: (a, b) => +!(a | b), pins: [2, 3, 1] },
  '7486': { name: 'XOR', sym: 'A⊕B', f: (a, b) => a ^ b, pins: [1, 2, 3] },
};

const basic = Object.entries(GATE_INFO).map(([chip, g]) => ({
  id: 'gate-' + g.name.toLowerCase(),
  group: 'Logic gates',
  title: `${g.name} gate (${chip})`,
  aim: `Verify the truth table of a 2-input ${g.name} gate, Y = ${g.sym}.`,
  theory: `<p>The ${chip} holds four identical ${g.name} gates. Pin ${CHIPS[chip].vcc} is VCC and pin ${CHIPS[chip].gnd} is GND, the same on every 14-pin gate chip. Only gate 1 is used here; the other three behave the same way.</p>`,
  inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
  outputs: [{ name: 'Y', pad: 'led1' }],
  fn: ({ A, B }) => ({ Y: g.f(A, B) }),
  build: () => make((b) => {
    const u = b.chip(chip, 20);
    b.power(u);
    b.wire('sw1', u.p(g.pins[0]), 'A');
    b.wire('sw2', u.p(g.pins[1]), 'B');
    b.wire(u.p(g.pins[2]), 'led1', 'Y');
  }),
}));

basic.splice(2, 0, {
  id: 'gate-not', group: 'Logic gates', title: 'NOT gate (7404)',
  aim: 'Verify the inverter: Y = A′.',
  theory: '<p>The 7404 holds six inverters. Each input sits right next to its output: 1A on pin 1 drives 1Y on pin 2.</p>',
  inputs: [{ name: 'A', sw: 1 }], outputs: [{ name: 'Y', pad: 'led1' }],
  fn: ({ A }) => ({ Y: +!A }),
  build: () => make((b) => {
    const u = b.chip('7404', 20);
    b.power(u);
    b.wire('sw1', u.p(1), 'A');
    b.wire(u.p(2), 'led1', 'Y');
  }),
});

// ---------- a function from a K-map ----------
const kmap = [
  {
    id: 'kmap-sop', group: 'Logic gates', title: 'Boolean function from a K-map',
    aim: 'Simplify F(A,B,C,D) = Σm(1,3,5,7,8,9,12,13) with a K-map and build the result with gates.',
    theory: '<p>The K-map gives two groups of four: minterms 1, 3, 5, 7 make A′D, and 8, 9, 12, 13 make AC′. So F = A′D + AC′. The group C′D (1, 5, 9, 13) is also there, but every 1 in it is already covered, so it is left out.</p><p>Written out in full the function needs eight 4-input ANDs. Simplified it needs two inverters, two ANDs and one OR. B dropped out, so S2 changes nothing. The K-map page under Tools draws the groups for any function.</p><p>A sum of products can be built from NAND gates alone. Turn every AND and the OR into a NAND and the inversions cancel: F = ((A′D)′ · (AC′)′)′. Group the 0s instead and you get F = (A + D)(A′ + C′), which gives the NOR version in the same way: F = ((A + D)′ + (A′ + C′)′)′.</p>',
    steps: [
      'Draw the 4 × 4 map, mark the eight 1s and circle the largest groups of 1, 2, 4 or 8.',
      'Go through all 16 input rows and compare the LED with the truth table.',
      'Unlock the board and build the same function with NAND gates only: two as inverters and three for the logic, so two 7400 chips.',
      'Repeat with a function of your own. Tools, K-map solver, shows the groups and the NAND-only and NOR-only forms.',
    ],
    inputs: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, sw: i + 1 })),
    outputs: [{ name: 'F', pad: 'led1' }],
    fn: ({ A, C, D }) => ({ F: (+!A & D) | (A & +!C) }),
    build: () => make((b) => {
      const n = b.chip('7404', 6), a = b.chip('7408', 24), o = b.chip('7432', 42);
      b.power(n); b.power(a); b.power(o);
      b.wire('sw1', n.p(1), 'A');
      b.wire('sw3', n.p(3), 'C');
      b.wire(n.p(2), a.p(1), 'A′ to AND 1');
      b.wire('sw4', a.p(2), 'D to AND 1');
      b.wire(n.p(1), a.p(4), 'A to AND 2');
      b.wire(n.p(4), a.p(5), 'C′ to AND 2');
      b.wire(a.p(3), o.p(1), 'A′D to OR');
      b.wire(a.p(6), o.p(2), 'AC′ to OR');
      b.wire(o.p(3), 'led1', 'F');
    }),
  },
];

// ---------- universality ----------
const universal = [
  {
    id: 'nand-not-and', group: 'Universal gates', title: 'NAND as NOT and AND',
    aim: 'Build an inverter and an AND gate using only 7400 NAND gates.',
    theory: '<p>Tie both inputs of a NAND together and it becomes an inverter: (A·A)′ = A′. Follow a NAND with that inverter and you undo the inversion, giving AND.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'NOT A', pad: 'led1' }, { name: 'A AND B', pad: 'led2' }],
    fn: ({ A, B }) => ({ 'NOT A': +!A, 'A AND B': A & B }),
    build: () => make((b) => {
      const u = b.chip('7400', 20);
      b.power(u);
      b.wire('sw1', u.p(1), 'A to gate 1');
      b.wire(u.p(1), u.p(2), 'tie gate 1 inputs');
      b.wire(u.p(3), 'led1', 'NOT A');
      b.wire(u.p(4), u.p(1), 'A to gate 2');
      b.wire('sw2', u.p(5), 'B to gate 2');
      b.wire(u.p(6), u.p(9), 'gate 2 out to gate 3');
      b.wire(u.p(9), u.p(10), 'tie gate 3 inputs');
      b.wire(u.p(8), 'led2', 'A AND B');
    }),
  },
  {
    id: 'nand-or', group: 'Universal gates', title: 'NAND as OR',
    aim: 'Build an OR gate from three NAND gates.',
    theory: '<p>By De Morgan, A + B = (A′·B′)′. Invert each input with a NAND, then NAND the two results.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'A OR B', pad: 'led1' }],
    fn: ({ A, B }) => ({ 'A OR B': A | B }),
    build: () => make((b) => {
      const u = b.chip('7400', 20);
      b.power(u);
      b.wire('sw1', u.p(1), 'A');
      b.wire(u.p(1), u.p(2), 'gate 1 as inverter');
      b.wire('sw2', u.p(4), 'B');
      b.wire(u.p(4), u.p(5), 'gate 2 as inverter');
      b.wire(u.p(3), u.p(9), 'A′');
      b.wire(u.p(6), u.p(10), 'B′');
      b.wire(u.p(8), 'led1', 'A OR B');
    }),
  },
  {
    id: 'nand-xor', group: 'Universal gates', title: 'NAND as XOR',
    aim: 'Build XOR from exactly four NAND gates (one 7400).',
    theory: '<p>Let N = (A·B)′. Then A ⊕ B = ((A·N)′ · (B·N)′)′. This is the classic four-NAND XOR and it uses every gate on the chip.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'A XOR B', pad: 'led1' }],
    fn: ({ A, B }) => ({ 'A XOR B': A ^ B }),
    build: () => make((b) => {
      const u = b.chip('7400', 20);
      b.power(u);
      b.wire('sw1', u.p(1), 'A to gate 1');
      b.wire('sw2', u.p(2), 'B to gate 1');
      b.wire(u.p(1), u.p(4), 'A to gate 2');
      b.wire(u.p(3), u.p(5), 'N to gate 2');
      b.wire(u.p(3), u.p(9), 'N to gate 3');
      b.wire(u.p(2), u.p(10), 'B to gate 3');
      b.wire(u.p(6), u.p(12), 'gate 2 out to gate 4');
      b.wire(u.p(8), u.p(13), 'gate 3 out to gate 4');
      b.wire(u.p(11), 'led1', 'A XOR B');
    }),
  },
  {
    id: 'nor-not-or', group: 'Universal gates', title: 'NOR as NOT and OR',
    aim: 'Build an inverter and an OR gate using only 7402 NOR gates.',
    theory: '<p>The 7402 pinout is different from the other gate chips: each gate has its output first (1Y on pin 1, inputs on pins 2 and 3). Tying both inputs together turns a NOR into an inverter.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'NOT A', pad: 'led1' }, { name: 'A OR B', pad: 'led2' }],
    fn: ({ A, B }) => ({ 'NOT A': +!A, 'A OR B': A | B }),
    build: () => make((b) => {
      const u = b.chip('7402', 20);
      b.power(u);
      b.wire('sw1', u.p(2), 'A');
      b.wire(u.p(2), u.p(3), 'tie gate 1 inputs');
      b.wire(u.p(1), 'led1', 'NOT A');
      b.wire(u.p(2), u.p(5), 'A to gate 2');
      b.wire('sw2', u.p(6), 'B to gate 2');
      b.wire(u.p(4), u.p(8), 'gate 2 out to gate 3');
      b.wire(u.p(8), u.p(9), 'tie gate 3 inputs');
      b.wire(u.p(10), 'led2', 'A OR B');
    }),
  },
  {
    id: 'nor-and', group: 'Universal gates', title: 'NOR as AND',
    aim: 'Build an AND gate from three NOR gates.',
    theory: '<p>A·B = (A′ + B′)′. Invert both inputs with NOR gates, then NOR the results together.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'A AND B', pad: 'led1' }],
    fn: ({ A, B }) => ({ 'A AND B': A & B }),
    build: () => make((b) => {
      const u = b.chip('7402', 20);
      b.power(u);
      b.wire('sw1', u.p(2), 'A');
      b.wire(u.p(2), u.p(3), 'gate 1 as inverter');
      b.wire('sw2', u.p(5), 'B');
      b.wire(u.p(5), u.p(6), 'gate 2 as inverter');
      b.wire(u.p(1), u.p(8), 'A′');
      b.wire(u.p(4), u.p(9), 'B′');
      b.wire(u.p(10), 'led1', 'A AND B');
    }),
  },
];

// ---------- arithmetic ----------
const arithmetic = [
  {
    id: 'half-adder', group: 'Adders & subtractors', title: 'Half adder',
    aim: 'Add two bits: Sum = A ⊕ B, Carry = A·B.',
    theory: '<p>One XOR gives the sum bit and one AND gives the carry. Two chips are needed because no single 74xx has both gate types.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'Sum', pad: 'led1' }, { name: 'Carry', pad: 'led2' }],
    fn: ({ A, B }) => ({ Sum: A ^ B, Carry: A & B }),
    build: () => make((b) => {
      const x = b.chip('7486', 12), a = b.chip('7408', 30);
      b.power(x); b.power(a);
      b.wire('sw1', x.p(1), 'A');
      b.wire('sw2', x.p(2), 'B');
      b.wire(x.p(1), a.p(1), 'A to AND');
      b.wire(x.p(2), a.p(2), 'B to AND');
      b.wire(x.p(3), 'led1', 'Sum');
      b.wire(a.p(3), 'led2', 'Carry');
    }),
  },
  {
    id: 'full-adder', group: 'Adders & subtractors', title: 'Full adder',
    aim: 'Add A + B + Cin. Sum = A ⊕ B ⊕ Cin, Cout = A·B + Cin·(A ⊕ B).',
    theory: '<p>Two half adders and an OR gate. The first XOR output (A ⊕ B) is reused by both the second XOR and the second AND.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }, { name: 'Cin', sw: 3 }],
    outputs: [{ name: 'Sum', pad: 'led1' }, { name: 'Cout', pad: 'led2' }],
    fn: ({ A, B, Cin }) => ({ Sum: A ^ B ^ Cin, Cout: (A & B) | (Cin & (A ^ B)) }),
    build: () => make((b) => {
      const x = b.chip('7486', 6), a = b.chip('7408', 24), o = b.chip('7432', 42);
      b.power(x); b.power(a); b.power(o);
      b.wire('sw1', x.p(1), 'A');
      b.wire('sw2', x.p(2), 'B');
      b.wire(x.p(3), x.p(4), 'A⊕B to XOR 2');
      b.wire('sw3', x.p(5), 'Cin');
      b.wire(x.p(6), 'led1', 'Sum');
      b.wire(x.p(1), a.p(1), 'A to AND 1');
      b.wire(x.p(2), a.p(2), 'B to AND 1');
      b.wire(x.p(3), a.p(4), 'A⊕B to AND 2');
      b.wire(x.p(5), a.p(5), 'Cin to AND 2');
      b.wire(a.p(3), o.p(1), 'AB to OR');
      b.wire(a.p(6), o.p(2), 'Cin(A⊕B) to OR');
      b.wire(o.p(3), 'led2', 'Cout');
    }),
  },
  {
    id: 'half-sub', group: 'Adders & subtractors', title: 'Half subtractor',
    aim: 'Compute A − B: Difference = A ⊕ B, Borrow = A′·B.',
    theory: '<p>The difference bit is the same XOR as the half adder. The borrow is raised only when you subtract 1 from 0, which is A′·B.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }],
    outputs: [{ name: 'Diff', pad: 'led1' }, { name: 'Borrow', pad: 'led2' }],
    fn: ({ A, B }) => ({ Diff: A ^ B, Borrow: +!A & B }),
    build: () => make((b) => {
      const x = b.chip('7486', 4), n = b.chip('7404', 22), a = b.chip('7408', 40);
      b.power(x); b.power(n); b.power(a);
      b.wire('sw1', x.p(1), 'A');
      b.wire('sw2', x.p(2), 'B');
      b.wire(x.p(3), 'led1', 'Diff');
      b.wire(x.p(1), n.p(1), 'A to inverter');
      b.wire(n.p(2), a.p(1), 'A′ to AND');
      b.wire(x.p(2), a.p(2), 'B to AND');
      b.wire(a.p(3), 'led2', 'Borrow');
    }),
  },
  {
    id: 'adder-7483', group: 'Adders & subtractors', title: '4-bit adder (7483)',
    aim: 'Add two 4-bit numbers. A on S1–S4, B on S5–S8, result on L1–L5.',
    theory: '<p>The 7483 is four full adders with the carry chained inside. Watch the odd power pins: VCC is pin 5 and GND is pin 12, not the corners. C0 is grounded so nothing extra is added.</p>',
    inputs: [1, 2, 3, 4].map(i => ({ name: 'A' + i, sw: i })).concat([1, 2, 3, 4].map(i => ({ name: 'B' + i, sw: i + 4 }))),
    outputs: [1, 2, 3, 4].map(i => ({ name: 'S' + i, pad: 'led' + i })).concat([{ name: 'C4', pad: 'led5' }]),
    fn: (v) => {
      const a = v.A1 | v.A2 << 1 | v.A3 << 2 | v.A4 << 3, b = v.B1 | v.B2 << 1 | v.B3 << 2 | v.B4 << 3;
      const s = bits(a + b, 5);
      return { S1: s[0], S2: s[1], S3: s[2], S4: s[3], C4: s[4] };
    },
    build: () => make((b) => {
      const u = b.chip('7483', 26);
      b.power(u);
      [10, 8, 3, 1].forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'A' + (i + 1)));
      [11, 7, 4, 16].forEach((p, i) => b.wire('sw' + (i + 5), u.p(p), 'B' + (i + 1)));
      b.wire(u.p(13), b.lo(u.col(13), true), 'C0 to GND');
      [9, 6, 2, 15].forEach((p, i) => b.wire(u.p(p), 'led' + (i + 1), 'S' + (i + 1)));
      b.wire(u.p(14), 'led5', 'C4');
    }),
  },
  {
    id: 'bcd-adder', group: 'Adders & subtractors', title: 'BCD adder (two 74283)',
    aim: 'Add two decimal digits. A on S1–S4, B on S5–S8, the units digit on L1–L4 and the tens carry on L5.',
    theory: '<p>The first 74283 adds in binary. A sum above 9 is not a BCD digit, so the second 74283 adds 6 to skip the six unused codes. The correction is needed when K = C4 + S4·S3 + S4·S2 is 1, and K is also the carry to the next digit.</p><p>Example: 7 + 5 = 12 = 1100. K = 1, and 1100 + 0110 leaves 0010 with a carry: 1 and 2. Use only 0 to 9 on each side; 10 to 15 are not BCD digits.</p>',
    steps: [
      'Add two digits with a sum up to 9, for example 4 + 3. L5 stays off and the result is the plain binary sum.',
      'Add 5 + 5, 7 + 5 and 9 + 9. Now L5 lights and L1–L4 show the units digit.',
      'With 7 + 5 set, put the logic probe on the outputs of the first 74283. They still read 1100, before the 6 is added.',
      'Write a table with the decimal sum, the binary sum, K and the corrected digit for each case.',
    ],
    inputs: [1, 2, 3, 4].map(i => ({ name: 'A' + i, sw: i })).concat([1, 2, 3, 4].map(i => ({ name: 'B' + i, sw: i + 4 }))),
    outputs: [1, 2, 3, 4].map(i => ({ name: 'Σ' + i, pad: 'led' + i })).concat([{ name: 'Carry', pad: 'led5' }]),
    fn: (v) => {
      const s = (v.A1 | v.A2 << 1 | v.A3 << 2 | v.A4 << 3) + (v.B1 | v.B2 << 1 | v.B3 << 2 | v.B4 << 3), k = +(s > 9);
      const d = bits(s + 6 * k, 4);
      return { Σ1: d[0], Σ2: d[1], Σ3: d[2], Σ4: d[3], Carry: k };
    },
    build: () => make((b) => {
      const u = b.chip('74283', 2), a = b.chip('7408', 16), o = b.chip('7432', 29), w = b.chip('74283', 42);
      const A = [5, 3, 14, 12], B = [6, 2, 15, 11], S = [4, 1, 13, 10];
      b.power(u); b.power(a); b.power(o); b.power(w);
      A.forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'A' + (i + 1)));
      B.forEach((p, i) => b.wire('sw' + (i + 5), u.p(p), 'B' + (i + 1)));
      b.wire(u.p(7), b.lo(u.col(7), false), 'C0 to GND');
      b.wire(u.p(10), a.p(1), 'S4 to AND 1');
      b.wire(u.p(13), a.p(2), 'S3 to AND 1');
      b.wire(u.p(10), a.p(4), 'S4 to AND 2');
      b.wire(u.p(1), a.p(5), 'S2 to AND 2');
      b.wire(a.p(3), o.p(1), 'S4·S3 to OR 1');
      b.wire(a.p(6), o.p(2), 'S4·S2 to OR 1');
      b.wire(o.p(3), o.p(4), 'OR 1 to OR 2');
      b.wire(u.p(9), o.p(5), 'C4 to OR 2');
      S.forEach((p, i) => b.wire(u.p(p), w.p(A[i]), 'S' + (i + 1) + ' to the second adder'));
      b.wire(o.p(6), w.p(2), 'K to B2');
      b.wire(w.p(2), w.p(15), 'K to B3');
      b.wire(w.p(6), b.lo(w.col(6), false), 'B1 LOW');
      b.wire(w.p(11), b.lo(w.col(11), true), 'B4 LOW');
      b.wire(w.p(7), b.lo(w.col(7), false), 'C0 to GND');
      S.forEach((p, i) => b.wire(w.p(p), 'led' + (i + 1), 'Σ' + (i + 1)));
      b.wire(o.p(6), 'led5', 'K, the carry');
    }),
  },
  {
    id: 'comparator-7485', group: 'Adders & subtractors', title: '4-bit comparator (7485)',
    aim: 'Compare A (S1–S4) with B (S5–S8). L1 = A>B, L2 = A=B, L3 = A<B.',
    theory: '<p>The cascade inputs let you chain comparators for wider words. For a single chip, tie IA=B HIGH and the other two LOW, otherwise the A=B output never lights.</p><p>Let x be 1 for each pair of equal bits: x<sub>i</sub> = A<sub>i</sub>B<sub>i</sub> + A<sub>i</sub>′B<sub>i</sub>′. Then A = B when x<sub>3</sub>x<sub>2</sub>x<sub>1</sub>x<sub>0</sub> = 1, and A &gt; B when A<sub>3</sub>B<sub>3</sub>′ + x<sub>3</sub>A<sub>2</sub>B<sub>2</sub>′ + x<sub>3</sub>x<sub>2</sub>A<sub>1</sub>B<sub>1</sub>′ + x<sub>3</sub>x<sub>2</sub>x<sub>1</sub>A<sub>0</sub>B<sub>0</sub>′ = 1. Swap A and B for A &lt; B. The highest bits that differ decide.</p>',
    steps: [
      'Make A3 and B3 different. The answer does not change whatever the lower bits do.',
      'Make the high bits equal and move the difference down to bit 2, 1 and 0.',
      'Set A = B. L2 lights only because IA=B is HIGH.',
      'Unlock the board, keep A = B, tie IA=B LOW and IA>B HIGH. Now L1 lights: with equal words the cascade inputs decide.',
    ],
    inputs: [0, 1, 2, 3].map(i => ({ name: 'A' + i, sw: i + 1 })).concat([0, 1, 2, 3].map(i => ({ name: 'B' + i, sw: i + 5 }))),
    outputs: [{ name: 'A>B', pad: 'led1' }, { name: 'A=B', pad: 'led2' }, { name: 'A<B', pad: 'led3' }],
    fn: (v) => {
      const a = v.A0 | v.A1 << 1 | v.A2 << 2 | v.A3 << 3, b = v.B0 | v.B1 << 1 | v.B2 << 2 | v.B3 << 3;
      return { 'A>B': +(a > b), 'A=B': +(a === b), 'A<B': +(a < b) };
    },
    build: () => make((b) => {
      const u = b.chip('7485', 26);
      b.power(u);
      [10, 12, 13, 15].forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'A' + i));
      [9, 11, 14, 1].forEach((p, i) => b.wire('sw' + (i + 5), u.p(p), 'B' + i));
      b.wire(u.p(3), b.hi(u.col(3), false), 'IA=B HIGH');
      b.wire(u.p(2), b.lo(u.col(2), false), 'IA<B LOW');
      b.wire(u.p(4), b.lo(u.col(4), false), 'IA>B LOW');
      b.wire(u.p(5), 'led1', 'A>B');
      b.wire(u.p(6), 'led2', 'A=B');
      b.wire(u.p(7), 'led3', 'A<B');
    }),
  },
  {
    id: 'comparator-8bit', group: 'Adders & subtractors', title: '8-bit comparator (two 7485)',
    aim: 'Cascade two 7485 chips to compare 8-bit numbers. L1 = A>B, L2 = A=B, L3 = A<B.',
    theory: '<p>U1 compares the low four bits and U2 the high four. The three outputs of U1 go into the cascade inputs of U2. U2 looks at them only when its own four bits are equal, so the high half always decides first.</p><p>The trainer has eight switches, so bits 0, 3, 4 and 7 of each number are on switches and the other four are tied LOW. That is enough to test every case: high half different, high half equal, and all equal.</p><p>With H for the high half and L for the low half: A &gt; B = (A &gt; B)<sub>H</sub> + (A = B)<sub>H</sub> · (A &gt; B)<sub>L</sub>, A = B = (A = B)<sub>H</sub> · (A = B)<sub>L</sub>, and A &lt; B = (A &lt; B)<sub>H</sub> + (A = B)<sub>H</sub> · (A &lt; B)<sub>L</sub>.</p>',
    steps: [
      'Make bit 7 different. The low half makes no difference.',
      'Make bits 7 and 4 equal, then change bits 3 and 0. Now U1 decides.',
      'Set all eight switches equal in pairs. L2 lights.',
      'With only the low half different, put the logic probe on the three outputs of U1 and follow the result into U2.',
    ],
    inputs: [7, 4, 3, 0].map((n, i) => ({ name: 'A' + n, sw: i + 1 })).concat([7, 4, 3, 0].map((n, i) => ({ name: 'B' + n, sw: i + 5 }))),
    outputs: [{ name: 'A>B', pad: 'led1' }, { name: 'A=B', pad: 'led2' }, { name: 'A<B', pad: 'led3' }],
    fn: (v) => {
      const a = v.A7 << 7 | v.A4 << 4 | v.A3 << 3 | v.A0, b = v.B7 << 7 | v.B4 << 4 | v.B3 << 3 | v.B0;
      return { 'A>B': +(a > b), 'A=B': +(a === b), 'A<B': +(a < b) };
    },
    build: () => make((b) => {
      const l = b.chip('7485', 12), h = b.chip('7485', 36);
      b.power(l); b.power(h);
      const sw = { A7: 1, A4: 2, A3: 3, A0: 4, B7: 5, B4: 6, B3: 7, B0: 8 };
      for (const [u, base] of [[l, 0], [h, 4]]) for (const [x, pins] of [['A', [10, 12, 13, 15]], ['B', [9, 11, 14, 1]]]) pins.forEach((p, i) => {
        const name = x + (base + i);
        if (sw[name]) b.wire('sw' + sw[name], u.p(p), name);
        else b.wire(u.p(p), b.lo(u.col(p), u.top(p)), name + ' LOW');
      });
      b.wire(l.p(3), b.hi(l.col(3), false), 'U1 IA=B HIGH');
      b.wire(l.p(2), b.lo(l.col(2), false), 'U1 IA<B LOW');
      b.wire(l.p(4), b.lo(l.col(4), false), 'U1 IA>B LOW');
      b.wire(l.p(5), h.p(4), 'A>B to U2');
      b.wire(l.p(6), h.p(3), 'A=B to U2');
      b.wire(l.p(7), h.p(2), 'A<B to U2');
      b.wire(h.p(5), 'led1', 'A>B');
      b.wire(h.p(6), 'led2', 'A=B');
      b.wire(h.p(7), 'led3', 'A<B');
    }),
  },
];

// ---------- combinational MSI ----------
const msi = [
  {
    id: 'mux-74153', group: 'MUX, DEMUX, encoders', title: '4-to-1 multiplexer (74153)',
    aim: 'Route one of four data inputs to the output. Select lines on S1 (A) and S2 (B), data on S3–S6.',
    theory: '<p>The select code BA picks which C input reaches Y. The strobe /1G is active-low, so it is grounded to enable the chip.</p>',
    inputs: [{ name: 'S0', sw: 1 }, { name: 'S1', sw: 2 }, { name: 'C0', sw: 3 }, { name: 'C1', sw: 4 }, { name: 'C2', sw: 5 }, { name: 'C3', sw: 6 }],
    outputs: [{ name: 'Y', pad: 'led1' }],
    fn: (v) => ({ Y: [v.C0, v.C1, v.C2, v.C3][v.S0 | v.S1 << 1] }),
    build: () => make((b) => {
      const u = b.chip('74153', 26);
      b.power(u);
      b.wire('sw1', u.p(14), 'select A');
      b.wire('sw2', u.p(2), 'select B');
      [6, 5, 4, 3].forEach((p, i) => b.wire('sw' + (i + 3), u.p(p), 'C' + i));
      b.wire(u.p(1), b.lo(u.col(1), false), '/1G enable');
      b.wire(u.p(7), 'led1', 'Y');
    }),
  },
  {
    id: 'mux-function', group: 'MUX, DEMUX, encoders', title: 'Boolean function with an 8:1 MUX (74151)',
    aim: 'Implement F(X,Y,Z) = Σm(1,2,4,7) by tying the data inputs to the rails.',
    theory: '<p>With X, Y, Z on the select lines, each data input Dn is simply the value of F for minterm n. Here D1, D2, D4 and D7 go HIGH and the rest go LOW. This F is the sum output of a full adder.</p><p>Pin 6 is the inverted output, so it always shows F′. The enable on pin 7 is active-low: when it is HIGH, Y stays LOW whatever the inputs are.</p>',
    steps: [
      'Write the truth table of F. Its output column, read from top to bottom, is the list D0 to D7.',
      'Go through all eight codes and compare L1 with the table. L2 must always be the opposite.',
      'Unlock the board and move all eight data wires to the other rail. L1 now shows F′ = Σm(0,3,5,6).',
      'Tie pin 7 HIGH. L1 goes off and stays off for every code.',
    ],
    inputs: [{ name: 'X', sw: 1 }, { name: 'Y', sw: 2 }, { name: 'Z', sw: 3 }],
    outputs: [{ name: 'F', pad: 'led1' }, { name: 'F′', pad: 'led2' }],
    fn: ({ X, Y, Z }) => { const f = [0, 1, 1, 0, 1, 0, 0, 1][X << 2 | Y << 1 | Z]; return { F: f, 'F′': +!f }; },
    build: () => make((b) => {
      const u = b.chip('74151', 26);
      b.power(u);
      b.wire('sw1', u.p(9), 'X (select C)');
      b.wire('sw2', u.p(10), 'Y (select B)');
      b.wire('sw3', u.p(11), 'Z (select A)');
      b.wire(u.p(7), b.lo(u.col(7), false), '/G enable');
      const D = [4, 3, 2, 1, 15, 14, 13, 12];
      [0, 1, 1, 0, 1, 0, 0, 1].forEach((v, i) => {
        const p = D[i];
        const top = u.top(p);
        b.wire(u.p(p), v ? b.hi(u.col(p), top) : b.lo(u.col(p), top), `D${i} ${v ? 'HIGH' : 'LOW'}`);
      });
      b.wire(u.p(5), 'led1', 'F');
      b.wire(u.p(6), 'led2', 'F′');
    }),
  },
  {
    id: 'mux-4var', group: 'MUX, DEMUX, encoders', title: '4-variable function with an 8:1 MUX (74151)',
    aim: 'Implement F(A,B,C,D) = Σm(1,2,6,7,8,11,12,13) with one 74151 and an inverter.',
    theory: '<p>A, B and C go to the select lines, so each data input covers two minterms that differ only in D. Compare F with D inside each pair: the input is 0, 1, D or D′.</p><p>Here D0 = D, D1 = D′, D2 = 0, D3 = 1, D4 = D′, D5 = D, D6 = 1, D7 = 0. An 8:1 MUX can build any function of four variables this way.</p>',
    steps: [
      'Write the truth table in pairs: rows 0 and 1, 2 and 3, and so on. A, B and C are the same inside a pair.',
      'Beside each pair write 0, 1, D or D′. These are the eight data inputs.',
      'Go through all 16 rows and compare L1 with the table.',
      'Repeat with a function of your own. Only the data wires change, never the select wires.',
    ],
    inputs: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, sw: i + 1 })),
    outputs: [{ name: 'F', pad: 'led1' }],
    fn: ({ A, B, C, D }) => ({ F: +[1, 2, 6, 7, 8, 11, 12, 13].includes(A << 3 | B << 2 | C << 1 | D) }),
    build: () => make((b) => {
      const n = b.chip('7404', 8), u = b.chip('74151', 30);
      b.power(n); b.power(u);
      b.wire('sw1', u.p(9), 'A (select C)');
      b.wire('sw2', u.p(10), 'B (select B)');
      b.wire('sw3', u.p(11), 'C (select A)');
      b.wire('sw4', n.p(1), 'D to the inverter');
      b.wire(u.p(7), b.lo(u.col(7), false), '/G enable');
      b.wire(n.p(1), u.p(4), 'D0 = D');
      b.wire(u.p(4), u.p(14), 'D5 = D');
      b.wire(n.p(2), u.p(3), 'D1 = D′');
      b.wire(u.p(3), u.p(15), 'D4 = D′');
      b.wire(u.p(2), b.lo(u.col(2), false), 'D2 LOW');
      b.wire(u.p(1), b.hi(u.col(1), false), 'D3 HIGH');
      b.wire(u.p(13), b.hi(u.col(13), true), 'D6 HIGH');
      b.wire(u.p(12), b.lo(u.col(12), true), 'D7 LOW');
      b.wire(u.p(5), 'led1', 'F');
    }),
  },
  {
    id: 'mux-16', group: 'MUX, DEMUX, encoders', title: '16-to-1 multiplexer (two 74157 + 74151)',
    aim: 'Make a 1-of-16 multiplexer from two 74157 and one 74151, with no other gates. Select code on S1 (S3) to S4 (S0).',
    theory: '<p>S3 drives the select pin of both 74157 chips. It picks I0–I7 when it is 0 and I8–I15 when it is 1, so inputs n and n + 8 share one 2:1 switch. The eight survivors go to the 74151, and S2, S1, S0 choose one of them.</p><p>The sixteen inputs are tied to the rails here so that Y is 1 when the code is a prime number: 2, 3, 5, 7, 11 or 13. Move any input wire to the other rail to change the function.</p>',
    steps: [
      'Go through all 16 codes and compare L1 with the list of primes.',
      'Hold S2 S1 S0 and flip only S3. The output changes from input n to input n + 8.',
      'Unlock the board and move the I4 wire to the + rail. L1 now also lights for 0100.',
    ],
    inputs: ['S3', 'S2', 'S1', 'S0'].map((name, i) => ({ name, sw: i + 1 })),
    outputs: [{ name: 'Y', pad: 'led1' }],
    fn: (v) => ({ Y: +[2, 3, 5, 7, 11, 13].includes(v.S3 << 3 | v.S2 << 2 | v.S1 << 1 | v.S0) }),
    build: () => make((b) => {
      const lo = b.chip('74157', 4), hi = b.chip('74157', 20), m = b.chip('74151', 38);
      b.power(lo); b.power(hi); b.power(m);
      const D = [4, 3, 2, 1, 15, 14, 13, 12], CH = [[2, 3, 4], [5, 6, 7], [11, 10, 9], [14, 13, 12]];
      b.wire('sw1', lo.p(1), 'S3 to the first 74157');
      b.wire(lo.p(1), hi.p(1), 'S3 to the second 74157');
      [lo, hi].forEach((u, k) => {
        b.wire(u.p(15), b.lo(u.col(15), true), '/G enable');
        CH.forEach(([a, c, y], i) => {
          for (const [p, n] of [[a, 4 * k + i], [c, 4 * k + i + 8]]) {
            const one = [2, 3, 5, 7, 11, 13].includes(n), top = u.top(p);
            b.wire(u.p(p), one ? b.hi(u.col(p), top) : b.lo(u.col(p), top), `I${n} ${one ? 'HIGH' : 'LOW'}`);
          }
          b.wire(u.p(y), m.p(D[4 * k + i]), `I${4 * k + i} or I${4 * k + i + 8} to D${4 * k + i}`);
        });
      });
      b.wire('sw2', m.p(9), 'S2 (select C)');
      b.wire('sw3', m.p(10), 'S1 (select B)');
      b.wire('sw4', m.p(11), 'S0 (select A)');
      b.wire(m.p(7), b.lo(m.col(7), false), '/G enable');
      b.wire(m.p(5), 'led1', 'Y');
    }),
  },
  {
    id: 'serial-74151', group: 'MUX, DEMUX, encoders', title: 'Parallel-to-serial converter (74161 + 74151)',
    aim: 'Send the eight bits on S1–S8 out one at a time on L1. The bit number is on L2–L4.',
    theory: '<p>A counter steps the select lines of an 8:1 MUX through 0 to 7, so output Y shows D0, D1 and so on to D7, one bit for each clock pulse, and then starts again.</p><p>The eight switches are also a picture of a waveform: the output repeats that pattern for ever, so any 8-step digital wave can be made. Swap P1 for the CLK pad to watch it run on its own.</p>',
    steps: [
      'Set S1–S8 to a word of your own and note it down.',
      'Press P1 eight times and write down L1 after each pulse. It must be your word, D0 first.',
      'Draw L1 against the clock. This is the waveform that the eight switches describe.',
      'Unlock the board, swap P1 for the CLK pad and press Run. Change a switch while it runs and watch the waveform change.',
    ],
    inputs: Array.from({ length: 8 }, (_, i) => ({ name: 'D' + i, sw: i + 1 })),
    outputs: [{ name: 'Y', pad: 'led1' }, { name: 'QA', pad: 'led2' }, { name: 'QB', pad: 'led3' }, { name: 'QC', pad: 'led4' }],
    script: (() => {
      const word = [1, 0, 1, 1, 0, 0, 1, 0], out = (n) => ({ Y: word[n], QA: n & 1, QB: n >> 1 & 1, QC: n >> 2 & 1 });
      return [
        { set: Object.fromEntries(word.map((v, i) => [i + 1, v])), expect: out(0), note: 'word 10110010, bit 0' },
        ...Array.from({ length: 8 }, (_, k) => ({ pulse, expect: out((k + 1) % 8), note: `pulse ${k + 1}: bit ${(k + 1) % 8}` })),
        { set: Object.fromEntries(word.map((v, i) => [i + 1, 1 - v])), expect: { ...out(0), Y: 0 }, note: 'word 01001101, bit 0' },
        ...Array.from({ length: 7 }, (_, k) => ({ pulse, expect: { ...out(k + 1), Y: 1 - word[k + 1] }, note: `pulse ${k + 9}: bit ${k + 1}` })),
      ];
    })(),
    build: () => make((b) => {
      const c = b.chip('74161', 8), u = b.chip('74151', 34);
      b.power(c); b.power(u);
      b.wire(pulse, c.p(2), 'clock');
      b.wire(c.p(1), b.hi(c.col(1), false), '/CLR HIGH');
      b.wire(c.p(7), b.hi(c.col(7), false), 'ENP HIGH');
      b.wire(c.p(10), b.hi(c.col(10), true), 'ENT HIGH');
      b.wire(c.p(9), b.hi(c.col(9), true), '/LOAD HIGH');
      b.wire(c.p(14), u.p(11), 'QA to select A');
      b.wire(c.p(13), u.p(10), 'QB to select B');
      b.wire(c.p(12), u.p(9), 'QC to select C');
      b.wire(u.p(7), b.lo(u.col(7), false), '/G enable');
      [4, 3, 2, 1, 15, 14, 13, 12].forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'D' + i));
      b.wire(u.p(5), 'led1', 'Y, the serial output');
      b.wire(c.p(14), 'led2', 'QA');
      b.wire(c.p(13), 'led3', 'QB');
      b.wire(c.p(12), 'led4', 'QC');
    }),
  },
  {
    id: 'decoder-74138', group: 'MUX, DEMUX, encoders', title: '3-to-8 decoder (74138)',
    aim: 'Decode a 3-bit code on S1–S3 onto L1–L8. Outputs are active-low: the selected LED goes dark.',
    theory: '<p>Exactly one output goes LOW, the one whose number matches CBA. The chip is enabled only when G1 is HIGH and both /G2A and /G2B are LOW.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }, { name: 'C', sw: 3 }],
    outputs: Array.from({ length: 8 }, (_, i) => ({ name: 'Y' + i, pad: 'led' + (i + 1) })),
    fn: ({ A, B, C }) => { const n = A | B << 1 | C << 2; return Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['Y' + i, i === n ? 0 : 1])); },
    build: () => make((b) => {
      const u = b.chip('74138', 26);
      b.power(u);
      b.wire('sw1', u.p(1), 'A');
      b.wire('sw2', u.p(2), 'B');
      b.wire('sw3', u.p(3), 'C');
      b.wire(u.p(6), b.hi(u.col(6), false), 'G1 HIGH');
      b.wire(u.p(4), b.lo(u.col(4), false), '/G2A LOW');
      b.wire(u.p(5), b.lo(u.col(5), false), '/G2B LOW');
      [15, 14, 13, 12, 11, 10, 9, 7].forEach((p, i) => b.wire(u.p(p), 'led' + (i + 1), 'Y' + i));
    }),
  },
  {
    id: 'demux-74155', group: 'MUX, DEMUX, encoders', title: '1-to-4 demultiplexer (74155)',
    aim: 'Send the data bit on S3 to one of four outputs chosen by S1 (A) and S2 (B).',
    theory: '<p>Section 1 of the 74155 is enabled when /1G is LOW and 1C is HIGH, so feeding data into 1C makes it a demux. The outputs are active-low: with data = 1 the selected output drops to 0, with data = 0 every output stays HIGH.</p>',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }, { name: 'D', sw: 3 }],
    outputs: [0, 1, 2, 3].map(i => ({ name: 'Y' + i, pad: 'led' + (i + 1) })),
    fn: ({ A, B, D }) => { const n = A | B << 1; return Object.fromEntries([0, 1, 2, 3].map(i => ['Y' + i, D && i === n ? 0 : 1])); },
    build: () => make((b) => {
      const u = b.chip('74155', 26);
      b.power(u);
      b.wire('sw1', u.p(13), 'A');
      b.wire('sw2', u.p(3), 'B');
      b.wire('sw3', u.p(1), 'data into 1C');
      b.wire(u.p(2), b.lo(u.col(2), false), '/1G LOW');
      [7, 6, 5, 4].forEach((p, i) => b.wire(u.p(p), 'led' + (i + 1), '1Y' + i));
    }),
  },
  {
    id: 'encoder-74148', group: 'MUX, DEMUX, encoders', title: '8-to-3 priority encoder (74148)',
    aim: 'Encode the highest-numbered LOW input. Inputs 0–7 on S1–S8 (active-low).',
    theory: '<p>Everything on the 74148 is active-low. Pull an input LOW and the inverted binary code of the highest active input appears on /A2 /A1 /A0. /GS goes LOW when any input is active; /EO goes LOW when none are.</p>',
    inputs: Array.from({ length: 8 }, (_, i) => ({ name: 'I' + i, sw: i + 1 })),
    outputs: [{ name: 'A0', pad: 'led1' }, { name: 'A1', pad: 'led2' }, { name: 'A2', pad: 'led3' }, { name: 'GS', pad: 'led4' }, { name: 'EO', pad: 'led5' }],
    fn: (v) => {
      let k = -1;
      for (let i = 7; i >= 0; i--) if (!v['I' + i]) { k = i; break; }
      if (k < 0) return { A0: 1, A1: 1, A2: 1, GS: 1, EO: 0 };
      const n = 7 - k;
      return { A0: n & 1, A1: n >> 1 & 1, A2: n >> 2 & 1, GS: 0, EO: 1 };
    },
    build: () => make((b) => {
      const u = b.chip('74148', 26);
      b.power(u);
      [10, 11, 12, 13, 1, 2, 3, 4].forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'input ' + i));
      b.wire(u.p(5), b.lo(u.col(5), false), '/EI LOW');
      b.wire(u.p(9), 'led1', '/A0');
      b.wire(u.p(7), 'led2', '/A1');
      b.wire(u.p(6), 'led3', '/A2');
      b.wire(u.p(14), 'led4', '/GS');
      b.wire(u.p(15), 'led5', '/EO');
    }),
  },
  {
    id: 'encoder-74147', group: 'MUX, DEMUX, encoders', title: 'Decimal-to-BCD encoder (74147)',
    aim: 'Turn a decimal key into its BCD code. Keys 1–8 are S1–S8 and key 9 is the inverted pulser P1̅. BCD on L1 (1) to L4 (8).',
    theory: '<p>Every input is active-low, so a key is pressed when its switch is LOW. Start with all switches ON (no key: 0000), then turn one OFF. The chip has a priority rule: with several keys down, the highest number wins.</p><p>The outputs are active-low too, so four inverters of a 7404 turn them into ordinary BCD. There is no input for 0: no key pressed already gives 0000.</p>',
    steps: [
      'With all switches ON the display of LEDs is 0000. Turn one switch OFF at a time, 1 to 8, and note the code.',
      'Hold P1 for key 9. The code is 1001.',
      'Turn two switches OFF together, for example 3 and 6. The code is that of the higher key.',
      'Put the logic probe on an output of the 74147 itself. It is the opposite of the LED.',
    ],
    inputs: Array.from({ length: 8 }, (_, i) => ({ name: '/' + (i + 1), sw: i + 1 })),
    outputs: [{ name: 'A', pad: 'led1' }, { name: 'B', pad: 'led2' }, { name: 'C', pad: 'led3' }, { name: 'D', pad: 'led4' }],
    fn: (v) => { let k = 0; for (let i = 1; i <= 8; i++) if (!v['/' + i]) k = i; const [A, B, C, D] = bits(k, 4); return { A, B, C, D }; },
    build: () => make((b) => {
      const u = b.chip('74147', 12), n = b.chip('7404', 36);
      b.power(u); b.power(n);
      [11, 12, 13, 1, 2, 3, 4, 5].forEach((p, i) => b.wire('sw' + (i + 1), u.p(p), 'key ' + (i + 1)));
      b.wire('pb1n', u.p(10), 'key 9');
      [[9, 1, 2], [7, 3, 4], [6, 5, 6], [14, 9, 8]].forEach(([p, i, o], k) => {
        b.wire(u.p(p), n.p(i), '/' + 'ABCD'[k] + ' to an inverter');
        b.wire(n.p(o), 'led' + (k + 1), 'ABCD'[k]);
      });
    }),
  },
  {
    id: 'bcd-7seg', group: 'MUX, DEMUX, encoders', title: 'BCD to 7-segment (7447)',
    aim: 'Show the BCD number on S1–S4 (A is the LSB) on a common-anode display.',
    theory: '<p>The 7447 pulls a segment LOW to light it, which suits a common-anode display. Codes 10–15 give odd shapes on purpose: they are not valid BCD. Keep /LT, /BI and /RBI HIGH for normal operation.</p>',
    segMode: 'ca',
    inputs: [{ name: 'A', sw: 1 }, { name: 'B', sw: 2 }, { name: 'C', sw: 3 }, { name: 'D', sw: 4 }],
    outputs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(s => ({ name: s, pad: 'seg' + s })),
    fn: (v) => {
      const o = CHIPS['7447'].eval((p) => ({ 7: v.A, 1: v.B, 2: v.C, 6: v.D, 3: 1, 4: 1, 5: 1 })[p] ?? 0, {});
      const map = { a: 13, b: 12, c: 11, d: 10, e: 9, f: 15, g: 14 };
      return Object.fromEntries(Object.entries(map).map(([k, p]) => [k, o[p]]));
    },
    build: () => make((b) => {
      const u = b.chip('7447', 26);
      b.power(u);
      b.wire('sw1', u.p(7), 'A');
      b.wire('sw2', u.p(1), 'B');
      b.wire('sw3', u.p(2), 'C');
      b.wire('sw4', u.p(6), 'D');
      b.wire(u.p(3), b.hi(u.col(3), false), '/LT HIGH');
      b.wire(u.p(4), b.hi(u.col(4), false), '/BI HIGH');
      b.wire(u.p(5), b.hi(u.col(5), false), '/RBI HIGH');
      [['a', 13], ['b', 12], ['c', 11], ['d', 10], ['e', 9], ['f', 15], ['g', 14]].forEach(([s, p]) => b.wire(u.p(p), 'seg' + s, 'segment ' + s));
    }),
  },
];

// ---------- sequential ----------
const sequential = [
  {
    id: 'sr-latch', group: 'Flip-flops', title: 'SR latch from NAND gates',
    aim: 'Build an active-low SR latch. S1 is /S, S2 is /R. Q on L1, Q′ on L2.',
    theory: '<p>Two cross-coupled NAND gates store one bit. Pulling /S LOW sets Q = 1, pulling /R LOW resets Q = 0. With both HIGH the latch remembers its last state. Both LOW is the forbidden input: Q and Q′ both go HIGH.</p><p>With active-high inputs the next state is Q⁺ = S + R′Q, and S = R = 1 is not allowed.</p>',
    steps: [
      'Go through set, hold, reset and hold in that order. The two hold rows have the same inputs but different outputs: that is memory.',
      'Set both inputs LOW. Both LEDs light, so Q′ is no longer the opposite of Q.',
      'From there turn both switches ON one after the other. The one that goes HIGH last wins.',
    ],
    inputs: [{ name: '/S', sw: 1 }, { name: '/R', sw: 2 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 1, 2: 0 }, expect: { Q: 0, 'Q′': 1 }, note: 'reset' },
      { set: { 1: 1, 2: 1 }, expect: { Q: 0, 'Q′': 1 }, note: 'hold after reset' },
      { set: { 1: 0, 2: 1 }, expect: { Q: 1, 'Q′': 0 }, note: 'set' },
      { set: { 1: 1, 2: 1 }, expect: { Q: 1, 'Q′': 0 }, note: 'hold after set' },
      { set: { 1: 0, 2: 0 }, expect: { Q: 1, 'Q′': 1 }, note: 'forbidden: both outputs HIGH' },
    ],
    build: () => make((b) => {
      const u = b.chip('7400', 20);
      b.power(u);
      b.wire('sw1', u.p(1), '/S');
      b.wire('sw2', u.p(5), '/R');
      b.wire(u.p(3), u.p(4), 'Q back to gate 2');
      b.wire(u.p(6), u.p(2), 'Q′ back to gate 1');
      b.wire(u.p(3), 'led1', 'Q');
      b.wire(u.p(6), 'led2', 'Q′');
    }),
  },
  {
    id: 'sr-clocked', group: 'Flip-flops', title: 'Clocked SR flip-flop from NAND gates',
    aim: 'Add a clock to the SR latch. S on S1, R on S2, clock on P1. Q on L1, Q′ on L2.',
    theory: '<p>Two more NAND gates stand in front of the latch. While the clock is LOW they both output 1 and the latch holds, whatever S and R do. While it is HIGH, S = 1 sets Q and R = 1 resets it: the inputs are now active-high.</p><p>S = R = 1 is still forbidden. Both outputs go HIGH during the clock, and nobody can say where Q falls when the clock ends. The JK flip-flop removes that case.</p><p>The next state is Q⁺ = S + R′Q, with S · R = 0.</p>',
    steps: [
      'Change S and R while P1 is released. Nothing happens.',
      'Set S = 1, R = 0 and press P1, then S = 0, R = 1 and press P1.',
      'Hold P1 and change S and R. The output follows them at once: this circuit is level-triggered, not edge-triggered.',
      'Hold P1 with S = R = 1 and look at both LEDs. Then compare with the JK circuit.',
    ],
    inputs: [{ name: 'S', sw: 1 }, { name: 'R', sw: 2 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 0, 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'S=0 R=1, clock: reset' },
      { set: { 2: 0 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'S=R=0, clock: holds 0' },
      { set: { 1: 1 }, expect: { Q: 0, 'Q′': 1 }, note: 'S=1 R=0, no clock: holds' },
      { pulse, expect: { Q: 1, 'Q′': 0 }, note: 'clock: set' },
      { set: { 1: 0 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'S=R=0, clock: holds 1' },
      { set: { 2: 1 }, expect: { Q: 1, 'Q′': 0 }, note: 'S=0 R=1, no clock: holds' },
      { pulse, expect: { Q: 0, 'Q′': 1 }, note: 'clock: reset' },
    ],
    build: () => make((b) => {
      const u = b.chip('7400', 20);
      b.power(u);
      b.wire('sw1', u.p(1), 'S');
      b.wire(pulse, u.p(2), 'clock to gate 1');
      b.wire(u.p(2), u.p(4), 'clock to gate 2');
      b.wire('sw2', u.p(5), 'R');
      b.wire(u.p(3), u.p(9), 'gate 1 to the Q gate');
      b.wire(u.p(6), u.p(12), 'gate 2 to the Q′ gate');
      b.wire(u.p(8), u.p(13), 'Q back to gate 4');
      b.wire(u.p(11), u.p(10), 'Q′ back to gate 3');
      b.wire(u.p(8), 'led1', 'Q');
      b.wire(u.p(11), 'led2', 'Q′');
    }),
  },
  {
    id: 'd-ff', group: 'Flip-flops', title: 'D flip-flop (7474)',
    aim: 'Capture D (S1) on the rising edge of the pulser P1. Q on L1, Q′ on L2.',
    theory: '<p>The 7474 copies D to Q only at the instant CLK goes from LOW to HIGH. Changing D at any other time does nothing. /PRE and /CLR are asynchronous and active-low, so they are tied HIGH here.</p><p>The next state is Q⁺ = D. /PRE = 0 sets Q and /CLR = 0 clears it without a clock. Both LOW at once is not allowed.</p>',
    steps: [
      'Set D and press P1. Q changes when you press, not when you release.',
      'Change D several times without a clock. Q holds.',
      'Unlock the board and move the /PRE wire to ground, then back. Q is set without a clock. Do the same with /CLR to clear it.',
    ],
    inputs: [{ name: 'D', sw: 1 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 1 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'D=1, clock' },
      { set: { 1: 0 }, expect: { Q: 1, 'Q′': 0 }, note: 'D changes, no clock: Q holds' },
      { pulse, expect: { Q: 0, 'Q′': 1 }, note: 'clock: Q follows D=0' },
      { set: { 1: 1 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'D=1, clock' },
    ],
    build: () => make((b) => {
      const u = b.chip('7474', 20);
      b.power(u);
      b.wire('sw1', u.p(2), 'D');
      b.wire(pulse, u.p(3), 'CLK from P1');
      b.wire(u.p(4), b.hi(u.col(4), false), '/PRE HIGH');
      b.wire(u.p(1), b.hi(u.col(1), false), '/CLR HIGH');
      b.wire(u.p(5), 'led1', 'Q');
      b.wire(u.p(6), 'led2', 'Q′');
    }),
  },
  {
    id: 'jk-gates', group: 'Flip-flops', title: 'JK flip-flop from NAND gates',
    aim: 'Build a master-slave JK flip-flop from gates only. J on S1, K on S2, clock on P1.',
    theory: '<p>Feeding Q′ back to the J gate and Q to the K gate removes the forbidden input: with J = K = 1 only the gate that would change the state is open, so Q toggles. In a single latch it would toggle again and again while the clock is HIGH. That is the race-around problem.</p><p>Two latches in series cure it. The master listens while the clock is HIGH, the slave copies it when the clock goes LOW, so Q changes once per pulse, when you release P1. Leave J and K alone while P1 is held.</p><p>The next state is Q⁺ = JQ′ + K′Q. Put J = K = 1 in and it becomes Q′: a toggle.</p>',
    steps: [
      'Test the four rows J K = 00, 01, 10 and 11, each with one press of P1.',
      'Press P1 and hold it. Q does not change yet. Release it and Q changes: the slave follows on the falling edge.',
      'With J = K = 1 press P1 eight times and count how often Q goes from 0 to 1. It is four times, half the clock.',
    ],
    inputs: [{ name: 'J', sw: 1 }, { name: 'K', sw: 2 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 0, 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'reset' },
      { set: { 1: 0, 2: 0 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'hold' },
      { set: { 1: 1, 2: 0 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'set' },
      { set: { 1: 0 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'hold 1' },
      { set: { 1: 1, 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'toggle' },
      { pulse, expect: { Q: 1, 'Q′': 0 }, note: 'toggle again' },
    ],
    build: () => make((b) => {
      const t = b.chip('7410', 6), m = b.chip('7400', 24), s = b.chip('7400', 42);
      b.power(t); b.power(m); b.power(s);
      b.wire('sw1', t.p(1), 'J');
      b.wire('sw2', t.p(3), 'K');
      b.wire(pulse, t.p(2), 'clock to the J gate');
      b.wire(t.p(2), t.p(4), 'clock to the K gate');
      b.wire(t.p(4), t.p(9), 'clock to the inverter');
      b.wire(t.p(9), t.p(10), 'tie the inverter inputs');
      b.wire(t.p(10), t.p(11), 'tie the inverter inputs');
      b.wire(t.p(12), m.p(1), 'J gate to the master');
      b.wire(t.p(6), m.p(5), 'K gate to the master');
      b.wire(m.p(3), m.p(4), 'master Q crossed over');
      b.wire(m.p(6), m.p(2), 'master Q′ crossed over');
      b.wire(m.p(3), m.p(9), 'master Q to the slave');
      b.wire(m.p(6), m.p(12), 'master Q′ to the slave');
      b.wire(t.p(8), m.p(10), 'clock′ to the slave');
      b.wire(m.p(10), m.p(13), 'clock′ to the slave');
      b.wire(m.p(8), s.p(1), 'set line of the slave');
      b.wire(m.p(11), s.p(5), 'reset line of the slave');
      b.wire(s.p(3), s.p(4), 'Q crossed over');
      b.wire(s.p(6), s.p(2), 'Q′ crossed over');
      b.wire(s.p(6), t.p(13), 'Q′ back to the J gate');
      b.wire(s.p(3), t.p(5), 'Q back to the K gate');
      b.wire(s.p(3), 'led1', 'Q');
      b.wire(s.p(6), 'led2', 'Q′');
    }),
  },
  {
    id: 'jk-74112', group: 'Flip-flops', title: 'JK flip-flop (74112)',
    aim: 'Verify the 74112. J on S1, K on S2, /PRE on S3, /CLR on S4, clock on P1 (falling edge).',
    theory: '<p>The 74112 holds two JK flip-flops that act on the falling edge of the clock, when you release P1. J=K=0 holds, J sets, K resets and J=K=1 toggles.</p><p>/PRE and /CLR are active-low and do not wait for the clock: /PRE = 0 sets Q at once and /CLR = 0 clears it. Keep both HIGH for normal clocking. Power is on the corner pins, 16 and 8, unlike the 7476.</p><p>The next state is Q⁺ = JQ′ + K′Q. In the lab the slow clock usually comes from a 555 timer: see the 555 timer LED blinker on the Breadboard page.</p>',
    steps: [
      'Set S3 LOW for a moment, then S4. Q is set and cleared without a clock. Keep both HIGH after that.',
      'Test J K = 00, 01, 10 and 11, each with one press of P1. Test 00 twice, once with Q = 0 and once with Q = 1.',
      'Q changes when you release P1, not when you press it: the 74112 works on the falling edge.',
      'Unlock the board, swap P1 for the CLK pad, set J = K = 1 and press Run. Q blinks at half the clock frequency.',
    ],
    inputs: [{ name: 'J', sw: 1 }, { name: 'K', sw: 2 }, { name: '/PRE', sw: 3 }, { name: '/CLR', sw: 4 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 0, 2: 0, 3: 0, 4: 1 }, expect: { Q: 1, 'Q′': 0 }, note: '/PRE LOW: set, no clock' },
      { set: { 3: 1, 4: 0 }, expect: { Q: 0, 'Q′': 1 }, note: '/CLR LOW: cleared, no clock' },
      { set: { 4: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'J=K=0, clock: hold' },
      { set: { 1: 1 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'J=1 K=0, clock: set' },
      { set: { 1: 0 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'J=K=0, clock: hold 1' },
      { set: { 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'J=0 K=1, clock: reset' },
      { set: { 1: 1 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'J=K=1, clock: toggle' },
      { pulse, expect: { Q: 0, 'Q′': 1 }, note: 'clock: toggle again' },
    ],
    build: () => make((b) => {
      const u = b.chip('74112', 24);
      b.power(u);
      b.wire('sw1', u.p(3), 'J');
      b.wire('sw2', u.p(2), 'K');
      b.wire('sw3', u.p(4), '/PRE');
      b.wire('sw4', u.p(15), '/CLR');
      b.wire(pulse, u.p(1), 'CLK from P1');
      b.wire(u.p(5), 'led1', 'Q');
      b.wire(u.p(6), 'led2', 'Q′');
    }),
  },
  {
    id: 'jk-convert', group: 'Flip-flops', title: 'JK as a D and a T flip-flop (74112 + 7404)',
    aim: 'Turn one half of a 74112 into a D flip-flop (D on S1, Q on L1) and the other half into a T flip-flop (T on S2, Q on L2).',
    theory: '<p>For a D flip-flop, J = D and K = D′ from an inverter: only set and reset are left, so Q takes the value of D. For a T flip-flop, J and K are tied together: T = 0 holds and T = 1 toggles.</p><p>Both halves share the clock on P1 and change on its falling edge. With T = 1 the output runs at half the clock frequency, which is how a counter starts.</p><p>Start from Q⁺ = JQ′ + K′Q. With J = D and K = D′ it becomes DQ′ + DQ = D. With J = K = T it becomes TQ′ + T′Q = T ⊕ Q.</p>',
    steps: [
      'Set D to 1 and to 0 and press P1 each time. L1 copies D when you release the pulser.',
      'Set T = 0 and press P1 twice. L2 holds. Set T = 1 and press P1 four times. L2 toggles each time.',
      'Write both truth tables with the columns input, Q before, Q after, and check them against the two equations.',
    ],
    inputs: [{ name: 'D', sw: 1 }, { name: 'T', sw: 2 }],
    outputs: [{ name: 'Q of D', pad: 'led1' }, { name: 'Q of T', pad: 'led2' }],
    script: [
      { set: { 1: 1, 2: 0 }, expect: { 'Q of D': 0, 'Q of T': 0 }, note: 'D=1 T=0, no clock' },
      { pulse, expect: { 'Q of D': 1, 'Q of T': 0 }, note: 'clock: D stored, T holds' },
      { set: { 1: 0, 2: 1 }, pulse, expect: { 'Q of D': 0, 'Q of T': 1 }, note: 'D=0 T=1, clock' },
      { set: { 1: 1 }, pulse, expect: { 'Q of D': 1, 'Q of T': 0 }, note: 'D=1 T=1, clock' },
      { set: { 2: 0 }, pulse, expect: { 'Q of D': 1, 'Q of T': 0 }, note: 'D=1 T=0, clock' },
      { set: { 1: 0, 2: 1 }, pulse, expect: { 'Q of D': 0, 'Q of T': 1 }, note: 'D=0 T=1, clock' },
      { set: { 2: 0 }, pulse, expect: { 'Q of D': 0, 'Q of T': 1 }, note: 'D=0 T=0, clock: both hold' },
    ],
    build: () => make((b) => {
      const n = b.chip('7404', 10), u = b.chip('74112', 32);
      b.power(n); b.power(u);
      b.wire('sw1', n.p(1), 'D to the inverter');
      b.wire(n.p(1), u.p(3), 'J1 = D');
      b.wire(n.p(2), u.p(2), 'K1 = D′');
      b.wire('sw2', u.p(11), 'J2 = T');
      b.wire(u.p(11), u.p(12), 'K2 = T');
      b.wire(pulse, u.p(1), 'clock 1 from P1');
      b.wire(u.p(1), u.p(13), 'clock 2');
      for (const [p, t] of [[4, '/PRE1'], [15, '/CLR1'], [10, '/PRE2'], [14, '/CLR2']]) b.wire(u.p(p), b.hi(u.col(p), u.top(p)), t + ' HIGH');
      b.wire(u.p(5), 'led1', 'Q1, the D flip-flop');
      b.wire(u.p(9), 'led2', 'Q2, the T flip-flop');
    }),
  },
  {
    id: 'jk-ff', group: 'Flip-flops', title: 'JK flip-flop (7476)',
    aim: 'Verify hold, set, reset and toggle. J on S1, K on S2, clock on P1 (falling edge).',
    theory: '<p>J=K=0 holds, J=1 K=0 sets, J=0 K=1 resets, and J=K=1 toggles on every clock. The 7476 acts on the falling edge, so the output changes when you release the pulser. Its power pins are in the middle: VCC is pin 5 and GND is pin 13.</p>',
    inputs: [{ name: 'J', sw: 1 }, { name: 'K', sw: 2 }],
    outputs: [{ name: 'Q', pad: 'led1' }, { name: 'Q′', pad: 'led2' }],
    script: [
      { set: { 1: 0, 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'reset' },
      { set: { 1: 0, 2: 0 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'hold' },
      { set: { 1: 1, 2: 0 }, pulse, expect: { Q: 1, 'Q′': 0 }, note: 'set' },
      { set: { 1: 1, 2: 1 }, pulse, expect: { Q: 0, 'Q′': 1 }, note: 'toggle' },
      { pulse, expect: { Q: 1, 'Q′': 0 }, note: 'toggle again' },
    ],
    build: () => make((b) => {
      const u = b.chip('7476', 20);
      b.power(u);
      b.wire('sw1', u.p(4), 'J');
      b.wire('sw2', u.p(16), 'K');
      b.wire(pulse, u.p(1), 'CLK from P1');
      b.wire(u.p(2), b.hi(u.col(2), false), '/PRE HIGH');
      b.wire(u.p(3), b.hi(u.col(3), false), '/CLR HIGH');
      b.wire(u.p(15), 'led1', 'Q');
      b.wire(u.p(14), 'led2', 'Q′');
    }),
  },
  {
    id: 'counter-7493', group: 'Counters & registers', title: 'Mod-16 ripple counter (7493)',
    aim: 'Count clock pulses from P1 in binary on L1–L4. S1 HIGH resets the count.',
    theory: '<p>The 7493 is a ÷2 stage and a ÷8 stage. Feeding QA into CKB chains them into a 4-bit ripple counter. Both R0 pins must be HIGH to reset. Swap P1 for the CLK pad to watch it run on its own.</p>',
    inputs: [{ name: 'Reset', sw: 1 }],
    outputs: [{ name: 'QA', pad: 'led1' }, { name: 'QB', pad: 'led2' }, { name: 'QC', pad: 'led3' }, { name: 'QD', pad: 'led4' }],
    script: [
      { set: { 1: 1 }, expect: { QA: 0, QB: 0, QC: 0, QD: 0 }, note: 'reset' },
      { set: { 1: 0 }, expect: { QA: 0, QB: 0, QC: 0, QD: 0 }, note: 'release reset' },
      ...Array.from({ length: 17 }, (_, k) => {
        const n = (k + 1) % 16;
        return { pulse, expect: { QA: n & 1, QB: n >> 1 & 1, QC: n >> 2 & 1, QD: n >> 3 & 1 }, note: `pulse ${k + 1} → ${n}` };
      }),
    ],
    build: () => make((b) => {
      const u = b.chip('7493', 22);
      b.power(u);
      b.wire(pulse, u.p(14), 'clock into CKA');
      b.wire(u.p(12), u.p(1), 'QA into CKB');
      b.wire('sw1', u.p(2), 'reset R0(1)');
      b.wire(u.p(2), u.p(3), 'R0(1) to R0(2)');
      b.wire(u.p(12), 'led1', 'QA');
      b.wire(u.p(9), 'led2', 'QB');
      b.wire(u.p(8), 'led3', 'QC');
      b.wire(u.p(11), 'led4', 'QD');
    }),
  },
  {
    id: 'decade-7seg', group: 'Counters & registers', title: 'Decade counter on a display (7490 + 7447)',
    aim: 'Count 0–9 on the 7-segment display with every P1 pulse. S1 HIGH resets.',
    theory: '<p>The 7490 in BCD mode (QA fed back into CKB) counts 0 to 9 and wraps. Its four outputs drive a 7447, which drives the common-anode display. This is the classic counter lab.</p>',
    segMode: 'ca',
    inputs: [{ name: 'Reset', sw: 1 }],
    outputs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(s => ({ name: s, pad: 'seg' + s })),
    script: [
      { set: { 1: 1 }, expect: seg7(0), note: 'reset shows 0' },
      { set: { 1: 0 }, expect: seg7(0), note: 'release reset' },
      ...Array.from({ length: 11 }, (_, k) => ({ pulse, expect: seg7((k + 1) % 10), note: `pulse ${k + 1} shows ${(k + 1) % 10}` })),
    ],
    build: () => make((b) => {
      const c = b.chip('7490', 8), d = b.chip('7447', 34);
      b.power(c); b.power(d);
      b.wire(pulse, c.p(14), 'clock into CKA');
      b.wire(c.p(12), c.p(1), 'QA into CKB');
      b.wire('sw1', c.p(2), 'reset R0(1)');
      b.wire(c.p(2), c.p(3), 'R0(1) to R0(2)');
      b.wire(c.p(6), b.lo(c.col(6), true), 'R9(1) LOW');
      b.wire(c.p(7), b.lo(c.col(7), true), 'R9(2) LOW');
      b.wire(c.p(12), d.p(7), 'QA to A');
      b.wire(c.p(9), d.p(1), 'QB to B');
      b.wire(c.p(8), d.p(2), 'QC to C');
      b.wire(c.p(11), d.p(6), 'QD to D');
      b.wire(d.p(3), b.hi(d.col(3), false), '/LT HIGH');
      b.wire(d.p(4), b.hi(d.col(4), false), '/BI HIGH');
      b.wire(d.p(5), b.hi(d.col(5), false), '/RBI HIGH');
      [['a', 13], ['b', 12], ['c', 11], ['d', 10], ['e', 9], ['f', 15], ['g', 14]].forEach(([s, p]) => b.wire(d.p(p), 'seg' + s, 'segment ' + s));
    }),
  },
  {
    id: 'mod-n-74293', group: 'Counters & registers', title: 'Mod-6 ripple counter on a display (74293 + 7447)',
    aim: 'Shorten a 74293 to count 0–5 and show the count on the 7-segment display. Clock on P1.',
    theory: '<p>QA into CKB makes the 74293 a 4-bit ripple counter. It clears itself while both R0 pins are HIGH, so connect them to the outputs that are 1 in the number where counting must stop. Here that is 6 = 0110, so R0(1) = QB and R0(2) = QC. State 6 lasts a few nanoseconds and the display goes from 5 to 0.</p><p>For mod-10 use QB and QD (1010), for mod-12 QC and QD (1100). A number with three ones needs an AND gate in front of R0. The 7447 shows only 0 to 9 as digits.</p>',
    steps: [
      'Press P1 and write down the digit after each pulse. After 5 comes 0.',
      'Unlock the board and make it mod-10: R0(1) to QB and R0(2) to QD. Now it counts 0 to 9.',
      'Work out the two R0 wires for mod-9 before you try it: 9 = 1001, so QA and QD.',
      'Swap P1 for the CLK pad and press Run.',
    ],
    segMode: 'ca',
    inputs: [],
    outputs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(s => ({ name: s, pad: 'seg' + s })),
    script: Array.from({ length: 9 }, (_, k) => ({ ...(k ? { pulse } : {}), expect: seg7(k % 6), note: k ? `pulse ${k} shows ${k % 6}` : 'power-up shows 0' })),
    build: () => make((b) => {
      const c = b.chip('74293', 8), d = b.chip('7447', 34);
      b.power(c); b.power(d);
      b.wire(pulse, c.p(10), 'clock into CKA');
      b.wire(c.p(9), c.p(11), 'QA into CKB');
      b.wire(c.p(5), c.p(12), 'QB to R0(1)');
      b.wire(c.p(4), c.p(13), 'QC to R0(2)');
      b.wire(c.p(9), d.p(7), 'QA to A');
      b.wire(c.p(5), d.p(1), 'QB to B');
      b.wire(c.p(4), d.p(2), 'QC to C');
      b.wire(c.p(8), d.p(6), 'QD to D');
      b.wire(d.p(3), b.hi(d.col(3), false), '/LT HIGH');
      b.wire(d.p(4), b.hi(d.col(4), false), '/BI HIGH');
      b.wire(d.p(5), b.hi(d.col(5), false), '/RBI HIGH');
      [['a', 13], ['b', 12], ['c', 11], ['d', 10], ['e', 9], ['f', 15], ['g', 14]].forEach(([s, p]) => b.wire(d.p(p), 'seg' + s, 'segment ' + s));
    }),
  },
  ...['ring', 'johnson'].map((kind) => {
    const ring = kind === 'ring';
    // the sequence on Q1 Q2 Q3 Q4 after k pulses
    const state = (k) => [0, 1, 2, 3].map(i => (ring ? +(k % 4 === i) : +((k - i + 7) % 8 < 4)));
    const out = (k) => Object.fromEntries(state(k).map((v, i) => ['Q' + (i + 1), v]));
    return {
      id: kind + '-7474', group: 'Counters & registers', title: ring ? 'Ring counter (two 7474)' : 'Johnson counter (two 7474)',
      aim: ring ? 'Send a single 1 round four D flip-flops. S1 LOW loads 1000, P1 clocks, Q1–Q4 on L1–L4.' : 'Feed the inverted last output back to the first of four D flip-flops. S1 LOW clears, P1 clocks, Q1–Q4 on L1–L4.',
      theory: ring
        ? '<p>Each Q feeds the next D, and the last Q feeds the first D, so the pattern moves one place on every clock. With one 1 inside, four flip-flops give four states: a mod-4 counter that needs no decoder.</p><p>It has to be started. S1 LOW presets the first flip-flop and clears the others. Without that it could power up as 0000 and stay there for ever. For mod-N use N flip-flops.</p><p>In symbols: D1 = Q4 and each other D takes the Q before it. N flip-flops give N states out of a possible 2ᴺ, so many states are unused.</p>'
        : '<p>This is a ring counter with one change: the last Q′, not Q, goes back to the first D. The register fills with ones from the left and then with zeros, so four flip-flops give eight states: mod-2N.</p><p>Neighbouring states differ in one bit only, so each state can be decoded with a 2-input AND gate without glitches. S1 LOW clears the counter at the start.</p><p>In symbols: D1 = Q4′ and each other D takes the Q before it.</p>',
      steps: ring ? [
        'Set S1 LOW, then HIGH, with P1 released. This loads 1000. Count only with S1 HIGH.',
        'Press P1 and write down Q1–Q4 after each pulse. After four pulses the pattern is back.',
        'Unlock the board and swap P1 for the CLK pad. Each LED is on for one clock in four.',
      ] : [
        'Set S1 LOW, then HIGH, with P1 released. This loads 0000. Count only with S1 HIGH.',
        'Press P1 and write down Q1–Q4 after each pulse. After eight pulses the pattern is back.',
        'Unlock the board and make it mod-6 with three flip-flops: move the feedback wire from Q4′ to Q3′ and read only L1–L3.',
        'Compare with the ring counter: twice as many states from the same chips, but each state needs a gate to decode it.',
      ],
      inputs: [{ name: ring ? '/Load' : '/Clear', sw: 1 }],
      outputs: [1, 2, 3, 4].map(i => ({ name: 'Q' + i, pad: 'led' + i })),
      script: [
        { set: { 1: 0 }, expect: out(0), note: ring ? 'S1 LOW loads 1000' : 'S1 LOW clears' },
        { set: { 1: 1 }, expect: out(0), note: 'S1 HIGH, ready to count' },
        ...Array.from({ length: ring ? 7 : 12 }, (_, k) => ({ pulse, expect: out(k + 1), note: `pulse ${k + 1}: ${state(k + 1).join('')}` })),
        { set: { 1: 0 }, expect: out(0), note: 'S1 LOW again: back to the start' },
      ],
      build: () => make((b) => {
        const u = b.chip('7474', 12), w = b.chip('7474', 34);
        b.power(u); b.power(w);
        // each flip-flop: D, CLK, /PRE, /CLR, Q
        const ff = [[u, 2, 3, 4, 1, 5], [u, 12, 11, 10, 13, 9], [w, 2, 3, 4, 1, 5], [w, 12, 11, 10, 13, 9]];
        b.wire(pulse, u.p(3), 'clock');
        b.wire(u.p(3), u.p(11), 'clock 2');
        b.wire(u.p(11), w.p(3), 'clock 3');
        b.wire(w.p(3), w.p(11), 'clock 4');
        for (let i = 1; i < 4; i++) b.wire(ff[i - 1][0].p(ff[i - 1][5]), ff[i][0].p(ff[i][1]), `Q${i} to D${i + 1}`);
        b.wire(ring ? w.p(9) : w.p(8), u.p(2), ring ? 'Q4 back to D1' : 'Q4′ back to D1');
        const start = ff.map(([c, , , pre, clr], i) => (ring && i === 0 ? [c, pre, clr, '/PRE'] : [c, clr, pre, '/CLR']));
        start.forEach(([c, pin, idle, name], i) => {
          if (i === 0) b.wire('sw1', c.p(pin), `${name}1 from S1`);
          else b.wire(start[i - 1][0].p(start[i - 1][1]), c.p(pin), `${name}${i + 1} from S1`);
          b.wire(c.p(idle), b.hi(c.col(idle), c.top(idle)), `${name === '/PRE' ? '/CLR' : '/PRE'}${i + 1} HIGH`);
        });
        ff.forEach(([c, , , , , q], i) => b.wire(c.p(q), 'led' + (i + 1), 'Q' + (i + 1)));
      }),
    };
  }),
  {
    id: 'mod10-74161', group: 'Counters & registers', title: 'Mod-10 counter (74161 + NAND reset)',
    aim: 'Turn a 4-bit synchronous counter into a decade counter by clearing it at 1010.',
    theory: '<p>When the count reaches 10 (QD = QB = 1) the NAND output falls, which drives the asynchronous /CLR and snaps the count back to 0. State 10 lives for only a few nanoseconds, so you never see it on the LEDs.</p>',
    inputs: [],
    outputs: [{ name: 'QA', pad: 'led1' }, { name: 'QB', pad: 'led2' }, { name: 'QC', pad: 'led3' }, { name: 'QD', pad: 'led4' }],
    script: Array.from({ length: 12 }, (_, k) => {
      const n = (k + 1) % 10;
      return { pulse, expect: { QA: n & 1, QB: n >> 1 & 1, QC: n >> 2 & 1, QD: n >> 3 & 1 }, note: `pulse ${k + 1} → ${n}` };
    }),
    build: () => make((b) => {
      const c = b.chip('74161', 12), n = b.chip('7400', 36);
      b.power(c); b.power(n);
      b.wire(pulse, c.p(2), 'clock');
      b.wire(c.p(7), b.hi(c.col(7), false), 'ENP HIGH');
      b.wire(c.p(10), b.hi(c.col(10), true), 'ENT HIGH');
      b.wire(c.p(9), b.hi(c.col(9), true), '/LOAD HIGH');
      b.wire(c.p(13), n.p(1), 'QB to NAND');
      b.wire(c.p(11), n.p(2), 'QD to NAND');
      b.wire(n.p(3), c.p(1), 'NAND to /CLR');
      b.wire(c.p(14), 'led1', 'QA');
      b.wire(c.p(13), 'led2', 'QB');
      b.wire(c.p(12), 'led3', 'QC');
      b.wire(c.p(11), 'led4', 'QD');
    }),
  },
  {
    id: 'shift-74194', group: 'Counters & registers', title: 'Universal shift register (74194)',
    aim: 'Load, shift right and shift left. Mode S0/S1 on S1/S2, serial-right data on S3, parallel data on S5–S8.',
    theory: '<p>S1 S0 = 00 holds, 01 shifts right (data enters at QA), 10 shifts left (data enters at QD) and 11 loads A–D in parallel, all on the rising clock edge. /CLR is tied HIGH.</p>',
    inputs: [{ name: 'S0', sw: 1 }, { name: 'S1', sw: 2 }, { name: 'SR', sw: 3 }, { name: 'SL', sw: 4 }],
    outputs: [{ name: 'QA', pad: 'led1' }, { name: 'QB', pad: 'led2' }, { name: 'QC', pad: 'led3' }, { name: 'QD', pad: 'led4' }],
    script: [
      { set: { 1: 1, 2: 1, 5: 1, 6: 0, 7: 1, 8: 0 }, pulse, expect: { QA: 1, QB: 0, QC: 1, QD: 0 }, note: 'parallel load 1010' },
      { set: { 1: 1, 2: 0, 3: 0 }, pulse, expect: { QA: 0, QB: 1, QC: 0, QD: 1 }, note: 'shift right, SR=0' },
      { set: { 3: 1 }, pulse, expect: { QA: 1, QB: 0, QC: 1, QD: 0 }, note: 'shift right, SR=1' },
      { set: { 1: 0, 2: 1, 4: 1 }, pulse, expect: { QA: 0, QB: 1, QC: 0, QD: 1 }, note: 'shift left, SL=1' },
      { set: { 1: 0, 2: 0 }, pulse, expect: { QA: 0, QB: 1, QC: 0, QD: 1 }, note: 'hold' },
    ],
    build: () => make((b) => {
      const u = b.chip('74194', 26);
      b.power(u);
      b.wire('sw1', u.p(9), 'S0');
      b.wire('sw2', u.p(10), 'S1');
      b.wire('sw3', u.p(2), 'serial right in');
      b.wire('sw4', u.p(7), 'serial left in');
      [3, 4, 5, 6].forEach((p, i) => b.wire('sw' + (i + 5), u.p(p), 'parallel ' + 'ABCD'[i]));
      b.wire(pulse, u.p(11), 'clock');
      b.wire(u.p(1), b.hi(u.col(1), false), '/CLR HIGH');
      [15, 14, 13, 12].forEach((p, i) => b.wire(u.p(p), 'led' + (i + 1), 'Q' + 'ABCD'[i]));
    }),
  },
];


const extra = [
  {
    id: 'chaser-4017', group: 'Counters & registers', title: 'LED chaser (CD4017)',
    aim: 'Light one LED at a time in sequence with a CD4017 decade counter.',
    theory: '<p>The 4017 counts clock pulses and drives exactly one of its ten outputs HIGH: Q0, then Q1, and so on, wrapping after Q9. It is the chip behind running-light displays. RST and INH (clock inhibit) must be held LOW for it to count. Here Q0–Q7 drive L1–L8; swap P1 for the CLK pad to make the lights run on their own.</p>',
    inputs: [],
    outputs: Array.from({ length: 8 }, (_, i) => ({ name: 'Q' + i, pad: 'led' + (i + 1) })),
    script: Array.from({ length: 12 }, (_, k) => {
      const n = k % 10;
      return { ...(k ? { pulse } : {}), expect: Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['Q' + i, +(i === n)])), note: k ? `pulse ${k}: Q${n} high` : 'after power-up: Q0 high' };
    }),
    build: () => make((b) => {
      const u = b.chip('4017', 26);
      b.power(u);
      b.wire(pulse, u.p(14), 'clock');
      b.wire(u.p(15), b.lo(u.col(15), true), 'RST LOW');
      b.wire(u.p(13), b.lo(u.col(13), true), 'INH LOW');
      [3, 2, 4, 7, 10, 1, 5, 6].forEach((p, i) => b.wire(u.p(p), 'led' + (i + 1), 'Q' + i));
    }),
  },
];

export const EXPERIMENTS = [...basic, ...kmap, ...universal, ...arithmetic, ...msi, ...sequential, ...extra];
export const EXP_GROUPS = [...new Set(EXPERIMENTS.map(e => e.group))];
