//! Taps and scopes: waveforms the app watches.

use crate::bench::{Bench, Running};
use bench_engine::{Netlist, Signal, SignalId, Simulation};
use bench_scope::{ScopeView, Source};
use serde::Deserialize;
use std::collections::HashMap;

/// Longest time to spend on recovering the past of one new signal, in seconds.
const RECOVERY_TIME: f64 = 0.1;
const MAX_COLUMNS: usize = 8192;

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TapSource {
    Voltage { positive: u32, negative: u32 },
    Current { device: String, terminal: usize },
    State { device: String, state: String },
}

impl TapSource {
    fn signal(&self) -> Signal {
        match self.clone() {
            Self::Voltage { positive, negative } => {
                Signal::Voltage { plus: positive, minus: negative }
            }
            Self::Current { device, terminal } => Signal::Current { device, terminal },
            Self::State { device, state } => Signal::State { device, state },
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
pub struct Tap {
    pub source: TapSource,
    /// In simulated seconds.
    pub window: f64,
    pub columns: usize,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ScopeRequest {
    /// One per channel, or nothing where there is nothing to read.
    pub inputs: Vec<Option<TapSource>>,
    #[serde(flatten)]
    pub screen: bench_scope::ScopeRequest,
}

struct Scope {
    inputs: Vec<Option<TapSource>>,
    /// How far back the screen reaches, in simulated seconds.
    window: f64,
    view: ScopeView,
}

#[derive(Clone, Copy)]
struct Recording {
    id: SignalId,
    /// Nothing is known before this time.
    since: f64,
}

#[derive(Default)]
pub(crate) struct Probes {
    taps: Vec<Tap>,
    scopes: Vec<Scope>,
    recordings: HashMap<Signal, Recording>,
    /// Net numbers mean something else before this time.
    nets_since: f64,
    /// Real seconds that one simulated second takes, as measured lately.
    pub cost: f64,
}

/// A recorded signal, as scopes read it.
struct Waveform<'a> {
    sim: &'a Simulation,
    recording: Recording,
}

impl Source for Waveform<'_> {
    fn range(&self) -> Option<(f64, f64)> {
        let (start, end) = self.sim.history();
        let start = start.max(self.recording.since);
        (start <= end).then_some((start, end))
    }

    fn visit(&self, from: f64, to: f64, visit: &mut dyn FnMut(&[f64], &[f32])) {
        // Fails only for a signal that is not recorded, and this one is.
        let _ = self.sim.visit(self.recording.id, from.max(self.recording.since), to, visit);
    }
}

impl Bench {
    /// Replaces all taps.
    pub fn set_taps(&mut self, taps: Vec<Tap>) {
        self.probes.taps = taps;
        self.connect_probes();
    }

    /// Replaces all scopes. A scope whose inputs stay the same keeps its sweeps.
    pub fn set_scopes(&mut self, requests: Vec<ScopeRequest>) {
        let mut old: Vec<Option<Scope>> = self.probes.scopes.drain(..).map(Some).collect();
        self.probes.scopes = requests
            .into_iter()
            .enumerate()
            .map(|(i, ScopeRequest { inputs, screen })| {
                let settings = &screen.settings;
                let sweep = settings.time_per_div * f64::from(settings.divisions);
                let window = sweep * (settings.sweeps as f64 + 1.0);
                let kept = old.get_mut(i).and_then(|s| s.take_if(|s| s.inputs == inputs));
                match kept {
                    Some(mut scope) => {
                        scope.view.set_request(screen);
                        Scope { window, ..scope }
                    }
                    None => Scope { inputs, window, view: ScopeView::new(screen) },
                }
            })
            .collect();
        self.connect_probes();
    }

    fn connect_probes(&mut self) {
        if let Some(running) = &mut self.running {
            self.probes.connect(running);
        }
    }
}

impl Probes {
    /// Records every signal in use and stops recording the others.
    pub fn connect(&mut self, running: &mut Running) {
        let mut wanted: HashMap<Signal, f64> = HashMap::new();
        let taps = self.taps.iter().map(|t| (&t.source, t.window));
        let scopes = self
            .scopes
            .iter()
            .flat_map(|s| s.inputs.iter().flatten().map(|input| (input, s.window)));
        for (source, window) in taps.chain(scopes) {
            let longest = wanted.entry(source.signal()).or_default();
            *longest = longest.max(window);
        }
        let sim = &mut running.sim;
        self.recordings.retain(|signal, recording| {
            let keep = wanted.contains_key(signal);
            if !keep {
                sim.stop_recording(recording.id);
            }
            keep
        });
        for (signal, window) in wanted {
            if self.recordings.contains_key(&signal) {
                continue;
            }
            // A part can be missing for a while, during an edit or after rewinding past one.
            let Ok(id) = sim.record_signal(signal.clone()) else { continue };
            let by_net = matches!(signal, Signal::Voltage { .. });
            let since = self.recover(sim, id, window, by_net);
            self.recordings.insert(signal, Recording { id, since });
        }
    }

    /// Recomputes the recent past of a new signal, so that a probe touching a paused circuit shows
    /// what led up to this moment. Returns the time from which the signal is known.
    fn recover(&self, sim: &mut Simulation, id: SignalId, window: f64, by_net: bool) -> f64 {
        let now = sim.time();
        let (start, head) = sim.history();
        let affordable = RECOVERY_TIME / self.cost.max(1e-3);
        let mut from = (now - window.min(affordable)).max(start);
        if by_net {
            from = from.max(self.nets_since);
        }
        let to = head.min(now + (affordable - (now - from)).max(0.0));
        // Without a past, the signal simply begins now.
        if from < head && sim.backfill(id, from, to).is_ok() { from } else { now }
    }

    pub fn forget_signals(&mut self) {
        self.recordings.clear();
        self.nets_since = 0.0;
        for scope in &mut self.scopes {
            scope.view.discard_after(f64::NEG_INFINITY);
        }
    }

    /// Drops recordings of nets whose number now means another net.
    pub fn nets_changed(&mut self, old: &Netlist, new: &Netlist, now: f64) {
        let same = |net: u32| {
            net == bench_engine::GROUND
                || new.devices.iter().any(|d| {
                    let before = old.device(&d.id).map_or(&[][..], |o| &o.nets);
                    d.nets.iter().zip(before).any(|(&a, &b)| a == net && b == net)
                })
        };
        if old
            .devices
            .iter()
            .map(|d| (&d.id, &d.nets))
            .ne(new.devices.iter().map(|d| (&d.id, &d.nets)))
        {
            self.nets_since = now;
        }
        for (signal, recording) in &mut self.recordings {
            if let Signal::Voltage { plus, minus } = signal
                && !(same(*plus) && same(*minus))
            {
                recording.since = now;
            }
        }
    }

    /// The future after `time` no longer follows from the past.
    pub fn discard_after(&mut self, time: f64) {
        self.nets_since = self.nets_since.min(time);
        for recording in self.recordings.values_mut() {
            recording.since = recording.since.min(time);
        }
        for scope in &mut self.scopes {
            scope.view.discard_after(time);
        }
    }

    /// Appends the columns of every tap. Returns how many there are.
    pub fn write_taps(&self, sim: &Simulation, out: &mut Vec<f32>) -> usize {
        let now = sim.time();
        let mut total = 0;
        for tap in &self.taps {
            let mut columns = vec![(f32::NAN, f32::NAN); tap.columns.min(MAX_COLUMNS)];
            if let Some(recording) = self.recordings.get(&tap.source.signal()) {
                let _ = sim.envelope(recording.id, now - tap.window, now, &mut columns);
            }
            total += columns.len();
            for (low, high) in columns {
                let known = low <= high;
                out.extend(if known { [low, high] } else { [f32::NAN; 2] });
            }
        }
        total
    }

    pub fn write_scopes(&mut self, sim: &Simulation, out: &mut Vec<u8>) {
        for scope in &mut self.scopes {
            let inputs: Vec<Option<Waveform>> = scope
                .inputs
                .iter()
                .map(|input| {
                    let recording = *self.recordings.get(&input.as_ref()?.signal())?;
                    Some(Waveform { sim, recording })
                })
                .collect();
            let inputs: Vec<Option<&dyn Source>> =
                inputs.iter().map(|i| i.as_ref().map(|w| w as &dyn Source)).collect();
            scope.view.render(&inputs, sim.time(), out);
        }
    }
}
