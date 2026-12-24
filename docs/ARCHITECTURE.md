# LiveBench architecture

LiveBench is a virtual electronics test bench specialised in audio, for people
who are learning. This document fixes the structure and the boundaries between
its parts, so that each part can be built independently. If code and document
disagree, fix one of them in the same change.

The product's name reaches user-visible text through
`packages/protocol/src/product.ts` and `apps/desktop/electron-builder.yml` only.

## 1. Decisions

| Decision             | Choice                                                      | Why                                                                                                                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell                | Electron                                                    | The same Chromium renders on Windows and Fedora, so WebGL animation behaves the same on both. The main alternative, Tauri, uses WebKitGTK on Linux, whose own documentation lists blank windows and silent slow WebGL fallbacks on NVIDIA. Cost: about 100 MB per installer. |
| Simulation and audio | Rust, in a separate process                                 | No garbage collector near real-time audio. A fault in the core cannot take the window or unsaved work with it.                                                                                                                                                               |
| UI                   | React + TypeScript                                          | Panels, forms, inspectors.                                                                                                                                                                                                                                                   |
| Bench surface        | PixiJS (WebGL2)                                             | Hundreds of parts and wires with per-frame animated current. React never renders per-frame data.                                                                                                                                                                             |
| Instrument displays  | WebGL2 or Canvas 2D in the instrument on the bench          | Phosphor persistence needs shaders.                                                                                                                                                                                                                                          |
| Audio I/O            | `cpal` in Rust (WASAPI on Windows, PipeWire/ALSA on Fedora) | Samples never pass through JavaScript.                                                                                                                                                                                                                                       |
| Windows package      | NSIS, per user                                              | No administrator prompt to install or update.                                                                                                                                                                                                                                |
| Fedora package       | `.rpm`                                                      | Desktop entry, hicolor icons, MIME type, AppStream metadata.                                                                                                                                                                                                                 |
| Updates              | `electron-updater` from GitHub Releases                     | One mechanism for both systems. The rpm is installed by dnf after a polkit prompt.                                                                                                                                                                                           |

## 2. Processes

```
┌ main (Node) ──────────┐  typed IPC   ┌ renderer (Chromium, sandboxed) ─────┐
│ windows, files,       │◄────────────►│ shell, workspace, instruments, UI   │
│ dialogs, settings,    │              │ document store (source of truth)    │
│ updates, OS           │              └──────────────▲──────────────────────┘
└──────────┬────────────┘                             │ MessagePort (direct):
           │ starts, restarts                         │ commands ▼  frames ▲
           ▼                                          │
┌ core (Electron utility process) ─────────────────────▼─────────────────────┐
│ bench-node ─► bench-session ─► bench-engine                                │
│                    └────────► bench-audio ─► speakers, microphone          │
└────────────────────────────────────────────────────────────────────────────┘
```

- The renderer has no Node access. All privileged work goes through the API in
  `apps/desktop/src/preload`.
- Main introduces the renderer to the core, then steps out. Simulation traffic
  does not go through main.
- If the core exits unexpectedly, main restarts it and the renderer reloads the
  current circuit into it. The document is never lost because it lives in the
  renderer and is autosaved by main.

## 3. Repository

```
crates/
  bench-engine/     circuit solver, device models, history. No I/O, audio or UI.
  bench-audio/      audio devices, streams, resampling, clock drift.
  bench-scope/      triggering, measurements, FFT on full-resolution samples.
  bench-session/    runs the engine against the clock; time control; taps; joins engine and audio.
  bench-trial/      tests a circuit apart from the live bench and measures it.
  bench-tester/     finds out what is plugged into the component tester, also apart from the bench.
  bench-node/       N-API binding. Translation only, no logic.
packages/
  protocol/         message and frame types shared by UI and core. No behaviour.
  document/         circuit document, edits, undo, file format, netlist extraction.
  catalog/          part definitions: terminals, parameters, symbols, explanations.
  ui/               design tokens and controls.
  formula/          reads, solves and writes formulas with units. No parts, no UI.
  looks/            models of real parts, cables and devices, lit by one lamp, for every screen.
  module/           the contribution API through which features join the shell.
  workspace/        bench surface: camera, placing, wiring, selection, animation.
  instruments/      fronts of the oscilloscope, power supply and meter.
  campaign/         skill tree, challenges, shop, and what is unlocked.
  examples/         ready-made circuits and their gallery. Each is an ordinary circuit file.
  datasheets/       data sheets of real parts, with their sources, and the panel that shows them.
  audio/            the audio parts' devices on the bench, sound settings, level meters.
  lessons/          full-window pages that explain one idea each, apart from any challenge.
  notepad/          the calculator and notepad that floats above the bench.
apps/desktop/       main, preload, renderer shell, packaging.
```

