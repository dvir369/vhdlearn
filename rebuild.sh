#!/usr/bin/env bash
# =============================================================================
# One-shot fix + rebuild for the VHDL Lab backend.
# Run from the project root (the folder that contains docker-compose.yml):
#     bash rebuild.sh
# It rewrites Lesson 1's files to the correct AND-gate testbench, proves there
# is no stale `work.dff` left, then rebuilds the container from scratch.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")"

echo "==> [1/4] Writing the correct Lesson 1 testbench (AND gate)…"
mkdir -p backend/lessons/lesson1

cat > backend/lessons/lesson1/tb.vhd <<'EOF'
-- HIDDEN TESTBENCH (Lesson 1: "Hello Hardware: Your First Logic Gate").
library ieee;
use ieee.std_logic_1164.all;

entity tb is
end entity;

architecture sim of tb is
  signal a, b, q : std_logic := '0';
begin
  dut : entity work.logic_gate
    port map (a => a, b => b, q => q);

  stim : process
  begin
    a <= '0'; b <= '0'; wait for 10 ns;
    a <= '0'; b <= '1'; wait for 10 ns;
    a <= '1'; b <= '0'; wait for 10 ns;
    a <= '1'; b <= '1'; wait for 10 ns;
    wait;
  end process;
end architecture;
EOF

cat > backend/lessons/lesson1/lesson.json <<'EOF'
{
  "title": "Hello Hardware: Your First Logic Gate",
  "top": "tb",
  "std": "08",
  "stopTime": "50ns"
}
EOF

echo "==> Writing Lesson 0 (Anatomy of VHDL — the 'chip' skeleton)…"
mkdir -p backend/lessons/lesson0
cat > backend/lessons/lesson0/tb.vhd <<'EOF'
-- HIDDEN TESTBENCH (Lesson 0): drives a and b so the waveform has motion; q stays 0.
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
EOF
cat > backend/lessons/lesson0/lesson.json <<'EOF'
{
  "title": "Anatomy of VHDL",
  "top": "tb",
  "std": "08",
  "stopTime": "60ns"
}
EOF

echo "==> [2/4] Checking for any stale 'work.dff' anywhere in the project…"
if grep -rn "work\.dff" . 2>/dev/null; then
  echo "    ^ The lines above still reference work.dff. Lesson 1 is now fixed;"
  echo "      if any of those paths is a lesson testbench, it also needs updating."
else
  echo "    OK — no 'work.dff' references remain."
fi

echo "==> [3/4] Verifying Lesson 1 testbench instantiates work.logic_gate…"
grep -n "entity work\." backend/lessons/lesson1/tb.vhd

echo "==> [4/4] Rebuilding the container from scratch (no cache reuse)…"
docker compose down --remove-orphans || true
docker compose up --build --force-recreate
