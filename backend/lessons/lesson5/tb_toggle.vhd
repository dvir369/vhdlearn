-- BEHAVIORAL GRADING TB (Lesson 5, Challenge 3 "toggle flip-flop").
-- Drives the student's dff and checks the ACTUAL toggle behaviour, not the source
-- text: q must clear on reset, invert on every enabled clock edge, and hold when
-- disabled. Any correct implementation passes (q <= not q, q <= q xor '1', ...);
-- a non-toggling design (e.g. a plain D flip-flop, or dead `not q`) fails.
-- severity error => reports the violation but does NOT abort, so the waveform
-- still renders (backend runs with --assert-level=failure).
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal clk, rst, en, d : std_logic := '0';
  signal q : std_logic;
begin
  dut : entity work.dff
    port map (clk => clk, rst => rst, en => en, d => d, q => q);

  clk <= not clk after 5 ns;

  check : process
    variable prev : std_logic;
  begin
    -- reset must clear the output
    rst <= '1'; en <= '0'; d <= '0';
    wait until rising_edge(clk); wait for 1 ns;
    assert q = '0' report "after reset, q must be 0" severity error;

    -- each enabled clock edge must invert q
    rst <= '0'; en <= '1';
    for i in 1 to 6 loop
      prev := q;
      wait until rising_edge(clk); wait for 1 ns;
      assert q = (not prev) report "q must toggle on each enabled clock edge" severity error;
    end loop;

    -- with the enable low, the output must hold
    en <= '0';
    prev := q;
    wait until rising_edge(clk); wait for 1 ns;
    assert q = prev report "q must hold its value while en = '0'" severity error;

    wait;
  end process;
end architecture;