Dependencies point one way only:

```
apps/desktop ─► workspace, instruments, audio, campaign, datasheets, examples, lessons, notepad ─► module ─► ui, document ─► catalog ─► protocol
notepad, workspace, document ─► formula ─► ui (only its quantities)
workspace, campaign, audio, datasheets, examples, lessons ─► looks ─► ui, catalog
bench-node ─► bench-session ─► bench-engine, bench-scope, bench-audio
bench-node ─► bench-trial ─► bench-engine
bench-node ─► bench-tester ─► bench-engine
```

`workspace`, `instruments`, `audio`, `campaign`, `datasheets`, `examples`, `lessons` and `notepad` never import each other. They meet
through the document, the protocol and the contribution API (section 8).

## 4. Circuit document (`packages/document`)

The document is the only description of a circuit. Everything the user can
change and expects to save is in it. Nothing measured or simulated is.

```ts
interface CircuitDocument {
  format: 'livebench';
  version: 1;
  id: string;
  title: string;
  parts: Record<PartId, Part>;
  junctions: Record<JunctionId, { id; at: Point }>;
  wires: Record<WireId, Wire>;
  notes: Record<NoteId, Note>;
}
interface Part {
  id;
  type: string; // catalog type, for example 'resistor'
  name: string; // 'R1', unique
  at: Point;
  rotation: 0 | 90 | 180 | 270;
  mirrored: boolean;
  preset?: string; // a real part, for example '2N3904'
  params: Record<string, number | string | boolean>; // SI base units
  links?: Record<string, string>; // formulas for params: '2 * {r1/resistance}'
}
interface Wire {
  id;
  from: Endpoint;
  to: Endpoint;
  via: Point[];
  color?: string;
}
type Endpoint = { part: PartId; terminal: string } | { junction: JunctionId };
```

Rules:

1. **Positions are integers on the bench grid.** One unit is 2.54 mm (0.1 in),
   the pitch of real breadboards and pin headers.
2. **Connections are explicit.** A wire connects because its endpoint names a
   terminal, never because two things overlap on screen. Moving a part cannot
   silently break or make a connection.
3. **Instruments are parts.** The oscilloscope and power supply have terminals
   and are wired like everything else. Their knob positions are `params`, so
   they are saved, undone and replayed like any other value.
   They stand on the bench beside the other parts, as models of the real thing that can
   be moved, resized and operated in place while their probes rest on the circuit.
   Instruments have no windows or panels of their own.
4. **All edits go through `store.edit(label, recipe)`.** This gives undo and
   redo with readable labels. A drag or knob turn uses `store.gesture(label)`,
   which becomes one undo step.
5. **Values are SI base units** (ohms, farads, volts). Formatting such as
   `4.7 kΩ` happens in `packages/ui`.
6. Older file versions are upgraded in `migrations.ts`. Newer ones are refused
   with an explanation, never partly loaded.

`compileNetlist(document, catalog)` turns connected endpoints into nets and
returns the netlist, a map from every terminal and wire to its net, and
problems for the user, such as a missing ground.

## 5. Catalog (`packages/catalog`)

One `PartDefinition` per part type: category, terminals with grid positions,
parameter descriptions (unit, range, default, scale), ratings, the engine model
it compiles to, and layered explanations (`summary`, `howItWorks`, `inDepth`).
Parameter forms are generated from the definition, so a new part needs no new
inspector code. A test in `bench-node` checks that every model and parameter
named here exists in the engine.

### Data sheets (`packages/datasheets`)

One `DataSheet` per real part (`src/sheets`), in SI units. Rules:

