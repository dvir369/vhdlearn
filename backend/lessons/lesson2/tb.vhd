-- HIDDEN TESTBENCH (Lesson 2: "Combinational Logic and Buses").
-- Instantiates the student's entity `mux2` and drives two 4-bit buses a, b plus the
-- select line sel. The VCD is produced at runtime via GHDL's --vcd flag; the scope-aware
-- parser shows the ports a, b, sel, y as hex buses.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, y : std_logic_vector(3 downto 0) := (others => '0');
  signal sel     : std_logic := '0';
begin
  dut : entity work.mux2
    port map (a => a, b => b, sel => sel, y => y);

  stim : process
  begin
    a <= "1010"; b <= "0101";            -- a = A, b = 5
    sel <= '0'; wait for 20 ns;          -- pick a
    sel <= '1'; wait for 20 ns;          -- pick b
    a <= "1100"; b <= "0011";            -- a = C, b = 3
    sel <= '0'; wait for 20 ns;          -- pick a
    sel <= '1'; wait for 20 ns;          -- pick b
    wait;
  end process;
end architecture;
