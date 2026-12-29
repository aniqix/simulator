# Simulator

A free virtual breadboard for electrical and electronic engineering students. Build and test any digital or analog circuit with real chips, parts and bench instruments. The most common lab experiments are included as ready-made examples.

> **Based on the original [Benchnote / Hardware-Simulator](https://github.com/abeeryaseer24/Hardware-Simulator) by [Talha Yaseer Abeer](https://github.com/abeeryaseer24).** The simulation code and experiments are the original author's work, used under the MIT License. This copy has a new interface (Material Design 3) and is maintained by [aniqix](https://github.com/aniqix), who is extending it for university EEE courses.

**Live site (this copy):** https://simulator.aniqix.workers.dev

**Original live site:** https://abeeryaseer24.github.io/Hardware-Simulator/

## Sections

| Section | What it does |
|---|---|
| **Home** | The page the site opens on: pick Electronics, Digital or Theory. |
| **Breadboard** | Analog parts and logic chips on one board, with a DC supply (±12 V, two variable outputs), function generator, multimeter (DC volts, true-RMS AC volts, resistance, continuity), two DC ammeters, a moving-iron AC voltmeter and AC ammeter, a two-channel oscilloscope (trigger, automatic measurements, X-Y, FFT), switches, constant-current source and potentiometer. An **Analyse** tab draws a live schematic of your board, a Bode plot and part curves. 52 common experiments included as ready-made examples. |
| **Digital** | A free digital breadboard: 33 real 74xx chips, switches, LEDs, 7-segment display, clock, pulsers and logic probe. 44 common experiments included as ready-made examples. |
| **FPGA board** (under Digital) | A Terasic DE2-115 drawn part by part. It runs your own Verilog at the real 50 MHz: 18 switches, 4 keys, 27 LEDs, 8 digits, the 16x2 LCD, power and RUN/PROG work; the other ports are drawn and say that they are not simulated. |
| **Schematic** | A free-form schematic sandbox. |
| **Tools** | Resistor and capacitor codes, LED resistor, Ohm's law and dividers, RC/RLC, op-amp gain, 555 timer, number bases and codes, and the **K-map solver** (K-map, truth table, Boolean expression, minterm and maxterm input). **PSpice netlist** runs the text of a `.cir` file in the browser: `.OP`, `.DC` (nested too), `.AC`, `.TRAN`, `.STEP`, `.TF`, `.IC`, subcircuits, parameters and model cards, with Probe-style traces such as `VDB(2)`, `IC(Q1)` or `V(2)/V(1)`, zoom, measurements, output tables and CSV. Mistakes are explained with their line number. |
| **Theory** | **Topics** with a filter by semester and course (28 pages with sliders and live formulas, for analog and digital electronics, solid state physics, transformers, signals and systems, and differential equations), breadboard basics with a pinout library (inputs and outputs listed for every chip), a printable revision sheet, and the transformer and DC machines pages. Transformer: interactive anatomy, theory and equivalent circuit, wiring diagrams for the open-circuit, short-circuit and polarity tests (full diagram with tap-to-trace, step-by-step build, and a wire-it-yourself check), a results calculator, viva questions and a printable revision sheet. DC machines: DC machine anatomy, the 3-point starter, shunt-motor speed control and Swinburne's test, and the shunt generator's open-circuit characteristic and load test, with a speed-control explorer, a voltage build-up (critical resistance) explorer and an efficiency calculator. |

## Ready-made examples

The free breadboard is the main tool. On top of it, common lab experiments come pre-built. Each example has:

1. **Overview** – aim, theory, a step-by-step procedure, circuit diagram or truth table, components and expected results. Most breadboard examples also list the theory values to compare your readings with.
2. **Reference build** – the circuit wired on the breadboard and running. Step through the build one part or wire at a time.
3. **Practice** – an empty breadboard, with the reference one click away. Build it yourself, then press **Check**:
   - digital circuits are tested against every row of the truth table (or the clocked sequence);
   - analog circuits are compared with the reference part by part (voltage across and current through each component).

Progress is saved in the browser, and finished experiments are ticked in the list.

Every example also has **Find the fault** (one hidden mistake to track down and fix), and both boards offer **Lab exam practice** (a random task with a timer, graded on submit). Analog experiments that vary a source have an observation table with a built-in graph.

### Bench instruments and analysis (Breadboard)

- **Multimeter selector:** V⎓, V~ (true RMS of the AC part, like a bench DMM), Ω and continuity (beeps below 50 Ω). Resistance is measured with the meter's own 1 V test source behind 10 kΩ, so it reads true only with the power off.
- **AC voltmeter and AC ammeter:** moving-iron pointer meters on the bottom row of the trainer, with three ranges each. They read the true RMS of the whole signal (AC and DC together) over whole cycles, the scale is crowded near zero as on the real instrument, and the needle hits the stop with "OVER" when the range is too small.
- **Realistic mode** (off by default): ±5 % resistors, ±10 % ceramic and ±20 % electrolytic capacitors, meter accuracy and a little noise, a 10 MΩ multimeter input and a voltmeter that draws current, and parts that burn out when overloaded for a while (LEDs, resistors, reversed electrolytics).
- **Scope:** edge trigger on CH1 or CH2 (rising or falling, level or automatic 50 %), timebase and V/div, measurements (Vpp, RMS, mean, frequency, duty cycle, 10–90 % rise time), X-Y mode and an FFT.
- **Analyse tab:** a schematic drawn live from the breadboard with every net named and a netlist; a **Bode plot** of the board (small-signal AC analysis at the DC operating point, CH2 against CH1 or the generator, with the −3 dB points); and a **curve tracer** for resistors, diodes, LEDs, Zeners, BJTs and the MOSFET using the same part models as the board.
- **Find the fault** can also hide a part that is open inside, which only the meters (Ω with the power off) reveal.

### FPGA board

- **Program** builds the files in the editor and puts them on the board. Ports connect by their DE2-115 names (`CLOCK_50`, `SW`, `KEY`, `LEDR`, `LEDG`, `HEX0` to `HEX7`, `LCD_DATA` and so on), so there is no pin assignment. Pick a part to see its pin number.
- **Language:** the synthesizable part of Verilog-2001, plus common SystemVerilog in `.sv` files (`logic`, `always_ff`, `always_comb`, `enum`, `typedef`). Anything else stops with a message and its line, never with a silent wrong result.
- **Warnings** for latches, undriven signals, several drivers, missing signals in a sensitivity list, cut-off bits and loops without a clock.
- **Power and SW19:** a design programmed at RUN is lost with the power. At PROG it goes into the flash chip and starts at the next power-on, as on the board.
- **RS-232:** a design with `UART_TXD` or `UART_RXD` opens a terminal under the board, 8N1 without flow control at 9600 to 115200 baud. Every bit is read and sent at its exact clock, so a wrong bit length gives wrong characters, as on a real cable. Each key goes out at once, and only what the board sends is shown. A byte without a character shows as its hex value.
- **VGA:** a design with the VGA pins opens a monitor in the place of the board, with the switches and keys under it. The monitor knows only the signal: it measures the lines and frames and locks to 640 x 480 at 60 Hz, or to 800 x 600 at 72 or 75 Hz. With wrong timing it says "Out of range" and what it measured, and a missing clock, a missing sync pulse or `VGA_BLANK_N` at 0 is named.
- **Pause** and **Step** run one clock at a time. A device that cannot keep up runs slower and shows the real speed.
- **Simulate** runs a testbench, a module without ports, and draws every signal as a wave, with x and z. Pick a time to read all values, pick a second one to measure, and save the view as a picture. The `$display` output is shown below. A testbench may use delays, events, tasks, `fork`, `$monitor`, `$random` and `$readmemh`; writing files, `force` and `specify` are not supported and say so.
- **Exercises:** 16 small problems, from gates to state machines, each with a hidden testbench. **Check** runs your module beside the right values, tells the first wrong case and moves the waves to it. The ports are pins of the board, so the same code runs there after **Program**. Your answers and the ticks stay in the browser.
- The board's engine is in `js/fpga` (`lex`, `parse`, `design`, `flow`, `compile`), the testbench simulator in `sim`, and both run in web workers. Their results were compared with Icarus Verilog on random expressions, 24 small designs and several testbenches; the designs, two testbenches and their values are in `tests/fixtures`. So are one right and one wrong answer to each exercise.
- An independent simulation for learning, not made, approved or supported by Terasic, Altera or Intel.

### Projects and help

- **Projects** (both benches and the FPGA board): save the board or design under a name with a small picture, open, rename, duplicate or delete it, and export or import a `.simulator.json` file to move it between devices. Projects are kept in the browser.
- **?** opens a short guide to gestures, shortcuts and instruments.
- The original 60-second first-build tutorial is switched off (`tour` in `js/shared/features.js`).

### Parts

Resistors, capacitors (ceramic and electrolytic), inductors, 1N4007, LEDs, Zeners, BC547/BC557, BD139, IRF540, µA741, LM358, NE555, LM7805, batteries, a centre-tap mains transformer, and 33 logic chips from the 7400 series plus the CD4017.

### Analog experiments

Ohm's law · series and parallel resistors · voltage divider · KVL and KCL · superposition · Thevenin · Norton · maximum power transfer · RC charging and discharging · RC with a pulse input · RC low-pass, high-pass, band-pass and band-stop filters · series RLC · diode characteristic · Zener characteristic · half-wave, centre-tap and bridge rectifiers · series, shunt and biased clippers · clampers · Zener regulator · 7805 regulator · DC adapter · LED · BJT switch · BJT characteristics in common emitter, common base and common collector · common-emitter amplifier · tuned amplifier · 741 inverting, non-inverting, follower, summing, comparator and integrator · Wheatstone bridge · 555 blinker · MOSFET switch · LM358 comparator · OR, AND and NOT gates from diodes and transistors · 3-bit weighted-resistor DAC · 3-bit flash ADC

### Digital experiments

Basic gates · Boolean function from a K-map · NAND and NOR universality · half and full adder · half subtractor · 7483 adder · BCD adder · 7485 comparator, 4 and 8 bits · 74153 MUX · 3 and 4-variable functions with 74151 · 16-to-1 MUX · parallel-to-serial converter · 74138 decoder · 74155 demux · 74148 and 74147 encoders · 7447 BCD to 7-segment · SR latch · clocked SR and JK flip-flops from NAND gates · 7474 D flip-flop · 7476 and 74112 JK flip-flops · JK as D and T · 7493 counter · 7490 + 7447 decade counter · 74293 mod-6 counter · ring and Johnson counters · 74161 mod-10 counter · 74194 shift register · CD4017 LED chaser

## Adding a hardware experiment

Write a module like `js/hardware/transformer.js` (id, title, group, aim and a list of sections) and add it to `js/hardware/registry.js`. Wiring diagrams are plain data (parts placed on a canvas, wires between named terminals) drawn by `js/hardware/wiring.js`, so a new experiment needs no new drawing code.

## Share and offline

- **Share:** the Share button on any breadboard or on the FPGA board makes a link that carries the whole circuit or design (packed into the part after `#`). Your friend opens it and gets the same board. Nothing is uploaded.
- **Offline:** after the first visit the app is stored on the device and works with no internet. On a phone it can be added to the home screen like an app.

## How the simulation works

- **Digital:** the breadboard is reduced to electrical nodes; chips are evaluated until the circuit settles, with detection of output conflicts, floating inputs, unpowered or reversed chips, and oscillation.
- **Analog:** modified nodal analysis with Newton–Raphson iteration, integrated with TR-BDF2 in steps that adapt to the circuit. Diodes and Zeners use the PSpice diode equations (recombination, high injection, breakdown, series resistance, stored charge), transistors the Gummel–Poon model, op-amps a 1 MHz gain-bandwidth product and a 0.5 V/µs slew rate. Every circuit starts from its DC operating point.
- **AC analysis (Bode plot):** every part is linearised at the operating point and a complex MNA system is solved at each frequency. It uses the same part models as the time-domain simulation.
- **K-map:** Quine–McCluskey plus an exact minimum cover.

Plain HTML, CSS and JavaScript modules. No build step, no dependencies.

## Run locally

```bash
python -m http.server 8000
```

Open http://localhost:8000.

## Tests

Regression tests live in `tests/` and are for development only (they are not part of the site and are not deployed). They use Playwright with the Chrome already installed on the machine.

```bash
cd tests
npm install
npm test
```

They cover every page loading cleanly, the K-map solver, the analog solver and saving, the digital board, the Hardware Lab pages and wiring quiz, phone scrolling over the board, the AC meters, ohms, overload and burn-out, the live schematic, the Bode plot and curve tracer against textbook values, the scope's measurements, trigger and FFT, projects, file export and import, help, and the move of boards and links from the old pages. The tutorial tests are skipped while the tutorial is off.

## Rolling back

The version before the December 2026 refinements is kept as the tag `baseline-pre-refinement` (and the branch `backup/pre-refinement`). To return to it:

```bash
git checkout main
git revert --no-edit baseline-pre-refinement..HEAD
git push
```

This keeps the history and leaves saved boards in the browser untouched. Single changes can also be undone one at a time:

- **Phone scrolling over the board:** set `ENABLED = false` in `js/shared/touchgate.js`.
- **Transformer and DC machines pages:** remove their entry from `NAV` in `js/shared/site.js`.

### The December 2026 instrument and project additions

Each one ends at a tag, in this order: `baseline-pre-phase2` (before any of them), `feature-ac-meters`, `feature-live-schematic`, `feature-analysis-tools`, `feature-projects-help`. To go back to any of those points, revert everything after it:

```bash
git revert --no-edit feature-analysis-tools..HEAD   # example: drop projects, help and the tutorial
git push
```

Several of them can also be switched off without touching other code, in `js/shared/features.js`: `analyse` (the Analyse tab), `projects`, `help`, `tour` (the first-build tutorial) and `realistic` (the Realistic button). Saved boards and projects stay in the browser either way.

## Credits

Original project designed and developed by **[Talha Yaseer Abeer](https://github.com/abeeryaseer24)**: [abeeryaseer24/Hardware-Simulator](https://github.com/abeeryaseer24/Hardware-Simulator). Changes in this copy are by [aniqix](https://github.com/aniqix); the commit history shows who wrote what.

© 2026 Md. Talha Yaseer Abeer. Released under the [MIT License](LICENSE).
