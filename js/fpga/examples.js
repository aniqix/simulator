// Short designs to start from, and the demo the board wakes up with. All of them are written for this site.
export const HEX7 = `// Shows a 4-bit value on one digit. A segment lights on 0.
module hex7 (
    input      [3:0] value,
    output reg [6:0] seg     // seg[0] is a, seg[6] is g
);
    always @(*)
        case (value)
            4'h0: seg = 7'b1000000;
            4'h1: seg = 7'b1111001;
            4'h2: seg = 7'b0100100;
            4'h3: seg = 7'b0110000;
            4'h4: seg = 7'b0011001;
            4'h5: seg = 7'b0010010;
            4'h6: seg = 7'b0000010;
            4'h7: seg = 7'b1111000;
            4'h8: seg = 7'b0000000;
            4'h9: seg = 7'b0010000;
            4'hA: seg = 7'b0001000;
            4'hB: seg = 7'b0000011;
            4'hC: seg = 7'b1000110;
            4'hD: seg = 7'b0100001;
            4'hE: seg = 7'b0000110;
            4'hF: seg = 7'b0001110;
        endcase
endmodule
`;
const lcdText = (a, b) => `// Writes two lines of text on the LCD, one character after another.
module lcd_text (
    input            clk,        // 50 MHz
    output reg [7:0] data,
    output reg       en,
    output reg       rs
);
    // 16 characters each; the first one is in the highest bits
    localparam [127:0] LINE1 = "${a.padEnd(16)}";
    localparam [127:0] LINE2 = "${b.padEnd(16)}";

    reg [20:0] wait_n = 0;       // counts the time between two bytes
    reg [5:0]  step   = 0;       // which byte is next
    reg [8:0]  word;             // {rs, data} of that byte

    always @(*)
        if (step < 4)
            case (step)
                0: word = 9'h038;        // 8 bits, two lines
                1: word = 9'h00C;        // display on, no cursor
                2: word = 9'h001;        // clear
                default: word = 9'h006;  // move right after each character
            endcase
        else if (step == 4)  word = 9'h080;                           // go to line 1
        else if (step < 21)  word = {1'b1, LINE1[8*(20 - step) +: 8]};
        else if (step == 21) word = 9'h0C0;                           // go to line 2
        else                 word = {1'b1, LINE2[8*(37 - step) +: 8]};

    // The first byte waits 40 ms for the LCD to wake up, the others 2 ms.
    wire [20:0] limit = (step == 0) ? 2_000_000 : 100_000;
    wire        last  = (wait_n == limit);

    always @(posedge clk)
        if (step < 38) begin
            wait_n <= last ? 0 : wait_n + 1;
            if (last) step <= step + 1;
            {rs, data} <= word;
            en <= (wait_n > limit - 100 && wait_n < limit - 50);  // a 1 us pulse, data steady around it
        end
endmodule
`;

const DIMMER = `// SW3 to SW0 set how bright LEDR0 is. The light is on for SW out of every 16 clocks,
// far too fast for the eye to see it blink.
module dimmer (
    input            CLOCK_50,
    input      [3:0] SW,
    output     [0:0] LEDR
);
    reg [3:0] count = 0;

    always @(posedge CLOCK_50)
        count <= count + 1;

    assign LEDR[0] = (count < SW);
endmodule
`, TB_DIMMER = `// Counts how many clocks out of 16 the light is on, for a few switch settings.
\`timescale 1ns/1ns
module tb_dimmer;
    reg        CLOCK_50 = 0;
    reg  [3:0] SW = 0;
    wire [0:0] LEDR;
    integer    on, errors = 0;

    dimmer dut (.CLOCK_50(CLOCK_50), .SW(SW), .LEDR(LEDR));

    always #10 CLOCK_50 = ~CLOCK_50;      // 20 ns for one clock, so 50 MHz

    task check(input [3:0] level);
        begin
            SW = level;
            on = 0;
            repeat (16) begin
                @(negedge CLOCK_50);      // read halfway between two rising edges
                if (LEDR[0]) on = on + 1;
            end
            $display("%0t ns: SW = %0d, on for %0d of 16 clocks", $time, SW, on);
            if (on != level) begin
                errors = errors + 1;
                $display("FAIL");
            end
        end
    endtask

    initial begin
        check(4);
        check(12);
        check(0);
        check(15);
        if (errors == 0) $display("PASS");
        $finish;
    end
endmodule
`;

