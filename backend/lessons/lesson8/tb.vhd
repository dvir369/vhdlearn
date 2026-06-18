-- HIDDEN TESTBENCH (Lesson 8: "Structural Design and Hierarchy").
-- Instantiates the student's top-level `traffic_top` and drives only clk and rst.
-- Everything else (the timer + FSM sub-components and their wiring) lives inside
-- the hierarchy; the scope-aware port filter shows only the top's ports.
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal clk, rst : std_logic := '0';
  signal lights   : std_logic_vector(2 downto 0);
begin
  dut : entity work.traffic_top
    port map (clk => clk, rst => rst, lights => lights);

  -- free-running clock: rising edges at t = 5 ns, 15 ns, 25 ns, ...
  clk_gen : process
  begin
    clk <= '0'; wait for 5 ns;
    clk <= '1'; wait for 5 ns;
  end process;

  stim : process
  begin
    rst <= '1'; wait for 12 ns;    -- reset the whole system
    rst <= '0'; wait for 248 ns;   -- let the timer pace the FSM through several states
    wait;
  end process;
end architecture;
