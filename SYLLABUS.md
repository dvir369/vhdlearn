Lesson 1 - Logic Gates
(The basic building block: single combinational logic)
1.1 Introduction to gates: AND, OR, NOT
1.2 The std_logic type and single signal
1.3 Concurrent assignment (<=)
1.4 Writing the first gate: entity + architecture for AND gate
1.5 Running simulation and reading the waveform (with a ready testbench)
1.6 Additional gates: NAND, NOR, XOR, XNOR
1.7 Combining gates into a single logic expression
1.8 Exercises: Building a gate using other gates

Lesson 2 - Combinational Logic and Buses
(Working with groups of bits, not just a single bit)
2.1 Boolean expressions and operator precedence
2.2 std_logic_vector - bit array / bus
2.3 Bit and range access (indexing & slicing)
2.4 Concatenation with &
2.5 Conditional assignment (when/else)
2.6 Selected assignment (with/select)
2.7 Building a 2-to-1 multiplexer
2.8 Exercises

Lesson 3 - Combinational Building Blocks
(Classic components used in every circuit)
3.1 Decoder, e.g., 2-to-4
3.2 Encoder
3.3 Wider multiplexers
3.4 Comparator
3.5 Half adder
3.6 Full adder
3.7 Building a ripple-carry adder from full adders
3.8 Exercises

Lesson 4 - Processes and Sequential Statements
(Transitioning from concurrent to sequential thinking - foundation for everything ahead)
4.1 Introduction to the process
4.2 Sensitivity list
4.3 signals vs. variables
4.4 if inside a process
4.5 case inside a process
4.6 Recreating combinational logic using a process
4.7 Common pitfall: unintentional latch
4.8 Exercises

Lesson 5 - Sequential Logic (Memory and Clock)
(The moment the circuit begins to "remember")
5.1 What is sequential logic? State and memory
5.2 The clock signal
5.3 Latch vs. flip-flop
5.4 D flip-flop and rising_edge
5.5 Asynchronous vs. synchronous reset
5.6 The enable signal
5.7 Reading the waveform of a sequential circuit
5.8 Exercises

Lesson 6 - Registers, Counters, and Timing
(Building the timer needed for the traffic light)
6.1 Multi-bit register
6.2 Shift register
6.3 Basic up-counter
6.4 Up/down and loadable counter
6.5 Counting to a target value (terminal count)
6.6 Building a clock divider / timer - critical for traffic light timing
6.7 Exercises

Lesson 7 - Finite State Machines (FSM)
(The heart of the traffic light controller)
7.1 What is an FSM? States, transitions, Moore vs. Mealy
7.2 State diagram
7.3 State encoding with enumerated types (type ... is (...))
7.4 The classic 2 or 3 processes pattern for FSM
7.5 Next-state logic
7.6 Output logic
7.7 Full example: simple controller or sequence detector
7.8 Exercises

Lesson 8 - Structural Design and Hierarchy
(Connecting small components into one system - exactly what the project requires)
8.1 Components and component declaration
8.2 Instantiating components with port map
8.3 Building a hierarchical design
8.4 generic - design parameterization
8.5 generate statement
8.6 packages for reusable declarations
8.7 Exercises

Lesson 9 - Testbenches and Verification
(Now you write what you received ready-made until now)
9.1 Why do we test? Introduction to the testbench
9.2 A testbench has no ports
9.3 Clock generation in a testbench
9.4 Stimulus injection (wait, after)
9.5 Self-checking testbench with assert
9.6 Reading simulation results
9.7 Code for simulation vs. synthesizable code
9.8 Exercises

Lesson 10 - Final Project: Traffic Light Controller
(Putting it all together)
10.1 Project overview and requirements
10.2 Designing the state diagram (Red -> Green -> Yellow -> ...)
10.3 The timer / clock divider sub-module
10.4 The FSM sub-module (states and transitions)
10.5 Output logic (turning on the lights)
10.6 Connecting everything to a structural top-level
10.7 Writing the testbench
10.8 Simulation and timing verification
10.9 Extensions: Pedestrian crossing, two intersections, sensor input
