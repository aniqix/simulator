// Circuits to start from. The first line of a netlist is its title, and the page uses it as the name.
export const EXAMPLES = [
  ['First steps', [
`Voltage divider
* .OP prints the node voltages, .TF the gain and the resistances
VIN 1 0 9
R1 1 2 2.2k
R2 2 0 3.3k
.OP
.TF V(2) VIN
.END`,
`RC low-pass filter
VIN 1 0 AC 1 PULSE(0 5 0 1u 1u 2m 4m)
R1 1 2 1.5k
C1 2 0 100n
.AC DEC 40 10 1MEG
.TRAN 10u 8m
.PLOT AC VDB(2) VP(2)
.PROBE V(1) V(2)
.END`,
`RLC step response with three resistors
.PARAM RVAL=50
VIN 1 0 PULSE(0 10 0.1m 1u 1u 5m 10m)
R1 1 2 {RVAL}
L1 2 3 10m
C1 3 0 1u
.STEP PARAM RVAL LIST 20 60 200
.TRAN 5u 3m
.PROBE V(3)
.END`]],
  ['Diodes', [
`Bridge rectifier with a capacitor
VS 1 2 SIN(0 15 50)
D1 1 3 D1N4002
D2 2 3 D1N4002
D3 0 1 D1N4002
D4 0 2 D1N4002
C1 3 0 220u
RL 3 0 470
.TRAN 0.1m 80m
.PROBE V(1,2) V(3) I(D1)
.END`,
`Clipper with two levels
VS 1 0 SIN(0 10 1k)
R1 1 2 1k
D1 2 3 D1N4148
V1 3 0 3
D2 4 2 D1N4148
V2 0 4 5
.TRAN 5u 2m
.PROBE V(1) V(2)
.END`,
`Zener regulator, load current from 0 to 40 mA
* D1N750 is a 4.7 V Zener diode. It lets go when the load takes too much
VIN 1 0 12
RS 1 2 220
D1 0 2 D1N750
ILOAD 2 0 0
.DC ILOAD 0 40m 0.2m
.PROBE V(2) I(D1)
.END`]],
  ['Transistors', [
`Output curves of a BJT
IB 0 1 0
Q1 2 1 0 Q2N2222
VCE 2 0 0
.DC VCE 0 10 0.05 IB 10u 60u 10u
.PROBE IC(Q1)
.END`,
`Common-emitter amplifier
VCC 4 0 15
VS 1 0 AC 1 SIN(0 10m 1k)
C1 1 2 10u
R1 4 2 56k
R2 2 0 12k
RC 4 3 3.9k
RE1 5 6 100
RE2 6 0 1k
CE 6 0 100u
Q1 3 2 5 Q2N3904
C2 3 7 10u
RL 7 0 10k
.OP
.AC DEC 20 10 100MEG
.TRAN 5u 3m
.PLOT AC VDB(7) VP(7)
.PROBE V(1) V(7)
.END`,
`Output curves of an n-channel MOSFET
M1 2 1 0 0 NMOD W=100u L=5u
VGS 1 0 0
VDS 2 0 0
.MODEL NMOD NMOS(KP=100u VTO=1 LAMBDA=0.02)
.DC VDS 0 10 0.05 VGS 2 5 1
.PROBE ID(M1)
.END`]],
  ['Op-amps and switches', [
`Inverting amplifier from a small op-amp model
* open-loop gain 100k, first pole at 10 Hz
.SUBCKT OPAMP INP INN OUT
RIN INP INN 2MEG
GM 0 A INP INN 1m
RA A 0 100MEG
CA A 0 159.2p
EOUT B 0 A 0 1
RO B OUT 75
.ENDS
VIN 1 0 AC 1 SIN(0 0.5 1k)
R1 1 2 10k
RF 2 3 100k
X1 0 2 3 OPAMP
RL 3 0 2k
.AC DEC 20 10 10MEG
.TRAN 5u 3m
.PLOT AC VDB(3) VP(3)
.PROBE V(1) V(3)
.END`,
`Relay coil switched off, with a diode across it
VCC 1 0 12
VCTRL 5 0 PULSE(0 5 1m 1u 1u 10m 40m)
L1 1 2 100m
RL 2 3 120
D1 3 1 D1N4002
S1 3 0 5 0 SMOD
.MODEL SMOD VSWITCH(RON=0.1 ROFF=1MEG VON=4 VOFF=1)
.TRAN 20u 20m
.PROBE V(3) I(L1) I(D1)
.END`]],
];
