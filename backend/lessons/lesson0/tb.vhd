-- HIDDEN TESTBENCH (Lesson 0): toggles a and b so the waveform shows motion; q stays 0.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, q : std_logic := '0';
begin
  dut : entity work.chip
    port map (a => a, b => b, q => q);

  stim : process
  begin
    a <= '0'; b <= '0'; wait for 10 ns;
    a <= '1'; b <= '0'; wait for 10 ns;
    a <= '1'; b <= '1'; wait for 10 ns;
    a <= '0'; b <= '1'; wait for 10 ns;
    a <= '0'; b <= '0'; wait for 10 ns;
    wait;
  end process;
end architecture;
