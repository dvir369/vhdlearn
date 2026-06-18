-- HIDDEN TESTBENCH (Lesson 4: "Processes and Sequential Statements").
-- Instantiates the student's entity `alu` and steps the 2-bit op select through
-- all four operations while holding a, b steady. The VCD is produced at runtime
-- via GHDL's --vcd flag; the scope-aware parser shows a, b, op, y as hex buses.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, y : std_logic_vector(3 downto 0) := (others => '0');
  signal op      : std_logic_vector(1 downto 0) := (others => '0');
begin
  dut : entity work.alu
    port map (a => a, b => b, op => op, y => y);

  stim : process
  begin
    a <= "1100"; b <= "1010"; op <= "00"; wait for 20 ns;   -- a and b = 1000
    op <= "01"; wait for 20 ns;                             -- a or  b = 1110
    op <= "10"; wait for 20 ns;                             -- a xor b = 0110
    op <= "11"; wait for 20 ns;                             -- not a   = 0011
    a <= "0110"; b <= "0011"; op <= "10"; wait for 20 ns;   -- a xor b = 0101
    wait;
  end process;
end architecture;
