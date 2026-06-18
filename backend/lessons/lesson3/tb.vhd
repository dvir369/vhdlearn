-- HIDDEN TESTBENCH (Lesson 3: "Combinational Building Blocks").
-- Instantiates the student's entity `adder4` and drives the two 4-bit operands
-- a, b plus the carry-in cin. The VCD is produced at runtime via GHDL's --vcd
-- flag; the scope-aware parser shows the ports a, b, sum as hex buses and
-- cin, cout as single bits.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, sum : std_logic_vector(3 downto 0) := (others => '0');
  signal cin, cout : std_logic := '0';
begin
  dut : entity work.adder4
    port map (a => a, b => b, cin => cin, sum => sum, cout => cout);

  stim : process
  begin
    a <= "0011"; b <= "0010"; cin <= '0'; wait for 20 ns;   -- 3 + 2     = 5
    a <= "0011"; b <= "0010"; cin <= '1'; wait for 20 ns;   -- 3 + 2 + 1 = 6
    a <= "1001"; b <= "1000"; cin <= '0'; wait for 20 ns;   -- 9 + 8     = 17 -> sum 1, carry 1
    a <= "1111"; b <= "0001"; cin <= '0'; wait for 20 ns;   -- 15 + 1    = 16 -> sum 0, carry 1
    a <= "0101"; b <= "1010"; cin <= '1'; wait for 20 ns;   -- 5 + 10 +1 = 16 -> sum 0, carry 1
    wait;
  end process;
end architecture;
