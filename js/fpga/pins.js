// The DE2-115 as a design sees it: port names, FPGA pins, and what each part does here.
const P = (s) => s.split(' ');

/** Pins the simulated board really drives or shows. dir is the direction inside a design. */
export const PINS = {
  CLOCK_50: ['input', P('Y2')], CLOCK2_50: ['input', P('AG14')], CLOCK3_50: ['input', P('AG15')],
  KEY: ['input', P('M23 M21 N21 R24')], SW: ['input', P('AB28 AC28 AC27 AD27 AB27 AC26 AD26 AB26 AC25 AB25 AC24 AB24 AB23 AA24 AA23 AA22 Y24 Y23')],
  LEDR: ['output', P('G19 F19 E19 F21 F18 E18 J19 H19 J17 G17 J15 H16 J16 H17 F15 G15 G16 H15')], LEDG: ['output', P('E21 E22 E25 E24 H21 G20 G22 G21 F17')],
  HEX0: ['output', P('G18 F22 E17 L26 L25 J22 H22')], HEX1: ['output', P('M24 Y22 W21 W22 W25 U23 U24')], HEX2: ['output', P('AA25 AA26 Y25 W26 Y26 W27 W28')], HEX3: ['output', P('V21 U21 AB20 AA21 AD24 AF23 Y19')],
  HEX4: ['output', P('AB19 AA19 AG21 AH21 AE19 AF19 AE18')], HEX5: ['output', P('AD18 AC18 AB18 AH19 AG19 AF18 AH18')], HEX6: ['output', P('AA17 AB16 AA16 AB17 AB15 AA15 AC17')], HEX7: ['output', P('AD17 AE17 AG17 AH17 AF17 AG18 AA14')],
  LCD_DATA: ['output', P('L3 L1 L2 K7 K1 K2 M3 M5')], LCD_EN: ['output', P('L4')], LCD_RW: ['output', P('M1')], LCD_RS: ['output', P('M2')], LCD_ON: ['output', P('L5')], LCD_BLON: ['output', P('L6')],
  UART_TXD: ['output', P('G9')], UART_RXD: ['input', P('G12')], UART_CTS: ['output', P('G14')], UART_RTS: ['input', P('J13')],
  VGA_R: ['output', P('E12 E11 D10 F12 G10 J12 H8 H10')], VGA_G: ['output', P('G8 G11 F8 H12 C8 B8 F10 C9')], VGA_B: ['output', P('B10 A10 C11 B11 A11 C12 D11 D12')],
  VGA_CLK: ['output', P('A12')], VGA_BLANK_N: ['output', P('F11')], VGA_SYNC_N: ['output', P('C10')], VGA_HS: ['output', P('G13')], VGA_VS: ['output', P('C13')],
};
/** Names from the board's own pin file whose hardware is only drawn. */
const DRAWN = [[/^PS2_/, 'the PS/2 port'], [/^(GPIO|EX_IO)/, 'the expansion header'], [/^(AUD_|I2C_)/, 'the audio chip'], [/^TD_/, 'the TV decoder'], [/^DRAM_/, 'the SDRAM'], [/^SRAM_/, 'the SRAM'], [/^FL_/, 'the flash memory'], [/^SD_/, 'the SD card slot'], [/^(ENET|NET)/, 'the Ethernet port'], [/^OTG_/, 'the USB port'], [/^HSMC_/, 'the HSMC connector'], [/^SMA_/, 'the SMA connector'], [/^IRDA_/, 'the infrared receiver'], [/^EEP_/, 'the EEPROM']];

const spot = (p, n) => (p.msb >= p.lsb ? n - p.lsb : p.lsb - n);
/** Value on a port when the board drives board pin n with bits >> n & 1. */
export const toPort = (p, bits) => { let v = 0n; for (let n = Math.min(p.msb, p.lsb); n <= Math.max(p.msb, p.lsb); n++) if (n >= 0 && n < 32 && bits >>> n & 1) v |= 1n << BigInt(spot(p, n)); return v; };
/** The board's view of a port: bit n is board pin n. */
export const fromPort = (p, v) => { if (p.lsb === 0) return Number(v); let r = 0; for (let n = Math.min(p.msb, p.lsb); n <= Math.max(p.msb, p.lsb); n++) if (n >= 0 && n < 32 && BigInt(v) >> BigInt(spot(p, n)) & 1n) r |= 1 << n; return r >>> 0; };

