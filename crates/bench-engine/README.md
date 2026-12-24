# bench-engine

A circuit simulator whose time runs both ways. It has no threads, clocks, files,
audio devices or UI. The API documentation starts in `src/lib.rs`.

## How it works

- **Models** (`src/models`) describe parts as data (terminals, parameters,
  states, presets of real parts) and build them from primitives in
  `src/circuit.rs`. `cargo run --example models_json` prints them all.
- **Device equations** (`src/devices`) are written once, on dual numbers
  (`src/dual.rs`), so their derivatives are exact.
- **Solver** (`src/solver.rs`): modified nodal analysis, Newton's method and
  TR-BDF2 steps. Steps lie on a grid of `max_step` and halve wherever accuracy,
  a waveform's corner or a switching part needs it.
- **Matrix** (`src/lu.rs`): the elimination order is chosen once and replayed.
  Unknowns no nonlinear part touches are eliminated in advance.
- **Time** (`src/sim.rs`): a step is a pure function of `State`. Snapshots thin
  out with age; going back restores one and replays, bit for bit, including
  recorded parameter changes and input samples.

## Rules that keep replay exact

1. Whatever influences a step belongs in `State`. `Workspace` is scratch memory
   and must never change a result.
2. Requests must not influence the steps taken. Readings between steps are
   interpolated.
3. Every change by the user goes through `Simulation::change`.

## Digital parts

`src/models/logic.rs` holds one model for single gates and all 74HC chips; a
chip only adds its logic function and its pins.

- Outputs are resistances to the supply pins that weaken like the transistors
  they stand for, so they sag under a load and burn out when shorted. Inputs
  compare with thresholds that follow the supply. Analog parts connect directly.
- Inputs work after a step, at the moment they are crossed. Steps shrink to
  find it, and start small again after every edge.
- An input left open drifts between high and low. The state
  `floating_inputs` counts them. Memories wake up holding anything.
- Terminals carry their pin number (`leg`) and what they do (`role`). A leading
  `/` in a name means that it is active low.
- Contacts that follow latched states use `Builder::held`, which costs nothing
  while those stay the same.

## Crystals

A quartz swings tens of thousands of times before it comes to rest, and the integration method would
damp it far more than its own losses do. `resonator.rs` therefore advances it with the exact solution
of its equations. While a crystal may be swinging, every swing takes at least 16 steps, so a circuit
with one at 16 MHz runs thousands of times slower than real time, and one at 32.768 kHz a few times.
Without a voltage at its pins it costs nothing.

Gates switch between two states and cannot amplify. The ones a crystal starts with are the exception:
an inverting gate (NOT, NAND, NOR, 74HC00, 02 and 04) with an input on a crystal is built as an
amplifier instead. It lags 8 ns behind its input, as a real gate does. Without that,
crystals below about 16 MHz start late or never unless there is a resistor behind the output.

## Adding a part

Add a `ModelSpec` in `src/models`. The tests in `tests/models.rs` pick it up:
it has to start, settle, run, and have terminal currents that sum to zero.

## Tests

`tests/reference` holds results from ngspice and the script that made them.
`tests/noise.rs` measures the parts' noise.
`tests/logic.rs` checks every chip's truth table, and logic among analog parts.
`tests/parts.rs` measures real parts against their data sheets.
`tests/bench.rs` checks whole circuits against theory, `tests/time.rs` checks
moving through time. Run them with `--release`.
`cargo run --release --example speed` measures speed as a multiple of real time.

## Limits

- Comparators, the TL431, the ULN2003, optocouplers and the UC3842 follow their
  data sheets from outside, without internal transistors. Inputs of op-amps and
  comparators work at any voltage, not only within the range the sheet allows.
- Op-amps and regulators are behavioural: right in gain, bandwidth, slew rate,
  clipping, current limits and supply current, but without internal transistors.
- What is left of a burnt part is open, or a short that melts open at 400 °C.
  A capacitor that fails becomes a plain resistor; parts do not affect their
  neighbours by heat.
- Logic switches without delay: propagation times, input capacitance and the
  supply current of switching are left out. A ring of gates that never settles
  is slowed down to where it can be followed.
