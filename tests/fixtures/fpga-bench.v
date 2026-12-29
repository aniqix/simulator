`timescale 1ns/1ps
// a handshake, a bus with two drivers, tasks that wait, disable, repeat, while, functions, memory file, gates with delay
module mem(input clk, input we, input oe, input [3:0] a, inout [7:0] d); reg [7:0] m [0:15]; initial $readmemh("m.hex", m); assign d = oe ? m[a] : 8'bz; always @(posedge clk) if (we) m[a] <= d; endmodule
module fsm(input clk, input rst_n, input go, output reg busy, output reg [2:0] n);
 localparam IDLE = 0, RUN = 1; reg st; always @(posedge clk or negedge rst_n) if (!rst_n) begin st <= IDLE; busy <= 0; n <= 0; end else case (st) IDLE: if (go) begin st <= RUN; busy <= 1; n <= 5; end RUN: if (n == 1) begin st <= IDLE; busy <= 0; n <= 0; end else n <= n - 1; endcase endmodule
module fa(input a, b, c, output s, co); wire x, y, z; xor #2 (x, a, b); xor #2 (s, x, c); and #(1,3) (y, a, b); and #1 (z, x, c); or #1 (co, y, z); endmodule
module b1;
 reg clk = 0, we = 0, oe = 0, rst_n = 1, go = 0, tdrv = 0; reg [3:0] a = 0; reg [7:0] td; wire [7:0] d; assign d = tdrv ? td : 8'hzz; wire busy; wire [2:0] n; integer i, errors, tries; reg [7:0] got; reg [2:0] v; wire s, co; reg [8*6:1] name;
 mem u1(.clk(clk), .we(we), .oe(oe), .a(a), .d(d)); fsm u2(clk, rst_n, go, busy, n); fa u3(v[0], v[1], v[2], s, co);
 always #5 clk = ~clk;
 task write(input [3:0] ad, input [7:0] x); begin @(negedge clk); a = ad; td = x; tdrv = 1; we = 1; @(negedge clk); we = 0; tdrv = 0; end endtask
 task read; input [3:0] ad; output [7:0] x; begin @(negedge clk) a = ad; oe = 1; #1 x = d; @(posedge clk) #1; oe = 0; end endtask
 function [7:0] twist; input [7:0] x; integer k; begin for (k = 0; k < 8; k = k + 1) twist[k] = x[7 - k]; end endfunction
 always @(d) $display("%0t bus %h", $time, d);
 always @(busy) if ($time > 0) $display("%0t busy %b n=%0d", $time, busy, n);
 always @(s or co) $strobe("%0t v=%b s=%b co=%b", $time, v, s, co);
 initial begin
  errors = 0; name = "abc"; $display("[%s] [%0s] [%10s]", name, name, name); $display("%b", twist(8'b00010111));
  #2 rst_n = 0; #20 rst_n = 1; write(3, 8'h5a); write(4'd9, twist(8'h01)); for (i = 0; i < 12; i = i + 3) begin read(i, got); $display("m[%0d]=%h", i, got); if (got !== i * 16 + i && i != 3 && i != 9) errors = errors + 1; end
  oe = 1; tdrv = 1; td = 8'h0f; a = 5; #1 $display("clash %b", d); oe = 0; tdrv = 0; #1 $display("free %b", d);
  @(negedge clk) go = 1; @(posedge busy); go = 0; tries = 0; while (busy) begin @(negedge clk); tries = tries + 1; end $display("%0t took %0d", $time, tries);
  for (i = 0; i < 8; i = i + 1) begin v = i; #10; end
  begin : search for (i = 0; i < 16; i = i + 1) begin if (u1.m[i] == 8'h77) disable search; end end $display("found at %0d", i);
  fork : race begin repeat (3) @(posedge clk); $display("%0t clocks", $time); disable race; end begin #1000 $display("never"); end join $display("%0t after race", $time);
  wait (clk == 0); $display("%0t low", $time); $display("errors %0d", errors); #3.5 $display("%0t %f", $time, $realtime); $finish;
 end
endmodule
