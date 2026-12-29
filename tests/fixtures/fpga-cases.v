// Small designs that each lean on one part of the language. verilog-check compares them with Icarus Verilog.
`define WIDE 12
module c_count(input clk, rst_n, input en, input [3:0] d, output reg [3:0] q, output wrap);
  assign wrap = &q & en;
  always @(posedge clk or negedge rst_n) if (!rst_n) q <= 0; else if (en) q <= q + d;
endmodule

module c_swap(input clk, rst_n, input [7:0] d, output reg [7:0] a, b, output reg [7:0] c);
  reg [7:0] t;
  always @(posedge clk) if (!rst_n) begin a <= 1; b <= 2; end else begin a <= b; b <= a ^ d; end
  always @(posedge clk) begin t = d + 1; t = t << 1; c <= t; if (!rst_n) c <= 0; end
endmodule

module c_mem(input clk, rst_n, input we, input [1:0] be, input [3:0] wa, ra, input [15:0] d, output reg [15:0] q, output [15:0] now);
  reg [15:0] m [0:15]; integer i;
  initial for (i = 0; i < 16; i = i + 1) m[i] = i * 257;
  assign now = m[ra];
  always @(posedge clk) begin if (we) begin if (be[0]) m[wa][7:0] <= d[7:0]; if (be[1]) m[wa][15:8] <= d[15:8]; end q <= m[ra]; end
endmodule

module c_fill(input clk, rst_n, input [2:0] s, input [39:0] d, output reg [39:0] q);
  reg [39:0] m [7:0]; integer k;
  always @(posedge clk or negedge rst_n) if (!rst_n) begin for (k = 0; k < 8; k = k + 1) m[k] <= 0; q <= 0; end
    else begin for (k = 7; k > 0; k = k - 1) m[k] <= m[k-1]; m[0] <= d; q <= m[s]; end
endmodule

module c_grid(input clk, rst_n, input [1:0] r, input [2:0] c, input [4:0] d, output [4:0] q);
  reg [4:0] g [0:3][0:7]; integer i, j;
  initial for (i = 0; i < 4; i = i + 1) for (j = 0; j < 8; j = j + 1) g[i][j] = i * 8 + j;
  always @(posedge clk) g[r][c] <= d; assign q = g[c[1:0]][{r, c[2]}];
endmodule

module c_ripple(input clk, rst_n, output [3:0] q);
  wire [4:0] c; assign c[0] = clk; assign q = c[4:1]; genvar i;
  generate for (i = 0; i < 4; i = i + 1) begin : ff reg t; always @(negedge c[i] or negedge rst_n) if (!rst_n) t <= 0; else t <= ~t; assign c[i+1] = t; end endgenerate
endmodule

module c_divide(input clk, rst_n, input [7:0] d, output reg [7:0] fast, slow, output reg tick);
  reg [1:0] n; wire half = n[1];
  always @(posedge clk or negedge rst_n) if (!rst_n) begin n <= 0; fast <= 0; end else begin n <= n + 1; fast <= fast + d; end
  always @(posedge half or negedge rst_n) if (!rst_n) slow <= 0; else slow <= fast;
  always @(negedge half or negedge rst_n) if (!rst_n) tick <= 0; else tick <= ~tick;
endmodule

module c_blockclk(input clk, rst_n, input [7:0] d, output reg [7:0] q, r, output reg k);
  always @(posedge clk or negedge rst_n) if (!rst_n) begin k = 0; q <= 0; end else begin k = ~k; q <= q + d; end
  always @(posedge k or negedge rst_n) if (!rst_n) r <= 0; else r <= q;
endmodule

module c_gated(input clk, rst_n, input en, input [3:0] d, output reg [3:0] q, output reg [3:0] n);
  reg hold; always @(clk or en) if (!clk) hold = en; wire g = clk & hold;
  always @(posedge g or negedge rst_n) if (!rst_n) q <= 0; else q <= q + d;
  always @(negedge clk or negedge rst_n) if (!rst_n) n <= 0; else n <= q ^ d;
endmodule

module c_latch(input clk, rst_n, input g, input [5:0] d, output reg [5:0] q, output reg [1:0] s);
  always @(*) if (!rst_n) q = 0; else if (g) q = d;
  always @(*) begin s = 2'b01; case (d[1:0]) 2'd0: s = 2'd3; 2'd2: s[1] = d[3]; endcase end
endmodule

module c_sr(input clk, rst_n, input s_n, r_n, output q, qn);
  nand a(q, s_n, qn), b(qn, r_n & rst_n, q);
endmodule

module c_adder(input clk, rst_n, input [`WIDE-1:0] a, b, input ci, output [`WIDE-1:0] s, output co, output [12:0] same);
  wire [`WIDE:0] c; assign c[0] = ci; assign co = c[`WIDE]; genvar i;
  for (i = 0; i < `WIDE; i = i + 1) begin : bitslice c_full f(.a(a[i]), .b(b[i]), .c(c[i]), .s(s[i]), .co(c[i+1])); end
  wire [12:0] k; assign k[0] = ci; assign k[12:1] = (a & b) | (a & k[11:0]) | (b & k[11:0]); assign same = {k[12], a ^ b ^ k[11:0]};
endmodule
module c_full(input a, b, c, output s, co); wire x, y, z; xor g1(x, a, b), g2(s, x, c); and g3(y, a, b), g4(z, x, c); or g5(co, y, z); endmodule

