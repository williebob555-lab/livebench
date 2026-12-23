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

## Adding a part

Add a `ModelSpec` in `src/models`. The tests in `tests/models.rs` pick it up:
it has to start, settle, run, and have terminal currents that sum to zero.

## Tests

`tests/reference` holds results from ngspice and the script that made them.
`tests/noise.rs` measures the parts' noise.
`tests/bench.rs` checks whole circuits against theory, `tests/time.rs` checks
moving through time. Run them with `--release`.
`cargo run --release --example speed` measures speed as a multiple of real time.

## Limits

- No noise from the parts themselves, and no tolerance between parts.
- Op-amps and regulators are behavioural: right in gain, bandwidth, slew rate,
  clipping, current limits and supply current, but without internal transistors.
- A capacitor that fails becomes a plain resistor; parts do not affect their
  neighbours by heat.
