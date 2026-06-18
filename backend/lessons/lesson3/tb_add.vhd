-- BEHAVIORAL GRADING TB (Lesson 3, Challenge 3 "ripple-carry adder").
-- Drives the student's adder4 through targeted a/b/cin vectors (chosen to exercise
-- carry propagation: 15+1, 8+8, 15+15, ...) and asserts sum/cout actually equal
-- a + b + cin. This catches a wrong carry chain that the old regex (which only
-- checked that xor/and/or APPEAR) would pass. severity error => reports but does
-- not abort, so the waveform still renders.
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, sum : std_logic_vector(3 downto 0) := (others => '0');
  signal cin, cout : std_logic := '0';
  type vec_t is array (0 to 2) of integer;
  type vec_arr is array (natural range <>) of vec_t;
  constant V : vec_arr := (
    (0, 0, 0), (1, 2, 0), (3, 4, 1), (15, 1, 0), (15, 0, 1), (8, 8, 0),
    (15, 15, 1), (7, 8, 0), (9, 6, 1), (5, 10, 0), (14, 1, 1), (0, 15, 1),
    (12, 3, 0), (6, 9, 1), (15, 15, 0), (1, 1, 0)
  );
begin
  dut : entity work.adder4
    port map (a => a, b => b, cin => cin, sum => sum, cout => cout);

  check : process
    variable exp : unsigned(4 downto 0);
  begin
    for i in V'range loop
      a   <= std_logic_vector(to_unsigned(V(i)(0), 4));
      b   <= std_logic_vector(to_unsigned(V(i)(1), 4));
      cin <= '0' when V(i)(2) = 0 else '1';
      wait for 2 ns;
      exp := ('0' & to_unsigned(V(i)(0), 4)) + to_unsigned(V(i)(1), 4) + V(i)(2);
      assert unsigned(sum) = exp(3 downto 0)
        report "sum is wrong: the adder does not compute a + b + cin"
        severity error;
      assert cout = exp(4)
        report "cout is wrong: the carry-out does not match a + b + cin"
        severity error;
    end loop;
    wait;
  end process;
end architecture;
