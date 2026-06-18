-- HIDDEN TESTBENCH (Lesson 6: "Registers, Counters, and Timing").
-- Instantiates the student's entity `counter` and drives a free-running clock plus
-- en/load/dir/din so every variant (up-counter, loadable, up/down, clock divider)
-- produces a meaningful waveform. q (4-bit) and tc are observed.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal clk, rst, en, load, dir, tc : std_logic := '0';
  signal din, q                      : std_logic_vector(3 downto 0) := (others => '0');
begin
  dut : entity work.counter
    port map (clk => clk, rst => rst, en => en, load => load,
              dir => dir, din => din, q => q, tc => tc);

  -- free-running clock: rising edges at t = 5 ns, 15 ns, 25 ns, ...
  clk_gen : process
  begin
    clk <= '0'; wait for 5 ns;
    clk <= '1'; wait for 5 ns;
  end process;

  stim : process
  begin
    rst <= '1'; en <= '0'; load <= '0'; dir <= '1'; din <= "0011"; wait for 12 ns;  -- reset
    rst <= '0'; en <= '1';                                          wait for 70 ns;  -- count up
    load <= '1';                                                    wait for 10 ns;  -- load din (=3)
    load <= '0';                                                    wait for 40 ns;  -- continue
    dir <= '0';                                                     wait for 50 ns;  -- count down
    dir <= '1';                                                     wait for 30 ns;  -- up again
    wait;
  end process;
end architecture;
