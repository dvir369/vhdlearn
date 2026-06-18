-- HIDDEN TESTBENCH (Lesson 5: "Sequential Logic - Memory and Clock").
-- Instantiates the student's entity `dff` and drives a free-running clock plus
-- rst, en, d so every variant (sync/async reset, enable, toggle) produces a
-- meaningful waveform. q is observed - it must change only on a rising clk edge.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal clk, rst, en, d, q : std_logic := '0';
begin
  dut : entity work.dff
    port map (clk => clk, rst => rst, en => en, d => d, q => q);

  -- free-running clock: rising edges at t = 5 ns, 15 ns, 25 ns, ...
  clk_gen : process
  begin
    clk <= '0'; wait for 5 ns;
    clk <= '1'; wait for 5 ns;
  end process;

  stim : process
  begin
    rst <= '1'; en <= '0'; d <= '0'; wait for 12 ns;   -- held in reset across the first edge
    rst <= '0'; en <= '1'; d <= '1'; wait for 20 ns;   -- enabled: capture 1
    d <= '0';                        wait for 20 ns;    -- capture 0
    en <= '0'; d <= '1';             wait for 20 ns;    -- enable low: hold / pause toggle
    en <= '1';                       wait for 20 ns;    -- resume
    rst <= '1';                      wait for 12 ns;    -- reset again
    rst <= '0';                      wait for 14 ns;
    wait;
  end process;
end architecture;
