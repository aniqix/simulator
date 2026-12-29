// One right answer to each exercise, written for the tests.
module key_lights (input [3:0] KEY, output [3:0] LEDG); assign LEDG = ~KEY; endmodule
module stairs (input [1:0] SW, output LEDR); assign LEDR = SW[0] ^ SW[1]; endmodule
module two_of_three (input [2:0] SW, output LEDR); assign LEDR = (SW[0] & SW[1]) | (SW[0] & SW[2]) | (SW[1] & SW[2]); endmodule
module mirror (input [7:0] SW, output [7:0] LEDR); assign LEDR = {SW[0], SW[1], SW[2], SW[3], SW[4], SW[5], SW[6], SW[7]}; endmodule
module pick_pair (input [9:0] SW, output reg [1:0] LEDR); always @(*) case (SW[9:8]) 0: LEDR = SW[1:0]; 1: LEDR = SW[3:2]; 2: LEDR = SW[5:4]; default: LEDR = SW[7:6]; endcase endmodule
module highest (input [3:0] SW, output reg [2:0] LEDR); always @(*) if (SW[3]) LEDR = 3'b111; else if (SW[2]) LEDR = 3'b110; else if (SW[1]) LEDR = 3'b101; else if (SW[0]) LEDR = 3'b100; else LEDR = 0; endmodule
module adder (input [7:0] SW, output [4:0] LEDR); assign LEDR = SW[7:4] + SW[3:0]; endmodule
module compare (input [7:0] SW, output [2:0] LEDR); wire signed [3:0] a = SW[3:0], b = SW[7:4]; assign LEDR = {a < b, a == b, a > b}; endmodule
module digit (input [3:0] SW, output reg [6:0] HEX0); always @(*) case (SW) 0: HEX0 = 7'h40; 1: HEX0 = 7'h79; 2: HEX0 = 7'h24; 3: HEX0 = 7'h30; 4: HEX0 = 7'h19; 5: HEX0 = 7'h12; 6: HEX0 = 7'h02; 7: HEX0 = 7'h78; 8: HEX0 = 7'h00; 9: HEX0 = 7'h10; default: HEX0 = 7'h7f; endcase endmodule
module store (input [1:0] KEY, input [8:0] SW, output reg [7:0] LEDR); always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else if (SW[8]) LEDR <= SW[7:0]; endmodule
module count_nine (input [1:0] KEY, input SW, output reg [3:0] LEDR); always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else if (SW) LEDR <= (LEDR == 9) ? 0 : LEDR + 1; endmodule
module running (input [1:0] KEY, input SW, output reg [7:0] LEDR); always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 1; else LEDR <= SW ? {LEDR[0], LEDR[7:1]} : {LEDR[6:0], LEDR[7]}; endmodule
module one_key (input CLOCK_50, input [1:0] KEY, output reg LEDR); reg a, b, c; always @(posedge CLOCK_50) begin a <= KEY[1]; b <= a; c <= b; if (!KEY[0]) LEDR <= 0; else if (c && !b) LEDR <= ~LEDR; end endmodule
module odd_ones (input [1:0] KEY, input SW, output reg LEDR); always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else if (SW) LEDR <= ~LEDR; endmodule
module find_101 (input [1:0] KEY, input SW, output LEDR);
  reg [1:0] s; localparam NONE = 0, ONE = 1, TEN = 2, FOUND = 3; assign LEDR = s == FOUND;
  always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) s <= NONE; else case (s) NONE: s <= SW ? ONE : NONE; ONE: s <= SW ? ONE : TEN; TEN: s <= SW ? FOUND : NONE; FOUND: s <= SW ? ONE : TEN; endcase
endmodule
module traffic (input [1:0] KEY, output LEDG, output [1:0] LEDR); reg [2:0] t; always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) t <= 0; else t <= t + 1; assign LEDG = t < 4, LEDR = {t == 4, t > 4}; endmodule