/** Compares the top module's ports with the board and says what does not fit. */
export function checkPorts(ports) {
  const out = [], say = (p, text) => out.push({ kind: 'warn', file: p.file, line: p.line, text });
  for (const p of ports) {
    const pin = PINS[p.name];
    if (!pin) { const drawn = DRAWN.find(([re]) => re.test(p.name)), near = Object.keys(PINS).find(n => n.toLowerCase() === p.name.toLowerCase()); say(p, drawn ? `${p.name} belongs to ${drawn[1]}, which this board does not simulate${p.dir === 'output' ? '' : ', so it reads 0'}.` : `${p.name} is not a pin name of this board, so nothing is connected to it.${near ? ` Did you mean ${near}?` : ''}`); continue; }
    if (pin[0] === 'input' && p.dir !== 'input') say(p, `${p.name} comes from the board, so it must be an input.`); if (pin[0] === 'output' && p.dir === 'input') say(p, `${p.name} goes to the board, so it must be an output. It reads 0.`);
    const hi = Math.max(p.msb, p.lsb), n = pin[1].length; if (hi >= n) say(p, `${p.name}[${hi}] does not exist on the board. ${n > 1 ? `${p.name} goes from ${n - 1} to 0` : `${p.name} is a single pin`}.`); if (p.name === 'LCD_BLON') say(p, 'LCD_BLON has no effect. The LCD on this board has no backlight.');
  }
  return out;
}

/** What to say when a part of the drawing is touched: [name, what it does]. A part missing from LIVE is only drawn. */
export const PARTS = {
  power: ['Power button', 'Turns the board on and off. A design programmed at RUN is lost when the power goes; one programmed at PROG stays.'], mode: ['RUN/PROG switch (SW19)', 'RUN: Program loads the chip directly. PROG: Program writes the flash chip, and the design starts by itself after the next power-on at RUN.'],
  blaster: ['USB Blaster port', 'The computer programs the chip through this cable. Program does that job here.'], dc: ['12 V power input', 'The adapter plugs in here.'], fpga: ['FPGA, Cyclone IV E EP4CE115F29C7', 'Your design runs in this chip. It has 114,480 logic elements.'], osc50: ['50 MHz oscillator', 'Drives CLOCK_50 (PIN_Y2), CLOCK2_50 (PIN_AG14) and CLOCK3_50 (PIN_AG15).'], epcs: ['EPCS64 flash', 'Keeps a design written at PROG while the power is off.'],
  lcd: ['16x2 character LCD', 'HD44780 type. Pins LCD_DATA[7:0], LCD_EN, LCD_RS, LCD_RW and LCD_ON. LCD_ON must be 1.'], poweron: ['POWER light', 'Lights while the board has power.'], load: ['LOAD light', 'Flashes while a design is being loaded.'],
  usbdev: ['USB device port'], usbhost: ['USB host port'], mic: ['Microphone input'], linein: ['Line input'], lineout: ['Line output'], video: ['Video input'], vga: ['VGA port', 'A monitor is plugged in here. It shows the picture of a design that has the VGA pins.'], eth0: ['Ethernet port 0'], eth1: ['Ethernet port 1'], rs232: ['RS-232 port', 'A cable goes from here to a computer. When your design has UART_TXD (PIN_G9) or UART_RXD (PIN_G12), the terminal of that computer opens under the board.'], ps2: ['PS/2 port'], jtag: ['Active Serial header'], j14: ['LCD header'],
  max: ['MAX II chip', 'Part of the USB Blaster circuit.'], usbchip: ['USB Blaster controller'], codec: ['Audio codec'], tv: ['TV decoder'], osc28: ['28 MHz oscillator'], dac: ['Video converter, ADV7123', 'Takes VGA_R, VGA_G and VGA_B at each rise of VGA_CLK and turns them into the analog colours of the VGA port. While VGA_BLANK_N is 0 it sends black. VGA_SYNC_N has no effect here; keep it at 0 on a real board.'], phy0: ['Ethernet chip 0'], phy1: ['Ethernet chip 1'], osc25: ['25 MHz oscillator'], supply: ['Power supply'], jumpers: ['Voltage jumpers JP6 and JP7'], sdram: ['SDRAM, 64 MB x 2'], sram: ['SRAM, 2 MB'], flash: ['Flash memory, 8 MB'], gpio: ['40-pin expansion header (GPIO)'], hsmc: ['HSMC connector'], smaout: ['Clock output (SMA)'], smain: ['Clock input (SMA)'], ir: ['Infrared receiver'], ethleds: ['Ethernet lights'], usbctl: ['USB controller'], osc24: ['24 MHz oscillator'], uart: ['RS-232 driver', 'Changes the 3.3 V levels of the FPGA into RS-232 levels and back.'], jp2: ['Ethernet and JTAG jumpers'],
};
/** The FPGA pin behind a name such as SW3 or HEX0[2]. */
export function pinOf(name, n) { const [, list] = PINS[name] ?? []; return list ? `PIN_${list[n ?? 0]}` : null; }