module c_signed(input clk, rst_n, input signed [7:0] a, b, input signed [15:0] c, output reg signed [23:0] acc, output signed [15:0] p, output [2:0] cmp, output signed [15:0] sh);
  assign p = a * b, cmp = {a < b, a < 8'sd10, $unsigned(a) < b}, sh = (c >>> a[2:0]) + (c / 3) - (c % 5);
  always @(posedge clk or negedge rst_n) if (!rst_n) acc <= 0; else acc <= acc + p;
endmodule

module c_priority(input clk, rst_n, input [7:0] r, output reg [3:0] n, output reg [3:0] m, output reg [2:0] first);
  always @(*) casez (r) 8'b1???????: n = 7; 8'b01??????: n = 6; 8'b001?????: n = 5; 8'b0001????: n = 4; 8'b00001???: n = 3; 8'b000001??: n = 2; 8'b0000001?: n = 1; 8'b00000001: n = 0; default: n = 8; endcase
  always @(*) casex (r[3:0]) 4'b1xxx: m = 3; 4'b01xx: m = 2; 4'b001x: m = 1; default: m = 0; endcase
  integer i; always @(*) begin : find first = 0; for (i = 0; i < 8; i = i + 1) if (r[i]) begin first = i; disable find; end end
endmodule

module c_task(input clk, rst_n, input [3:0] a, b, output reg [6:0] x, y, output reg [4:0] ones, output [7:0] f);
  task show(input [3:0] v, output [6:0] s); begin case (v) 0: s = 7'h40; 1: s = 7'h79; 2: s = 7'h24; 9: s = 7'h10; default: s = {3'b101, v}; endcase end endtask
  function [4:0] count; input [7:0] v; integer i; begin count = 0; for (i = 0; i < 8; i = i + 1) count = count + v[i]; end endfunction
  function [7:0] fact(input [2:0] n); integer k; begin fact = 1; for (k = 1; k < 8; k = k + 1) if (k <= n) fact = fact * k; end endfunction
  always @(*) begin show(a, x); show(b, y); end
  always @(posedge clk) if (!rst_n) ones <= 0; else ones <= count({a, b});
  assign f = fact(a[2:0] % 6);
endmodule

module c_shift(input clk, rst_n, input d, input [5:0] n, output reg [79:0] q, output [7:0] w, output reg [9:0] lfsr);
  always @(posedge clk or negedge rst_n) if (!rst_n) begin q <= 80'h1234_5678_9abc_def0_0f1e; lfsr <= 1; end else begin q <= {q[78:0], d ^ q[79]}; lfsr <= {lfsr[8:0], lfsr[9] ^ lfsr[6]}; end
  assign w = q >> n;
endmodule

module c_parts(input clk, rst_n, input [2:0] i, input [3:0] d, output reg [31:0] q, output reg [0:7] up, output [3:0] r, output [1:0] t);
  always @(posedge clk or negedge rst_n) if (!rst_n) begin q <= 0; up <= 0; end else begin q[{i, 2'b00} +: 4] <= d; up[i] <= d[0]; up[0:1] <= d[3:2]; end
  assign r = q[{i, 2'b11} -: 4], t = up[2:3];
endmodule

module c_params #(parameter W = 4, parameter [W-1:0] START = 4'd9, parameter STEP = START / 2) (input clk, rst_n, output reg [W-1:0] q, output [7:0] info);
  localparam TOP = (1 << W) - 1; always @(posedge clk or negedge rst_n) if (!rst_n) q <= START; else if (q > TOP - STEP) q <= 0; else q <= q + STEP; assign info = {TOP[3:0], STEP[3:0]};
endmodule
module c_hier(input clk, rst_n, input [7:0] d, output [5:0] a, output [3:0] b, output [7:0] i1, i2, output [7:0] sum, output parity);
  c_params #(6, 40) u1(clk, rst_n, a, i1); c_params #(.STEP(3)) u2(.clk(clk), .rst_n(rst_n), .q(b), .info(i2));
  assign sum = u1.q + u2.q + d; generate if (u1_big) assign parity = ^sum; else assign parity = 0; endgenerate localparam u1_big = 1;
endmodule

module c_fsm(input clk, rst_n, input a, output reg [2:0] state, output reg seen);
  localparam IDLE = 0, S1 = 1, S11 = 2, S110 = 3, S1101 = 4; reg [2:0] next;
  always @(posedge clk or negedge rst_n) if (!rst_n) state <= IDLE; else state <= next;
  always @(*) begin next = state; seen = 0; case (state) IDLE: if (a) next = S1; S1: next = a ? S11 : IDLE; S11: if (!a) next = S110; S110: next = a ? S1101 : IDLE; S1101: begin seen = 1; next = a ? S11 : IDLE; end default: next = IDLE; endcase end
endmodule

module c_wide(input clk, rst_n, input [63:0] a, input [31:0] b, output reg [63:0] s, output [31:0] hi, output [95:0] p, output less, output [63:0] m);
  always @(posedge clk or negedge rst_n) if (!rst_n) s <= 0; else s <= s + a; assign hi = s[63:32] ^ s, p = a * b, less = a[31:0] < b, m = {b, b} & ~a | 64'hffff;
endmodule

module c_split(input clk, rst_n, input [7:0] d, output reg [7:0] q, output [8:0] sum, output co, output [3:0] lo);
  always @(posedge clk) q[3:0] <= rst_n ? d[7:4] : 0; always @(posedge clk) q[7:4] <= rst_n ? q[3:0] : 0;
  assign {co, lo} = q[3:0] + d[3:0], sum = q + d; 
endmodule