- Every value names its source in `sources`, a document of the maker. Texts and drawings are our own.
- If makers differ, or kits contain different versions, the sheet says so in `variants`.
- A characteristic with a `check` is measured on the simulated part under the maker's conditions. After
  a change to a model or a sheet, run `node scripts/measure-datasheets.mjs`. It writes `measured.json`,
  from which the "Simulated" column and the curves come.
- `sheets.test.ts` compares the simulated values with the maker's limits, and the pins with the
  catalog. `KNOWN` in that file lists where the simulation is off. The sheet marks those values.

A feature opens a sheet with `BenchContext.dataSheets`, and never imports the package.

## 6. Engine (`crates/bench-engine`)

The engine thread owns the internals and the exact Rust API. The rest of the
system relies on these properties:

1. Pure library: no threads, clocks, files, audio or globals. It advances only
   when called. `Send`, so the session can own it on its thread.
2. Built from a serde-deserialisable netlist: devices with an id, a model name,
   net numbers in the model's terminal order, SI parameters, and an optional
   preset such as `2N3904`. Parameters override the preset. Net `0` is ground.
   Catalog parameter ids are the engine's parameter ids.
3. Errors are data, naming the devices or nets involved, never panics or strings
   alone. The UI must be able to point at the cause.
4. Advances by a requested duration and by a single accepted solver step.
5. Goes **backwards** to any time in retained history, by duration and by single
   step, and gives bit-identical results when it runs forward again.
6. Parameters change while running. Changes and external input samples are
   recorded with their time, so replay after rewinding includes them. Changing
   something in the past discards the future after it.
7. Reads without allocation, into caller-supplied slices: net voltages, terminal
   currents, device power, and named device states such as temperature,
   saturation or damage.
8. External ports: an input a caller feeds with samples (microphone, line in)
   and an output a caller reads as samples (speaker), at a caller-given rate.
9. Reports its list of models with their terminals and parameters.

## 7. Session, audio and protocol

`bench-session` owns one simulation thread and the clock policy. `Bench` holds the
running circuit and has no thread, so tests drive its clock. `Session` is the
thread around it, and runs every request between two slices of about 4 ms.

- **Transport**: `playing | paused`, direction, and speed as simulated seconds
  per real second, from 1e-9 to 1. Steps are one solver step, a duration, to the next
  mark of the timeline's ruler, or the next event. Seeking works across retained history. In slow time the solver
  steps shrink, so that motion stays smooth.
- **Audio is the clock.** With a sound output in the circuit and an audible speed,
  the audio callback consumes from a lock-free ring and the simulation keeps the
  ring filled. Otherwise the monotonic clock paces it.
- If the circuit cannot be solved in real time, the session reports the speed it
  achieves. It never drops simulated time silently.
- Audio follows the transport like tape: slower is lower in pitch, reverse plays
  backwards, and pausing fades out. File players are part of simulated time. A
  microphone cannot be, so outside normal speed its last two seconds repeat.
- Audio callbacks never lock, allocate or wait.
- The output stage has a limiter and starts at a safe level. A simulated fault
  must not hurt ears or speakers.
- **Edits while time runs.** `circuit.load` with `keepState` goes on from the same
  moment. The past keeps the circuit it had, but frames always hold the nets and
  devices of the newest circuit, with NaN for what did not exist yet. A change made in
  the past discards the future, and the circuit on the bench applies from there.
- **What is heard:** the speaker outputs of a circuit. Without any, its loudspeaker drivers play the
  sound pressure of their cones, on both sides. They never play together, because a driver has no
  side, volume or mute of its own.
- **What a sound part is joined to** (side, file, mute) is the `sound` field of a
  netlist device. The engine never sees it.

**Sounds of the bench** (`packages/audio/src/bench`) are separate from all of this. The
renderer makes and plays them, so they never enter a circuit, and they are silent while an
open microphone could hear them. They follow from what changes: `heardBetween` compares two
states of the document, and new failures in `circuit.status` destroy a part audibly. So a
feature gets the right sounds by editing the document. For a moment that is not in the
document, there is `BenchContext.cues`.

**Music** (`packages/audio/src/music`) is played by the renderer too. Files come from
`apps/desktop/music` and from `Music` in the LiveBench folder, and the start of their name says
where they are played (see the README there). `main/music.ts` streams them under an address of
their own, so the window reads no other files. `startMusic` decides on the scene, and
`MusicPlayer` crosses over to it. Music fades out while a circuit plays into the speakers or uses
the microphone, and returns four seconds after.