const SEND = `// Sends the character on SW7 to SW0 to the terminal each time KEY1 is pressed.
// 115200 baud, so one bit lasts 50,000,000 / 115200 = 434 clocks.
module send_byte (
    input            CLOCK_50,
    input      [3:0] KEY,
    input      [7:0] SW,
    output reg       UART_TXD = 1,    // the line rests at 1
    output     [7:0] LEDR,
    output     [0:0] LEDG             // on while a byte is on its way
);
    localparam BIT = 434;

    // KEY1 goes through three registers; a change from 1 to 0 is one press
    reg [2:0] key = 3'b111;
    always @(posedge CLOCK_50)
        key <= {key[1:0], KEY[1]};
    wire press = key[2] & ~key[1];

    reg [9:0] frame;                  // stop bit, 8 data bits, start bit
    reg [3:0] left  = 0;              // bits still to send
    reg [8:0] count = 0;              // clocks spent on this bit

    always @(posedge CLOCK_50)
        if (left == 0) begin
            if (press) begin
                frame <= {1'b1, SW, 1'b0};
                left  <= 10;
                count <= 0;
            end
        end else begin
            UART_TXD <= frame[0];     // the lowest bit goes first
            if (count == BIT - 1) begin
                count <= 0;
                frame <= frame >> 1;
                left  <= left - 1;
            end else
                count <= count + 1;
        end

    assign LEDR = SW;
    assign LEDG[0] = (left != 0);
endmodule
`;

const VGA = `// Draws eight colour bars and a white square on a 640 x 480 monitor. KEY3 and KEY0 move the square.
module vga_bars (
    input            CLOCK_50,
    input      [3:0] KEY,
    output     [7:0] VGA_R, VGA_G, VGA_B,
    output reg       VGA_CLK = 0,         // the pixel clock, 25 MHz
    output           VGA_BLANK_N, VGA_SYNC_N, VGA_HS, VGA_VS
);
    always @(posedge CLOCK_50)
        VGA_CLK <= ~VGA_CLK;

    // x counts the 800 places of a line, y the 525 lines of a frame
    reg [9:0] x = 0, y = 0;
    always @(posedge CLOCK_50)
        if (VGA_CLK) begin
            x <= (x == 799) ? 0 : x + 1;
            if (x == 799)
                y <= (y == 524) ? 0 : y + 1;
        end

    // the picture comes first, then a gap, the sync pulse and one more gap
    wire   show        = (x < 640) && (y < 480);
    assign VGA_HS      = ~(x >= 656 && x < 752);
    assign VGA_VS      = ~(y >= 490 && y < 492);
    assign VGA_BLANK_N = show;
    assign VGA_SYNC_N  = 0;

    // the square moves only between two pictures, so it never tears
    reg [9:0] left = 288;
    always @(posedge CLOCK_50)
        if (VGA_CLK && x == 0 && y == 480) begin
            if (!KEY[3] && left > 0)
                left <= left - 4;
            else if (!KEY[0] && left < 576)
                left <= left + 4;
        end
    wire square = (x >= left) && (x < left + 64) && (y >= 368) && (y < 432);

    // each bar is 80 wide and mixes red, green and blue in its own way
    wire [9:0] bar  = x / 80;
    wire       bars = (y < 320);
    assign VGA_R = {8{show && (square || bars && !bar[1])}};
    assign VGA_G = {8{show && (square || bars && !bar[2])}};
    assign VGA_B = {8{show && (square || bars && !bar[0])}};
endmodule
`;

