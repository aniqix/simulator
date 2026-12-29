module s_enum(input logic clk, rst_n, input logic go, input logic [3:0] n, output logic [3:0] left, output logic busy, output logic [1:0] st);
  typedef enum logic [1:0] { IDLE, RUN = 2, DONE } state_t; state_t state, next; assign st = state;
  always_ff @(posedge clk or negedge rst_n) if (!rst_n) begin state <= IDLE; left <= '0; end else begin state <= next; if (state == IDLE && go) left <= n; else if (state == RUN) left <= left - 1; end
  always_comb begin next = state; busy = 1'b0; unique case (state) IDLE: if (go) next = RUN; RUN: begin busy = 1'b1; if (left <= 1) next = DONE; end DONE: next = IDLE; default: next = IDLE; endcase end
endmodule
module s_loop(input logic clk, rst_n, input logic [15:0] d, output logic [15:0] rev, output logic [4:0] ones, output logic [7:0] acc);
  always_comb begin ones = 0; for (int i = 0; i < 16; i++) begin rev[i] = d[15 - i]; if (!d[i]) continue; ones += 1; end end
  function automatic logic [7:0] mix(input logic [7:0] a, b); logic [7:0] t; t = a ^ b; if (t == 0) return 8'hff; return t; endfunction
  always_ff @(posedge clk) acc <= rst_n ? mix(acc, d[7:0]) : '1;
endmodule
module s_top(input logic clk, rst_n, input logic [3:0] a, b, output logic [4:0] y, output logic [3:0] z);
  logic [3:0] x; s_add add(.x(a), .y); s_and u(.*); assign x = b; 
endmodule
module s_add(input logic [3:0] x, output logic [4:0] y); assign y = 5'(x) + 5'd3; endmodule
module s_and(input logic [3:0] a, x, output logic [3:0] z); assign z = a & x; endmodule