`packages/protocol` defines the messages. Commands are JSON with a request id
and receive a result or a structured error. Per-frame data is binary:

- The renderer asks for the next frame, and the core answers with the newest
  state. A slow UI skips frames instead of queuing them.
- A frame has a fixed header (sequence, simulated time, history range,
  transport, achieved speed), then `Float32` arrays for net voltages and device
  readings in the order given when the circuit was loaded, then tap data.
- A **tap** is a subscription to a waveform: a net pair, a terminal current or a
  device state, a time window, and a column count. The core returns min and max
  per column from full-resolution data, so narrow glitches stay visible.
- A **scope request** adds a trigger, measurements and a spectrum, computed by
  `bench-scope`. Scopes and meters use these, and their screens follow the taps.
- A new probe on a paused circuit shows what led up to this moment, because the
  session recomputes that stretch of history for it.
- The header's status revision changes when parts fail or time stops by itself.
  `circuit.status` then says what happened, why, and what to do about it.

## 8. How features plug into the shell

Each feature package exports one `BenchModule`:

```ts
interface BenchModule {
  id: string;
  panels?: PanelContribution[]; // dockable panels
  screens?: ScreenContribution[]; // full-window pages, opened with context.showScreen
  home?: HomeContribution[]; // sections of the start screen
  commands?: CommandContribution[]; // menus, shortcuts and the command palette
  settings?: SettingsContribution[]; // a section on the settings page
  status?: StatusContribution[]; // items in the status bar
  tools?: ToolContribution[]; // buttons in the title bar, on every page
  devices?: Record<string, DeviceContribution>; // screens and buttons of parts the bench draws
  pins?: PinContribution[]; // cards that can be pinned over the bench
}
```

The shell composes the modules in `apps/desktop/src/renderer/modules.ts`. That
file is the only place that knows all of them. Every action is a command with a
title and a plain-language description, so menus, shortcuts and search always
agree and everything can be found by name.

**Controls can be changed by the user**, so no key is ever written into a component. `shortcut` of a
command and `defaults` of a module's `gestures` are only where they start. Show a key with
`useShortcut(commandId)`, and ask `BenchContext.controls.isGesture(id, event)` for the mouse.

**Whatever has to stay in view is a pin.** The bench stacks pinned cards in its corners, where they
never cover each other. A module offers a card in `pins`, and says in `displays` where instruments
have their screens. `BenchContext.pins` puts cards up and takes them down.

**Values travel as text** such as `4.7 kΩ` on the system's clipboard. The notepad writes them, number
fields read them, and Paste on the bench puts one into the selected part. Copying parts writes
their names there, so that whatever was copied last is what gets pasted. `BenchContext.valueInHand` is the
shorter way: a result is dragged onto a part or its label, or a click on a label takes the one that
was just copied. The bench registers itself there as the taker, and stops waiting for that click after
Escape, a click on the bare bench, or when a tool such as wire drawing starts. In a lesson, the open
answer field is the taker, and values in the text and the picture can be copied for the notepad
(`copy-value.tsx`), but not those of a wrong guess.

**A floating panel** floats only above the bench. On every other page it opens in a column beside the
page (`page-with-panel.tsx`), so pages lay themselves out by their own width and not the window's.

**Parts are used by name**: `R1.R` is a setting and `LED1.V` is measured. `BenchContext.references` reads
both. The bench is their source, and `version` counts up when a value that was read has changed.
What is measured is the average that the inspector shows, at the moment that the bench shows, so it
follows a rewind. In the notepad, both are live.

**Values are picked from the part.** `references.place` is set while text waits for a value
(`hasRoomForValue`), by the notepad or by a setting's formula (`Editor.formula`). Then a click on a part
brings the inspector to the front with `peekPanel`, its values are marked, and a click on one inserts its
name. When nothing waits any more, the panel that was covered comes back. A formula is written in the
field where it was begun, and moves to the top of the inspector when another part is selected.

**A setting only ever follows settings** (`document/links.ts`). `settleLinks` runs at the end of every
edit, so a linked value changes in the same undo step, and the core gets plain numbers that replay
exactly. A measurement in a setting's formula gives the number of that moment and no link: the part
would change what it is set by, and chase itself. Links hold part ids, so they survive a new name. A
value set by hand ends the link, and so does deleting the part that it follows.

