// Parts a netlist may use by name. The numbers are the published model parameters of each part, for 27 °C.
export const LIBRARY = `
.model D1N4001 D(Is=14.11n N=1.984 Rs=33.89m Ikf=94.81 Cjo=51.17p M=.2762 Vj=.3905 Isr=100p Nr=2 Bv=75 Ibv=10u Tt=4.761u)
.model D1N4002 D(Is=14.11n N=1.984 Rs=33.89m Ikf=94.81 Cjo=51.17p M=.2762 Vj=.3905 Isr=100p Nr=2 Bv=100.1 Ibv=10 Tt=4.761u)
.model D1N4007 D(Is=14.11n N=1.984 Rs=33.89m Ikf=94.81 Cjo=25.89p M=.44 Vj=.3245 Bv=1500 Ibv=10u Tt=5.7u)
.model D1N4148 D(Is=2.682n N=1.836 Rs=.5664 Ikf=44.17m Cjo=4p M=.3333 Vj=.5 Isr=1.565n Nr=2 Bv=100 Ibv=100u Tt=11.54n)
.model D1N914 AKO:D1N4148 D
.model D1N750 D(Is=880.5E-18 N=1 Rs=.25 Cjo=175p M=.5516 Vj=.75 Isr=1.859n Nr=2 Bv=4.7 Ibv=20.245m Nbv=1.6989 Ibvl=1.9556m Nbvl=14.976)
.model Dbreak D(Is=1e-14 Cjo=.1p Rs=.1)
.model Q2N2222 NPN(Is=14.34f Vaf=74.03 Bf=255.9 Ne=1.307 Ise=14.34f Ikf=.2847 Br=6.092 Nc=2 Rc=1 Cjc=7.306p Mjc=.3416 Vjc=.75 Cje=22.01p Mje=.377 Vje=.75 Tr=46.91n Tf=411.1p Rb=10)
.model Q2N3904 NPN(Is=6.734f Vaf=74.03 Bf=416.4 Ne=1.259 Ise=6.734f Ikf=66.78m Br=.7371 Nc=2 Rc=1 Cjc=3.638p Mjc=.3085 Vjc=.75 Cje=4.493p Mje=.2593 Vje=.75 Tr=239.5n Tf=301.2p Rb=10)
.model Q2N2907A PNP(Is=650.6E-18 Vaf=115.7 Bf=231.7 Ne=1.829 Ise=54.81f Ikf=1.079 Br=3.563 Nc=2 Rc=.715 Cjc=14.76p Mjc=.5383 Vjc=.75 Cje=19.82p Mje=.3357 Vje=.75 Tr=111.3n Tf=603.7p Rb=10)
.model Q2N3906 PNP(Is=1.41f Vaf=18.7 Bf=180.7 Ne=1.5 Ikf=80m Br=4.977 Nc=2 Rc=2.5 Cjc=9.728p Mjc=.5776 Vjc=.75 Cje=8.063p Mje=.3677 Vje=.75 Tr=33.42n Tf=179.3p Rb=10)
.model QbreakN NPN
.model QbreakP PNP
.model J2N3819 NJF(Beta=1.304m Rd=1 Rs=1 Lambda=2.25m Vto=-3 Is=33.57f Cgd=1.6p M=.3622 Pb=1 Cgs=2.414p)
.model JbreakN NJF
.model JbreakP PJF
.model MbreakN NMOS
.model MbreakP PMOS
.model Sbreak VSWITCH(Roff=1e6 Ron=1 Voff=0 Von=1)
.subckt Sw_tClose 1 2 PARAMS: tClose=0 ttran=1u Rclosed=0.01 Ropen=1Meg
V1 3 0 PULSE(0 1 {tClose} {ttran} 1 10k 11k)
R1 3 0 1G
S1 1 2 3 0 Smod
.model Smod VSWITCH(Ron={Rclosed} Roff={Ropen} Von=1 Voff=0)
.ends
.subckt Sw_tOpen 1 2 PARAMS: tOpen=0 ttran=1u Rclosed=0.01 Ropen=1Meg
V1 3 0 PULSE(1 0 {tOpen} {ttran} 1 10k 11k)
R1 3 0 1G
S1 1 2 3 0 Smod
.model Smod VSWITCH(Ron={Rclosed} Roff={Ropen} Von=1 Voff=0)
.ends`;
