// One typical mistake for each exercise, named in the comment above it.
// logical not
module key_lights (input [3:0] KEY, output [3:0] LEDG);
assign LEDG = !KEY;
endmodule
// or
module stairs (input [1:0] SW, output LEDR);
assign LEDR = |SW;
endmodule
// exactly two
module two_of_three (input [2:0] SW, output LEDR);
assign LEDR = SW == 3 || SW == 5 || SW == 6;
endmodule
// halves
module mirror (input [7:0] SW, output [7:0] LEDR);
assign LEDR = {SW[3:0], SW[7:4]};
endmodule
// latch
module pick_pair (input [9:0] SW, output reg [1:0] LEDR);
always @(*) case (SW[9:8]) 0: LEDR = SW[1:0]; 1: LEDR = SW[3:2]; 2: LEDR = SW[5:4]; endcase
endmodule
// one hot
module highest (input [3:0] SW, output reg [2:0] LEDR);
always @(*) case (SW) 1: LEDR = 4; 2: LEDR = 5; 4: LEDR = 6; 8: LEDR = 7; default: LEDR = 0; endcase
endmodule
// no carry
module adder (input [7:0] SW, output [4:0] LEDR);
wire [3:0] s = SW[7:4] + SW[3:0]; assign LEDR = s;
endmodule
// unsigned
module compare (input [7:0] SW, output [2:0] LEDR);
assign LEDR = {SW[3:0] < SW[7:4], SW[3:0] == SW[7:4], SW[3:0] > SW[7:4]};
endmodule
// 8 above 9
module digit (input [3:0] SW, output [6:0] HEX0);
reg [6:0] on; always @(*) case (SW) 0: on = 7'b0111111; 1: on = 7'b0000110; 2: on = 7'b1011011; 3: on = 7'b1001111; 4: on = 7'b1100110; 5: on = 7'b1101101; 6: on = 7'b1111101; 7: on = 7'b0000111; 8: on = 7'b1111111; 9: on = 7'b1101111; default: on = 7'h7f; endcase assign HEX0 = ~on;
endmodule
// falling edge
module store (input [1:0] KEY, input [8:0] SW, output reg [7:0] LEDR);
always @(negedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else if (SW[8]) LEDR <= SW[7:0];
endmodule
// to 10
module count_nine (input [1:0] KEY, input SW, output reg [3:0] LEDR);
always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else if (SW) LEDR <= LEDR == 10 ? 0 : LEDR + 1;
endmodule
// shift out
module running (input [1:0] KEY, input SW, output reg [7:0] LEDR);
always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 1; else LEDR <= SW ? LEDR >> 1 : LEDR << 1;
endmodule
// both edges
module one_key (input CLOCK_50, input [1:0] KEY, output reg LEDR);
reg p; always @(posedge CLOCK_50) begin p <= KEY[1]; if (!KEY[0]) LEDR <= 0; else if (p != KEY[1]) LEDR <= ~LEDR; end
endmodule
// last bit
module odd_ones (input [1:0] KEY, input SW, output reg LEDR);
always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) LEDR <= 0; else LEDR <= SW;
endmodule
// no overlap
module find_101 (input [1:0] KEY, input SW, output LEDR);
reg [1:0] s; assign LEDR = s == 3; always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) s <= 0; else case (s) 0: s <= SW; 1: s <= SW ? 1 : 2; 2: s <= SW ? 3 : 0; 3: s <= SW; endcase
endmodule
// red 4
module traffic (input [1:0] KEY, output LEDG, output [1:0] LEDR);
reg [3:0] t; always @(posedge KEY[1] or negedge KEY[0]) if (!KEY[0]) t <= 0; else t <= t == 8 ? 0 : t + 1; assign LEDG = t < 4, LEDR = {t == 4, t > 4};
endmodule