**The notepad's algebra** (`packages/formula`) is a tree (`expression.ts`) with exact fractions beside the numbers.
`solve.ts` turns an equation around for one name, `simplify.ts` and `write.ts` make it readable. A
formula without values is tried out with numbers before it is shown, and a solution is put back into
its equation, so that a wrong one becomes a '?' and not a result.

### The timeline

`TimelineView` holds the stretch of time that the ruler shows and has no canvas, so tests drive it.
Its scale changes only when the user zooms or changes the speed, never because time runs.
`TimelineSurface` draws it and answers the pointer, and `TimelineMarks` remembers changes and
failures. "Start over" loads the circuit on the bench again without its state. Mouse actions with
an `area` compete for the same gesture only within that area.

### The LiveBench folder

The user can choose a folder that a sync service shares between devices (`main/bench-folder.ts`).
Until then, the app uses one of its own.

```
LiveBench/
  Circuits/         one file per circuit
  Campaign/         one progress log per device
  Music/            recordings of the user, made by "Open music folder"
  Older versions/   circuits that the user has replaced by another version
```

- **No version is ever lost.** The app watches the open file. If another device has saved it, the
  new version is shown, unless there are unsaved changes here. In that case saving writes both, and
  the other one is called "… (other version date time)". The start screen puts versions together,
  including those that sync services make themselves, and lets the user choose.
- **The folder can move** (`main/folder-keeper.ts`). Before the app reads or writes in it, it makes
  sure that the folder is there, and never makes a new one in the place of a lost one. It looks
  nearby for a folder that holds this device's own campaign log. If there is exactly one, the app
  goes on there, and the paths of the open circuit, recent files and recovery copies follow. In all
  other cases it asks. Meanwhile, `DeviceLogs.read` gives null.
- **Paths to recordings are relative** in circuits whose recordings are in the folder too. Only the
  main process knows this (`main/portable-paths.ts`). Everyone else sees full paths.

### Campaign

`packages/campaign` holds the skill tree, its challenges and the shop. A circuit belongs to the
campaign if its document has `campaign`. All others are free of rules.

- **The map** is painted on canvases (`ui/map`). A skill only states its place on a grid, with the
  centre at 0, 0, and the part that stands for it, which `packages/looks` draws. Wires, the places
  of names and the size of the map follow from that. Only devices that get built have drawings of
  their own (`ui/map/builds.ts`). A test keeps pictures, names and wires
  out of each other's way. Transparent
  buttons above the canvas serve the pointer, keyboard and screen readers.
- **Progress** is a log per device (`model/progress.ts`). A reset begins a new run, whose number is
  on every later event and challenge circuit. Only the newest run counts, so a reset also holds for
  a device that was offline. Circuits of earlier runs move to "Older versions".
- **Locking** goes through `BenchContext.access`, which the campaign sets for the open circuit.
  Whatever offers parts asks `access.part(type)`, and instruments ask `access.limits(type)`. Parts
  already in a circuit keep working. Without a campaign circuit, everything is available.
- **Checking** never looks at how a circuit is built, only at what it does. `trial.run` simulates it
  in `bench-trial`, on another thread and with simulations of its own, and measures at the parts
  that the challenge put on the bench. Given parts are tested with the challenge's values, so their
  knobs are free to explore. A test can also press buttons and flip switches while it runs
  (`actions`), which is how a circuit that counts or remembers is checked.
- **Every challenge has optional steps** in `content/theory`: what a part is for, the law, and a sum with
  the challenge's values. A formula is written once (`model/formula.ts`) and is set in type,
  filled in and calculated from that. `pnpm test:engine` holds formulas against the simulation
  wherever a goal measures what they predict, and standard values that a step recommends must
  be part of a solution. Done steps are kept in the progress log and earn nothing.
- **Every challenge carries a solution** that `pnpm test:engine` runs through the real engine, so a
  change to a model or a goal cannot make one impossible.
- **Progress is a log per device** (`BenchContext.logs`), read together and never written by another
  device. Syncing the folder therefore cannot produce conflicting versions. Money is calculated
  from the logs, and buying or passing the same thing on two devices counts once.
- Choices about the game, such as what a destroyed part costs, are in `content/rules.ts`.