export const EXAMPLES = [
  { id: 'switches', name: 'Switches and lights', about: 'Each switch drives the red light above it.', files: { 'switches.v': `// Each switch drives the red light above it, each key a green light.
module switches (
    input  [17:0] SW,
    input  [3:0]  KEY,      // a pressed key reads 0
    output [17:0] LEDR,
    output [8:0]  LEDG
);
    assign LEDR      = SW;
    assign LEDG[3:0] = ~KEY;
    assign LEDG[8:4] = 0;
endmodule
` } },
  { id: 'blink', name: 'Blink', about: 'A counter divides the 50 MHz clock down to one blink a second.', files: { 'blink.v': `// LEDR0 changes every half second.
module blink (
    input         CLOCK_50,
    input  [0:0]  KEY,       // KEY0 pressed = reset
    output [0:0]  LEDR
);
    reg [24:0] count;
    reg        on;

    always @(posedge CLOCK_50 or negedge KEY[0])
        if (!KEY[0]) begin
            count <= 0;
            on    <= 0;
        end else if (count == 25_000_000 - 1) begin
            count <= 0;
            on    <= ~on;
        end else
            count <= count + 1;

    assign LEDR[0] = on;
endmodule
` } },
  { id: 'counter', name: 'Key counter', about: 'Counts the presses of KEY1 on two digits.', files: { 'counter.v': `// Counts the presses of KEY1 in hex. KEY0 sets it back to 0.
module counter (
    input        CLOCK_50,
    input  [1:0] KEY,
    output [6:0] HEX0, HEX1
);
    reg [2:0] key;           // KEY1 brought to our clock, oldest value on the left
    reg [7:0] count;

    wire press = key[2] & ~key[1];      // was up, is down

    always @(posedge CLOCK_50 or negedge KEY[0])
        if (!KEY[0]) begin
            key   <= 3'b111;
            count <= 0;
        end else begin
            key <= {key[1:0], KEY[1]};
            if (press) count <= count + 1;
        end

    hex7 low  (.value(count[3:0]), .seg(HEX0));
    hex7 high (.value(count[7:4]), .seg(HEX1));
endmodule
`, 'hex7.v': HEX7 } },
  { id: 'lcd', name: 'Text on the LCD', about: 'Sends the setup commands and two lines of text to the LCD.', files: { 'lcd_top.v': `// Two lines of text on the LCD. Change LINE1 and LINE2 in lcd_text.v.
module lcd_top (
    input        CLOCK_50,
    output [7:0] LCD_DATA,
    output       LCD_EN, LCD_RS, LCD_RW, LCD_ON
);
    assign LCD_ON = 1;       // power for the LCD
    assign LCD_RW = 0;       // always write

    lcd_text text (.clk(CLOCK_50), .data(LCD_DATA), .en(LCD_EN), .rs(LCD_RS));
endmodule
`, 'lcd_text.v': lcdText('Hello', 'from Verilog') } },
  { id: 'serial', name: 'Send a byte', about: 'KEY1 sends the character on SW7 to SW0 to the terminal. Set 01000001 for an A.', files: { 'send_byte.v': SEND } },
  { id: 'vga', name: 'VGA picture', about: 'Colour bars on the monitor, and a square that KEY3 and KEY0 move.', files: { 'vga_bars.v': VGA } },
  { id: 'testbench', name: 'Testbench', about: 'A dimmer for LEDR0 and a testbench that checks it.', press: 'Simulate', files: { 'dimmer.v': DIMMER, 'tb_dimmer.v': TB_DIMMER } },
];

/** What a new board shows: lights that run, one digit on every display, and a greeting. */
export const DEMO = { 'demo.v': `module demo (
    input         CLOCK_50,
    output [17:0] LEDR,
    output [8:0]  LEDG,
    output [6:0]  HEX0, HEX1, HEX2, HEX3, HEX4, HEX5, HEX6, HEX7,
    output [7:0]  LCD_DATA,
    output        LCD_EN, LCD_RS, LCD_RW, LCD_ON
);
    reg [29:0] count = 0;
    reg [2:0]  third = 3'b100;
    wire [6:0] seg;

    always @(posedge CLOCK_50) begin
        count <= count + 1;
        if (count[23:0] == 0) third <= {third[1:0], third[2]};
    end

    assign LEDR = {6{third}}, LEDG = {3{third}};
    hex7 digit (.value(count[28:25]), .seg(seg));
    assign {HEX7, HEX6, HEX5, HEX4, HEX3, HEX2, HEX1, HEX0} = {8{seg}};

    assign LCD_ON = 1, LCD_RW = 0;
    lcd_text text (.clk(CLOCK_50), .data(LCD_DATA), .en(LCD_EN), .rs(LCD_RS));
endmodule
`, 'hex7.v': HEX7, 'lcd_text.v': lcdText('Welcome to the', 'Altera DE2-115') };
