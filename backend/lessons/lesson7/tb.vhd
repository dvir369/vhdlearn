-- HIDDEN TESTBENCH (Lesson 7: "Finite State Machines").
-- Instantiates the student's entity `fsm` and drives a free-running clock plus
-- rst and en (the timer "tick"), holding en high so the machine cycles through
-- its states. lights (3-bit one-hot) is observed; internal state signals are
-- hidden by the scope-aware port filter.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal clk, rst, en : std_logic := '0';
  signal lights       : std_logic_vector(2 downto 0);
begin
  dut : entity work.fsm
    port map (clk => clk, rst => rst, en => en, lights => lights);

  -- free-running clock: rising edges at t = 5 ns, 15 ns, 25 ns, ...
  clk_gen : process
  begin
    clk <= '0'; wait for 5 ns;
    clk <= '1'; wait for 5 ns;
  end process;

  stim : process
  begin
    rst <= '1'; en <= '0'; wait for 12 ns;    -- reset to the start (Red)
    rst <= '0'; en <= '1'; wait for 130 ns;   -- tick every edge: cycle through states
    en <= '0';             wait for 20 ns;    -- pause: hold current state
    en <= '1';             wait for 60 ns;    -- resume cycling
    wait;
  end process;
end architecture;
