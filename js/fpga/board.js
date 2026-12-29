// The DE2-115 board as a drawing, after a photo of the real one: every part sits where it sits there.
import { PARTS } from './pins.js';
import { shape } from './lcd.js';

const VIEW = { x: 56, y: 88, w: 1464, h: 1044 }, NS = 'http://www.w3.org/2000/svg';
const r = (x, y, w, h, c, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''} class="${c}"/>`;
const o = (x, y, R, c) => `<circle cx="${x}" cy="${y}" r="${R}" class="${c}"/>`;
const t = (x, y, s, c = '', more = '') => `<text x="${x}" y="${y}" class="fb-t ${c}" ${more}>${s}</text>`;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const part = (id, inner, more = '') => `<g class="fb-part" data-part="${id}" ${more}>${inner}</g>`;
/** A chip with n legs on the sides named in legs (l r t b). */
const chip = (x, y, w, h, legs = '', n = 12, dot = true) => { const L = 5, leg = (s) => { const v = s === 'l' || s === 'r', size = v ? h : w, step = (size - 8) / n; return row(n, i => (v ? r(s === 'l' ? x - L : x + w, y + 4 + i * step + step * .2, L, step * .6, 'fb-leg') : r(x + 4 + i * step + step * .2, s === 't' ? y - L : y + h, step * .6, L, 'fb-leg'))); }; return [...legs].map(leg).join('') + r(x, y, w, h, 'fb-chip', 2) + (dot ? o(x + 7, y + 7, 2.2, 'fb-dot') : ''); };
/** Small two-ended parts: capacitor c, resistor r. */
const smd = (x, y, w, h, c = 'c') => { const v = h > w, e = (v ? h : w) * .27; return r(x, y, w, h, 'fb-pad', 1) + (v ? r(x, y + e, w, h - 2 * e, 'fb-' + c) : r(x + e, y, w - 2 * e, h, 'fb-' + c)); };
const pins = (x, y, cols, rows, dx, dy, c = 'fb-pin') => row(rows, j => row(cols, i => r(x + i * dx - 1.6, y + j * dy - 1.6, 3.2, 3.2, c)));
const hole = (x, y, R = 15) => o(x, y, R, 'fb-gold') + o(x, y, R * .55, 'fb-hole');
const nut = (x, y) => o(x, y, 17, 'fb-steel') + `<path d="M${x - 9} ${y}h18M${x} ${y - 9}v18" class="fb-cross"/>`;

const LR = [987, 941, 897, 851, 805, 759, 713, 667, 620, 574, 527, 480, 432, 386, 339, 290, 243, 197], LG = [1350, 1305, 1260, 1214, 1169, 1124, 1079, 1033], SWX = [992, 946, 899, 852, 805, 758, 711, 663, 615, 567, 519, 471, 423, 375, 327, 278, 231, 185], KX = [1352, 1265, 1177, 1087], HX = [668, 616, 564, 512, 374, 322, 214, 162], HY = 860;
// segments a to g inside a 52 x 90 digit
const SEG = ['16,19 20,15 37,15 40,19 36,23 19,23', '41,21 45,25 43,41 39,44 36,41 38,24', '39,47 42,50 40,66 35,70 32,66 34,50', '11,72 15,68 32,68 35,72 31,76 14,76', '11,47 14,50 12,66 8,70 5,66 7,50', '14,21 18,25 16,41 12,44 9,41 11,24', '13.5,45.5 17,42 34,42 37.5,45.5 34,49 17,49'];

const light = (x, y, color, name) => part(name, r(x - 7, y - 11, 14, 22, 'fb-lamp') + r(x - 6, y - 10, 12, 4, 'fb-pad') + r(x - 6, y + 6, 12, 4, 'fb-pad') + r(x - 5, y - 6, 10, 12, 'fb-lens') + `<g class="fb-on" data-light="${name}" opacity="0">${o(x, y, 24, `fb-glow-${color}`)}${r(x - 5, y - 6, 10, 12, `fb-lit-${color}`)}</g>` + t(x, y - 14, name, 'fb-h'));
const digit = (k) => { const x = HX[k]; return part(`HEX${k}`, r(x, HY, 51.5, 90, 'fb-hex') + `<g transform="translate(${x} ${HY})">${SEG.map(p => `<polygon points="${p}" class="fb-seg"/>`).join('')}${o(45, 73, 2.6, 'fb-seg')}${SEG.map((p, i) => `<polygon points="${p}" class="fb-seg-on" data-light="HEX${k}[${i}]" opacity="0"/>`).join('')}</g>` + t(x + 26, HY + 98.5, `HEX${k}`, 'fb-h')); };
const slide = (n) => { const x = SWX[n]; return part(`SW${n}`, r(x - 24, 1008, 47, 100, 'fb-hit') + r(x - 18, 1014, 36, 84, 'fb-steel', 2) + o(x, 1014, 5, 'fb-gold') + r(x - 10, 1030, 20, 54, 'fb-slot', 1) + `<g class="fb-knob">${r(x - 9, 1032, 18, 26, 'fb-black', 1)}<path d="M${x - 7} 1039h14M${x - 7} 1044h14M${x - 7} 1049h14" class="fb-ridge"/></g>` + t(x, 1111, `SW${n}`, 'fb-k'), `role="switch" tabindex="0" aria-checked="false" aria-label="SW${n}"`); };
const key = (n) => { const x = KX[n]; return part(`KEY${n}`, r(x - 39, 1016, 78, 80, 'fb-black', 5) + r(x - 32, 1023, 64, 66, 'fb-steel', 4) + [[-26, 1029], [26, 1029], [-26, 1083], [26, 1083]].map(([dx, y]) => o(x + dx, y, 3.4, 'fb-black')).join('') + `<g class="fb-cap">${o(x, 1056, 24, 'fb-button')}${o(x, 1056, 19, 'fb-button-top')}</g>` + t(x, 1111, `KEY${n}`, 'fb-k'), `role="button" tabindex="0" aria-pressed="false" aria-label="KEY${n}"`); };

const jack = (id, x, c, label) => part(id, r(x + 12, 104, 34, 14, c, 3) + r(x, 116, 60, 118, c, 3) + r(x + 42, 124, 2, 92, 'fb-line') + t(x + 30, 252, label));
const usb = (id, x, label, at = 39) => part(id, r(x, 118, 78, 98, 'fb-steel', 3) + r(x + 5, 123, 68, 20, 'fb-steel-hi', 2) + t(x + at, 236, label));
const dsub = (id, x, w, label) => part(id, r(x + 18, 112, w - 36, 14, 'fb-steel') + r(x, 124, w, 26, 'fb-black', 3) + r(x + 42, 148, w - 84, 88, 'fb-black') + row(2, i => { const c = i ? x + w - 24 : x + 22; return row(5, k => r(c - 7, 156 + k * 6, 14, 3.4, 'fb-steel')) + r(c - 5, 188, 10, 40, 'fb-steel', 4); }) + t(x + w / 2, 252, label));
const rj = (id, x, label) => part(id, r(x, 112, 106, 134, 'fb-steel', 2) + r(x + 14, 112, 16, 40, 'fb-slot') + r(x + 74, 112, 16, 40, 'fb-slot') + r(x + 10, 226, 86, 8, 'fb-steel-hi', 3) + t(x + 53, 276, label));
const reg = (x) => chip(x, 528, 38, 28, 't', 4, false) + r(x + 11, 556, 18, 14, 'fb-pad') + smd(x - 18, 526, 10, 16) + smd(x - 18, 552, 10, 16);
const coil = (x, y, n) => r(x, y, 74, 68, 'fb-coil', 6) + r(x + 8, y + 7, 58, 50, 'fb-coil-top', 4) + t(x + 37, y + 40, n, 'fb-dim');

function art() {
  return [
    `<defs><radialGradient id="fbR"><stop offset="0" stop-color="#ff2a2a" stop-opacity=".85"/><stop offset="1" stop-color="#ff2a2a" stop-opacity="0"/></radialGradient><radialGradient id="fbG"><stop offset="0" stop-color="#2dff4a" stop-opacity=".8"/><stop offset="1" stop-color="#2dff4a" stop-opacity="0"/></radialGradient><radialGradient id="fbB"><stop offset="0" stop-color="#2b7bff" stop-opacity=".9"/><stop offset="1" stop-color="#2b7bff" stop-opacity="0"/></radialGradient><linearGradient id="fbPcb" x2="1" y2="1"><stop offset="0" stop-color="#24509e"/><stop offset="1" stop-color="#1b3b7c"/></linearGradient></defs>`,
    r(128, 130, 1348, 988, 'fb-pcb', 6),
    hole(1412, 380), hole(1430, 816), nut(146, 1096), nut(1452, 1084),
    // the row of connectors
    usb('blaster', 174, 'BLASTER', 72), usb('usbdev', 279, 'DEVICE'), part('usbhost', r(390, 136, 84, 90, 'fb-steel', 2) + `<path d="M404 178l6-28h6l6 28M442 178l6-28h6l6 28" class="fb-line"/>` + t(432, 252, 'HOST')),
    jack('mic', 487, 'fb-pink', 'MIC'), jack('linein', 557, 'fb-blue', 'LINE IN'), jack('lineout', 627, 'fb-green', 'LINE OUT'), part('video', r(704, 132, 56, 84, 'fb-steel', 2) + o(732, 152, 22, 'fb-steel-hi') + o(732, 152, 13, 'fb-black') + r(727, 104, 10, 40, 'fb-steel', 3) + t(732, 248, 'VIDEO IN')),
    dsub('vga', 780, 196, 'VGA'), rj('eth0', 996, 'ETHERNET0'), rj('eth1', 1118, 'ETHERNET1'), dsub('rs232', 1232, 200, 'RS-232'), part('ps2', r(1412, 222, 82, 82, 'fb-steel', 3) + r(1428, 232, 50, 6, 'fb-steel-hi', 2) + r(1428, 286, 50, 6, 'fb-steel-hi', 2) + t(1398, 344, 'PS2')),
    // power corner
    part('dc', r(108, 236, 104, 58, 'fb-black', 4) + r(196, 242, 30, 46, 'fb-slot', 3) + t(168, 228, 'DC 12V')),
    part('power', r(134, 318, 52, 40, 'fb-white', 3) + `<g class="fb-cap">${o(146, 316, 30, 'fb-red')}${o(142, 310, 22, 'fb-red-top')}</g>` + t(168, 374, 'POWER/SW'), 'role="switch" tabindex="0" aria-checked="true" aria-label="Power"'),
    ...[['poweron', 263, 'POWER'], ['load', 285, 'LOAD']].map(([id, x, n]) => part(id, r(x - 6, 276, 12, 20, 'fb-lamp') + r(x - 4, 281, 8, 10, 'fb-lens') + `<g class="fb-on" data-lamp="${id}" opacity="0">${o(x, 286, 26, 'fb-glow-blue')}${r(x - 4, 281, 8, 10, 'fb-lit-blue')}</g>` + t(x + 2.5, 272, n, 'fb-xs fb-l', `transform="rotate(-90 ${x + 2.5} 272)"`))),
    part('jtag', r(118, 380, 66, 164, 'fb-black', 3) + r(128, 392, 46, 140, 'fb-slot', 2) + pins(141, 412, 2, 5, 18, 25)), part('j14', r(134, 568, 32, 88, 'fb-silk') + row(5, j => o(143, 580 + j * 16, 4.6, 'fb-gold') + o(143, 580 + j * 16, 2, 'fb-hole') + o(158, 580 + j * 16, 4.6, 'fb-gold') + o(158, 580 + j * 16, 2, 'fb-hole')) + t(137, 670, 'J14', 'fb-s')),
    part('supply', row(4, i => r(208 + i * 26, 318, 18, 32, 'fb-black', 1) + r(211 + i * 26, 313, 12, 5, 'fb-leg') + r(211 + i * 26, 350, 12, 5, 'fb-leg')) + chip(268, 376, 28, 36, 'lr', 4) + chip(268, 428, 28, 32, 'lr', 4) + chip(266, 482, 28, 36, 'lr', 4) + chip(266, 534, 28, 32, 'lr', 4) + r(322, 358, 54, 26, 'fb-black', 2) + r(320, 474, 54, 26, 'fb-black', 2) + coil(298, 384, 'L1') + coil(296, 502, 'L3') + smd(238, 430, 18, 22) + smd(234, 540, 18, 24) + r(406, 412, 28, 52, 'fb-black', 2) + r(410, 446, 20, 14, 'fb-steel') + r(448, 416, 104, 62, 'fb-chip', 2) + row(10, i => r(546, 421 + i * 5.4, 8, 3, 'fb-leg')) + [452, 521, 591, 662].map(reg).join('')),
    ...[[391, 383], [407, 383], [393, 492], [409, 492], [466, 394], [440, 508], [509, 508], [525, 491], [580, 511], [650, 511]].map(([x, y]) => o(x, y, 6, 'fb-gold') + o(x, y, 2.6, 'fb-hole')),
    // chips of the upper half
    part('usbchip', chip(342, 288, 48, 46, 'lrtb', 8) + t(400, 286, 'U2', 'fb-s')), part('max', chip(424, 282, 92, 90, 'lrtb', 24) + t(470, 326, 'MAX II', 'fb-chip-t') + t(470, 342, 'EPM240', 'fb-chip-s')), part('usbctl', chip(584, 284, 46, 46) + chip(676, 372, 36, 46, 'lr', 7) + t(607, 278, 'U27', 'fb-s')), part('codec', chip(676, 300, 34, 32, 'lrtb', 7) + smd(674, 264, 16, 24) + smd(694, 264, 16, 24)), part('osc24', r(578, 387, 44, 32, 'fb-can', 3) + t(562, 412, '24MHz', 'fb-s')),
    row(8, i => smd(550, 290 + i * 10, 14, 7, 'r')), row(3, i => smd(574 + i * 24, 346, 18, 10, 'r')),
    part('tv', chip(760, 300, 38, 40, 'lrtb', 9) + t(779, 292, 'U6', 'fb-s')), part('osc28', r(812, 300, 34, 46, 'fb-can', 3) + t(826, 294, '28MHz', 'fb-s')), part('dac', chip(878, 304, 50, 50, 'lrtb', 12) + t(934, 300, 'U7', 'fb-s')), smd(770, 366, 26, 18, 'r'),
    part('phy0', chip(990, 334, 56, 58, 'lr', 8) + t(1036, 326, 'U8', 'fb-s')), part('phy1', chip(1134, 334, 56, 58, 'lr', 8) + t(1180, 326, 'U9', 'fb-s')), part('osc25', r(1072, 336, 34, 44, 'fb-can', 3) + t(1088, 330, '25MHz', 'fb-s')),
    row(12, i => smd(982 + i * 9 + (i > 5 ? 4 : 0), 294, 6, 14, 'r')), row(12, i => smd(1098 + i * 9 + (i > 5 ? 4 : 0), 294, 6, 14, 'r')), part('ethleds', row(6, i => smd(988 + i * 14, 400, 10, 20)) + row(6, i => smd(1110 + i * 14, 400, 10, 20)) + ['TX', 'RX', 'DUP', '1000', '100', '10'].map((n, i) => [995.5, 1117.5].map(x => t(x + i * 14, 446, n, 'fb-v fb-l', `transform="rotate(-90 ${x + i * 14} 446)"`)).join('')).join('')),
    part('uart', chip(1248, 278, 30, 32, 'tb', 8) + smd(1212, 306, 10, 18) + smd(1226, 306, 10, 18) + t(1218, 334, 'RXD', 'fb-xs') + t(1233, 342, 'TXD', 'fb-xs')), ...[[1296, 278], [1320, 278], [1296, 312], [1320, 312]].map(([x, y]) => chip(x, y, 16, 10, 'tb', 2, false)), row(4, i => smd(1344, 268 + i * 9, 10, 6, 'r') + smd(1358, 268 + i * 9, 10, 6, 'r')),
    part('jp2', r(1256, 346, 14, 44, 'fb-black') + r(1288, 346, 16, 44, 'fb-black') + r(1310, 344, 16, 48, 'fb-slot') + r(1334, 346, 16, 44, 'fb-black') + r(1344, 350, 60, 88, 'fb-silk')),
    part('jumpers', r(564, 466, 68, 36, 'fb-black') + r(642, 466, 68, 36, 'fb-black') + pins(573, 476, 4, 2, 17, 17) + pins(651, 476, 4, 2, 17, 17) + r(606, 460, 14, 30, 'fb-jump', 2) + r(676, 460, 14, 30, 'fb-jump', 2) + t(576, 460, 'JP6', 'fb-s') + t(654, 460, 'JP7', 'fb-s')),
    t(830, 478, 'DE2-115', 'fb-name'), t(830, 500, 'Cyclone IV E development board', 'fb-sub'),
    ...[522, 546, 570, 594].map(y => smd(906, y - 6, 26, 16)), row(5, i => smd(908, 602 + i * 13, 18, 9, 'r')), smd(970, 470, 24, 16), smd(1118, 472, 12, 18), smd(1134, 472, 10, 18, 'r'), smd(1000, 472, 10, 18, 'r'), smd(1016, 472, 10, 18, 'r'),
    // the FPGA and its memories
    part('fpga', r(964, 516, 206, 186, 'fb-silk') + r(968, 519, 184, 180, 'fb-fpga', 3) + r(976, 527, 168, 164, 'fb-fpga-top', 2) + o(990, 541, 4, 'fb-hole') + t(1060, 590, 'Cyclone IV E', 'fb-fpga-t') + t(1060, 618, 'EP4CE115F29C7', 'fb-fpga-s')),
    row(12, i => smd(1176, 520 + i * 15, 12, 8, 'r') + smd(1194, 527 + i * 15, 12, 8, 'r')), row(16, i => r(1230, 420 + i * 23, 14, 14, 'fb-black') + r(1224, 425 + i * 23, 6, 4, 'fb-leg') + r(1244, 425 + i * 23, 6, 4, 'fb-leg')),
    part('sdram', chip(740, 640, 138, 66, 'tb', 27) + chip(740, 743, 138, 66, 'tb', 27) + t(809, 678, 'SDRAM', 'fb-chip-t') + t(809, 781, 'SDRAM', 'fb-chip-t') + t(809, 728, 'SDRAM 64MBx2', 'fb-s') + smd(722, 660, 12, 20) + smd(722, 766, 12, 20)), part('sram', chip(928, 812, 114, 78, 'lr', 22) + t(985, 856, 'SRAM', 'fb-chip-t') + t(985, 906, 'SRAM 2MB', 'fb-s')), part('flash', chip(1104, 816, 116, 80, 'lr', 24) + t(1162, 860, 'FLASH', 'fb-chip-t') + t(1162, 914, 'FLASH 8MB', 'fb-s')), smd(1058, 868, 18, 12), smd(1058, 884, 18, 9, 'r'), smd(1234, 880, 18, 12), smd(1234, 896, 18, 9, 'r'),
    part('epcs', chip(998, 748, 32, 32, 'lr', 7) + t(1014, 742, 'EPCS64', 'fb-s')), part('osc50', r(1048, 746, 46, 34, 'fb-can', 3) + t(1071, 767, '50.000', 'fb-can-t') + t(1071, 796, '50MHz', 'fb-s')),
    // the right edge
    part('gpio', r(1292, 404, 54, 372, 'fb-black', 3) + r(1300, 414, 38, 352, 'fb-slot', 2) + pins(1311, 436, 2, 20, 16, 16.4) + t(1310, 792, 'GPIO', '')), part('hsmc', r(1408, 406, 56, 380, 'fb-black', 3) + [418, 540, 666].map(y => r(1420, y, 32, 106, 'fb-slot') + row(20, i => r(1423, y + 4 + i * 5, 8, 2.4, 'fb-pin') + r(1441, y + 4 + i * 5, 8, 2.4, 'fb-pin'))).join('') + t(1398, 802, 'HSMC', '')), chip(1332, 862, 40, 42, 'tb', 10),
    ...[['smaout', 882, 'SMA CLKOUT'], ['smain', 976, 'SMA CLKIN']].map(([id, y, n]) => part(id, r(1420, y - 22, 34, 44, 'fb-gold') + r(1450, y - 13, 46, 26, 'fb-brass', 4) + row(6, i => r(1456 + i * 6, y - 13, 2, 26, 'fb-line')) + o(1492, y, 13, 'fb-brass') + o(1492, y, 6, 'fb-white') + o(1492, y, 2.4, 'fb-gold') + t(1446, y + 36, n, 'fb-s'))), part('ir', r(1444, 1016, 22, 34, 'fb-white', 2) + r(1464, 1022, 8, 22, 'fb-steel') + t(1420, 1064, 'IRM', 'fb-s')), smd(1414, 1018, 22, 12), smd(1418, 1036, 14, 9, 'r'),
    // LCD module
    part('lcd', r(180, 584, 536, 238, 'fb-lcd-pcb', 2) + hole(201, 603, 14) + hole(695, 603, 14) + hole(193, 806, 14) + hole(695, 803, 14) + row(16, i => r(232 + i * 17.2, 589, 10, 15, 'fb-solder', 3)) + [670, 686, 719, 735].map(y => r(690, y - 6, 13, 13, 'fb-gold') + o(696.5, y + .5, 2.6, 'fb-hole')).join('') + r(204, 622, 482, 168, 'fb-bezel', 5) + r(218, 640, 454, 130, 'fb-bezel-in', 4) + r(230, 650, 438, 110, 'fb-glass', 2) + '<g class="fb-cells"></g><path class="fb-ink" d=""/>', 'role="img" aria-label="LCD: blank"'),
    ...[193, 218, 244, 268, 355, 387, 419, 532, 562, 592, 621, 651, 680, 709].map(x => smd(x - 8, 840, 18, 14, 'r')),
    ...HX.map((_, k) => digit(k)), light(483, 902, 'green', 'LEDG8'), ...LR.map((x, i) => light(x, 985, 'red', `LEDR${i}`)), ...LG.map((x, i) => light(x, 985, 'green', `LEDG${i}`)), ...SWX.map((_, n) => slide(n)).reverse(), ...KX.map((_, n) => key(n)).reverse(), // Tab goes from left to right
    part('mode', r(100, 944, 56, 70, 'fb-hit') + r(104, 950, 40, 56, 'fb-steel', 2) + r(112, 958, 24, 40, 'fb-slot') + `<g class="fb-knob">${r(108, 960, 26, 18, 'fb-black', 1)}<path d="M111 965h20M111 969h20M111 973h20" class="fb-ridge"/></g>` + t(149, 960, 'RUN', 'fb-l') + t(149, 1006, 'PROG', 'fb-l'), 'role="switch" tabindex="0" aria-checked="true" aria-label="SW19, RUN or PROG"'),
    // the clear cover on its posts
    `<g class="fb-cover"><path d="M108 104H1504V308H1284V842H1408V986H74V556H190V268H108Z"/></g>`, nut(130, 130), nut(1478, 148), nut(94, 924), nut(1336, 920),
  ].join('');
}

const LCD = { x: 260, y: 664, dot: 3.42, col: 23.7, row: 41 };
/** The board on the page. act receives { type: 'switch' | 'key' | 'power' | 'mode' | 'part', ... }. */
export class FpgaBoard {
  constructor(host, act) {
    const s = this.svg = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'fb'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', 'DE2-115 board'); s.innerHTML = art(); host.append(s); this.act = act; this.vb = { ...VIEW }; this.applyView();
    this.lit = new Map(); for (const e of s.querySelectorAll('[data-light]')) this.lit.set(e.dataset.light, { e, v: 0 }); this.order = [...LR.map((_, i) => `LEDR${i}`), ...Array.from({ length: 9 }, (_, i) => `LEDG${i}`), ...HX.flatMap((_, k) => SEG.map((_, i) => `HEX${k}[${i}]`))].map(n => this.lit.get(n));
    this.parts = new Map([...s.querySelectorAll('[data-part]')].map(e => [e.dataset.part, e])); for (const [id, e] of this.parts) { const [name] = PARTS[id] ?? []; if (name) e.insertAdjacentHTML('afterbegin', `<title>${name}</title>`); }
    s.querySelector('.fb-cells').innerHTML = row(32, i => r(LCD.x + (i % 16) * LCD.col, LCD.y + (i >> 4) * LCD.row, 5 * LCD.dot + 1, 8 * 4.4, 'fb-cell')); this.ink = s.querySelector('.fb-ink'); this.holds = new Map(); this.drag = null; this.listen();
  }
  listen() {
    const s = this.svg, of = (e) => e.target.closest?.('[data-part]')?.dataset.part;
    const toggle = (id) => { if (id === 'power' || id === 'mode') this.act({ type: id }); else if (/^SW\d/.test(id)) this.act({ type: 'switch', n: +id.slice(2) }); };
    s.addEventListener('click', (e) => { if (this.moved) return; const id = of(e); if (!id) return; toggle(id); this.act({ type: 'part', id }); });
    s.addEventListener('pointerdown', (e) => { this.moved = false; const id = of(e); if (id?.startsWith('KEY') && e.button === 0) { this.holds.set(e.pointerId, +id.slice(3)); s.setPointerCapture(e.pointerId); this.act({ type: 'key', n: +id.slice(3), down: true }); return; } if (e.button === 0) this.drag = { x: e.clientX, y: e.clientY, vb: { ...this.vb }, id: e.pointerId }; });
    s.addEventListener('pointermove', (e) => { const d = this.drag; if (!d || d.id !== e.pointerId || this.vb.w >= VIEW.w - 1) return; const k = this.vb.w / s.clientWidth, dx = e.clientX - d.x, dy = e.clientY - d.y; if (!this.moved && Math.hypot(dx, dy) < 6) return; this.moved = true; this.vb.x = d.vb.x - dx * k; this.vb.y = d.vb.y - dy * k; this.applyView(); });
    const up = (e) => { if (this.holds.has(e.pointerId)) { const n = this.holds.get(e.pointerId); this.holds.delete(e.pointerId); if (![...this.holds.values()].includes(n)) this.act({ type: 'key', n, down: false }); } this.drag = null; }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) s.addEventListener(n, up);
    s.addEventListener('keydown', (e) => { const id = of(e); if (!id || (e.key !== ' ' && e.key !== 'Enter')) return; e.preventDefault(); if (e.repeat) return; if (id.startsWith('KEY')) { this.act({ type: 'key', n: +id.slice(3), down: true }); this.act({ type: 'part', id }); } else { toggle(id); this.act({ type: 'part', id }); } });
    const lift = (e) => { const id = of(e); if (id?.startsWith('KEY')) this.act({ type: 'key', n: +id.slice(3), down: false }); }; s.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') lift(e); }); s.addEventListener('focusout', lift); s.addEventListener('focusin', (e) => { const id = of(e); if (id && e.target.matches(':focus-visible')) this.act({ type: 'part', id }); });
    s.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  }
  /** Two fingers took over: let go of what one finger had started. */
  resetGesture() { for (const n of this.holds.values()) this.act({ type: 'key', n, down: false }); this.holds.clear(); this.drag = null; this.moved = true; }
  zoom(k, x, y) { const b = this.svg.getBoundingClientRect(), { vb } = this, w = Math.max(200, Math.min(VIEW.w, vb.w * k)), h = w * VIEW.h / VIEW.w, u = x === undefined ? .5 : (x - b.left) / b.width, v = y === undefined ? .5 : (y - b.top) / b.height; vb.x += (vb.w - w) * u; vb.y += (vb.h - h) * v; vb.w = w; vb.h = h; this.applyView(); }
  fit() { this.vb = { ...VIEW }; this.applyView(); }
  applyView() { const { vb } = this; vb.x = Math.max(VIEW.x, Math.min(VIEW.x + VIEW.w - vb.w, vb.x)); vb.y = Math.max(VIEW.y, Math.min(VIEW.y + VIEW.h - vb.h, vb.y)); this.svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); this.svg.classList.toggle('is-near', vb.w < VIEW.w - 1); }

  /** Brightness 0 to 255 of LEDR0-17, LEDG0-8, then seven segments of HEX0 to HEX7. */
  lights(list) { this.order.forEach((l, i) => { const v = list ? list[i] : 0; if (v === l.v) return; l.v = v; l.e.setAttribute('opacity', v ? Math.max(.12, Math.sqrt(v / 255)).toFixed(2) : 0); }); }
  lamp(id, on) { this.svg.querySelector(`[data-lamp="${id}"]`).setAttribute('opacity', on ? 1 : 0); }
  /** Sets a switch, a key, power or RUN/PROG to how it stands now. */
  put(id, on) { const e = this.parts.get(id); e.classList.toggle('is-on', on); e.setAttribute(id.startsWith('KEY') ? 'aria-pressed' : 'aria-checked', on); if (id === 'power') this.svg.classList.toggle('is-off', !on); }
  /** What the LCD shows, or nothing. */
  screen(v) {
    let d = ''; const { x, y, dot, col, row: line } = LCD, w = (dot - .4).toFixed(1); if (v?.show) v.codes.forEach((c, i) => { const X = x + (i % 16) * col + .4, Y = y + (i >> 4) * line + .4, rows = shape(c, v.glyphs); if (v.cursor && i === v.at) rows[7] = 31; rows.forEach((bits, r) => { for (let k = 0; k < 5; k++) if (bits >> (4 - k) & 1) d += `M${(X + k * dot).toFixed(1)} ${(Y + r * 4.4).toFixed(1)}h${w}v4h-${w}z`; }); });
    this.ink.setAttribute('d', d); const g = this.parts.get('lcd'), say = v?.show ? [0, 16].map(i => String.fromCharCode(...v.codes.slice(i, i + 16)).trimEnd()).join(' / ') : 'blank'; g.setAttribute('aria-label', `LCD: ${say}`); g.classList.toggle('is-on', !!v?.power);
  }
}
