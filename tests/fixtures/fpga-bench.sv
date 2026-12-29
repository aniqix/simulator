`timescale 1ns/1ns
module cnt #(parameter int W = 4) (input logic clk, rst, en, output logic [W-1:0] q, output logic full); always_ff @(posedge clk) if (rst) q <= '0; else if (en) q <= q + 1'b1; assign full = &q; endmodule
module b2;
 typedef enum logic [1:0] {A, B, C} st_t; st_t st = A; logic clk = 0, rst, en; logic [2:0] q; logic full; int hits = 0; logic [7:0] y, k; logic [3:0] sel = 2; bit two; byte signed bb; shortint sh; longint ll;
 cnt #(.W(3)) dut (.*); always #5 clk = ~clk;
 always_comb begin y = 0; for (int i = 0; i < 4; i++) y[i] = q[i % 3] ^ sel[i]; end always_comb k = 8'd3; always @(posedge clk) begin st <= st == C ? A : st_t'(st + 1); if (full) hits++; end
 function automatic int fib(int n); return n < 2 ? n : fib(n - 1) + fib(n - 2); endfunction
 task automatic pulse(input int n, output int t0); int start = $time; en = 1; repeat (n) @(negedge clk); en = 0; t0 = $time - start; endtask
 initial begin int t; rst = 1; en = 0; $display("k=%0d y=%b", k, y); #1 $display("k=%0d y=%b", k, y); @(negedge clk) rst = 0; pulse(4, t); $display("%0d %0d q=%0d", t, $time, q); pulse(3, t); $display("%0d q=%0d full=%b", t, q, full); pulse(9, t); $display("%0d q=%0d hits=%0d st=%0d", t, q, hits, st);
  $display("fib %0d", fib(12)); two = 1'bx; bb = 200; sh = 70000; ll = 64'd1 << 40; $display("%b %0d %0d %0d", two, bb, sh, ll); for (int i = 0; i < 10; i++) begin if (i != 2 && i < 5) $write("%0d ", i); end $display("");
  fork begin #10 $display("a %0t", $time); end begin #20 $display("b %0t", $time); end join_any $display("any %0t", $time); fork #7 $display("bg %0t", $time); join_none $display("none %0t", $time); #30; $display("%s", st == A ? "A" : "not A"); $finish; end
endmodule
