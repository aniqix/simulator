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