### Lessons

`packages/lessons` holds pages that take one idea apart in steps. Anything can lead to one by running
its command, such as `lessons.ohms-law`, or with `BenchContext.lessons`, and the lesson leads back to
the screen or circuit where it was opened.

On the skill tree, lessons are paper tags, each tied to the first challenge that uses its idea. They
are always open. `packages/campaign/src/content/lessons.ts` holds the place of every lesson, also of
planned ones, and the challenges that it helps with. A lesson appears there once `packages/lessons`
has it. `lessons.test.ts` beside it checks that no tag covers anything.

- **A step asks before it tells.** The learner commits to a prediction or works out a value, and only
  then gets the reason. Every wrong choice says which idea it comes from, and where it helps, the
  picture shows the circuit as that answer would have it. There is no slider to play with, because
  watching a number change does not say why it does. Each step has one `insight` that it is there for.
- **A formula comes last**, as the short form of what the learner has just done with numbers.
- **The last step uses the idea in a circuit that looks different.**
- **Height is voltage.** `ui/heights.tsx` draws a circuit to scale from `circuit.ts`, where every part
  follows its own law at the voltage it is given. So a wrong voltage shows by itself that more current
  arrives at a point than leaves it. `pnpm test:engine` holds all these circuits against the simulation.
- **An area is a product.** Power is volts times amps and charge is volts times farads, so
  `ui/blocks.tsx` draws them as blocks and tanks to scale. Waves (`ui/traces.tsx`), the pure waves in a
  wave (`ui/partials.tsx`) and filters (`ui/filter.tsx`) are calculated from the numbers in the lesson.
- `lessons.test.ts` works the answers out again from the pictures.

## 9. Design language

- **A workbench, not a form.** Everything is made of something: a frame around
  the mat with the circuit, felt trays with the parts, pages for all that is read,
  keys for time, lamps behind dark glass for readings. No plain gray boxes, and
  no part shown as a box with an icon.
- **The materials are the user's choice.** Frame, mat, pages and highlight are
  picked in Settings, one by one or as a theme (`packages/ui/src/themes.ts` and
  `themes.css`), and each works in light and dark. Components use the tokens, never
  the look of one material. Put text that is read at length in `.lb-paper`. A
  canvas reads its colours again when `BenchContext.theme` or `.materials` changes.
- **Real things look real.** A part, cable or device is a model in
  `packages/looks`: `build(model)` gives it heights and materials, and the
  renderer lights it. Its shadow follows from its height. Print stays flat. Parts
  are painted in workers, those on the bench before those in lists.
- **One lamp, and restraint.** The light comes from the upper left everywhere.
  Only what shines in reality glows. No gradients, glows, tints or vignettes as
  decoration on surfaces.
- **The circuit stays readable.** The case of a part under the pointer turns to
  glass and shows its symbol and current, and a setting shows symbols always.
  Joined wires have solder. Crossing wires arch over each other. Cables keep
  clear of parts, labels and wires.
- **Colour has a job.** Blue marks what is focused or set, and the highlight the one
  key that matters most. In the circuit, saturated colour is a physical quantity, a
  signal, a warning, or what the real thing looks like. Voltage runs
  from violet (negative) through grey (zero) to amber (positive). Current is
  shown by motion. Scope channels are yellow, cyan, pink, green.
- **Colour is never the only cue.** Polarity also has a sign, and state a shape.
- **Motion explains.** Movement shows current, time or cause. Chrome transitions
  are short, and `prefers-reduced-motion` is respected.
- **Depth is layered, not hidden.** First the reading, then its explanation, then
  the equations and full parameters. No separate "beginner mode".
- Dark is the default, and light is an option. Tokens are in `packages/ui/src/tokens.css`,
  and components never use raw colour values.

## 10. Quality gates

`pnpm check` runs formatting, lint, types and unit tests. `cargo test` and
`cargo clippy -D warnings` cover Rust. `pnpm test:app` starts the real app, and
`pnpm test:engine` solves every challenge in the real engine.
CI runs all of them on Windows and Linux, and checks the rpm in a Fedora
container. Raising the version in `apps/desktop/package.json` on main, with its section
in `CHANGELOG.md`, publishes it if all of that passes. Only the foundation thread does this.
