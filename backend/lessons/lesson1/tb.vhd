-- HIDDEN TESTBENCH (Lesson 1: "Hello Hardware: Your First Logic Gate").
-- Instantiates the student's entity `logic_gate` and drives every combination
-- of inputs a and b. The VCD is produced at runtime via GHDL's --vcd flag.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, q : std_logic := '0';
begin
  dut : entity work.logic_gate
    port map (a => a, b => b, q => q);

  stim : process
  begin
    a <= '0'; b <= '0'; wait for 10 ns;   -- 0 0
    a <= '0'; b <= '1'; wait for 10 ns;   -- 0 1
    a <= '1'; b <= '0'; wait for 10 ns;   -- 1 0
    a <= '1'; b <= '1'; wait for 10 ns;   -- 1 1
    wait;
  end process;
end architecture;
