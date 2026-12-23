//! What every net and device is doing, in the order of the newest circuit.

use bench_engine::{Netlist, Simulation};
use std::collections::{HashMap, VecDeque};
use std::f64::consts::PI;

/// Finds the readings of the newest circuit in the simulation, which shows an older circuit after
/// rewinding past a change. What did not exist then reads as `NaN`.
pub(crate) struct View {
    netlist: Netlist,
    net_count: usize,
    names: Vec<Vec<String>>,
    generation: u64,
    /// Index into the engine's voltages for every net.
    nets: Vec<Option<usize>>,
    /// Index into the engine's currents, powers and states for every reading.
    readings: Vec<Option<Place>>,
    voltages: Vec<f32>,
    currents: Vec<f32>,
    powers: Vec<f32>,
    states: Vec<f32>,
}

#[derive(Clone, Copy)]
enum Place {
    Current(usize),
    Power(usize),
    State(usize),
}

impl View {
    /// `sim` must show `netlist` now.
    pub fn new(netlist: &Netlist, sim: &Simulation) -> Self {
        let layout = sim.layout();
        let names = netlist
            .devices
            .iter()
            .map(|device| {
                let Some(d) = layout.devices.iter().find(|d| d.id == device.id) else {
                    return vec![];
                };
                (0..d.terminals)
                    .map(|t| format!("current.{t}"))
                    .chain(["power".to_string()])
                    .chain(d.states.iter().map(ToString::to_string))
                    .collect()
            })
            .collect();
        let nets = netlist.devices.iter().flat_map(|d| &d.nets);
        let mut view = Self {
            netlist: netlist.clone(),
            net_count: nets.max().map_or(0, |&n| n as usize + 1),
            names,
            generation: 0,
            nets: vec![],
            readings: vec![],
            voltages: vec![],
            currents: vec![],
            powers: vec![],
            states: vec![],
        };
        view.locate(sim);
        view
    }

    pub fn names(&self) -> Vec<Vec<String>> {
        self.names.clone()
    }

    /// For every net, the net of `old` that connected the same terminals.
    fn nets_in(&self, old: &View) -> Vec<Option<usize>> {
        let mut places = vec![None; self.net_count];
        for device in &self.netlist.devices {
            let Some(before) = old.netlist.device(&device.id) else { continue };
            for (&net, &was) in device.nets.iter().zip(&before.nets) {
                places[net as usize].get_or_insert(was as usize);
            }
        }
        if let Some(ground) = places.first_mut() {
            *ground = Some(0);
        }
        places
    }

    /// For every reading, its place among those of `old`.
    fn readings_in(&self, old: &View) -> Vec<Option<usize>> {
        let mut places = HashMap::new();
        let mut at = 0;
        for (device, names) in old.netlist.devices.iter().zip(&old.names) {
            for name in names {
                places.insert((device.id.as_str(), device.model.as_str(), name.as_str()), at);
                at += 1;
            }
        }
        let devices = self.netlist.devices.iter().zip(&self.names);
        devices
            .flat_map(|(d, names)| {
                names.iter().map(|n| (d.id.as_str(), d.model.as_str(), n.as_str()))
            })
            .map(|key| places.get(&key).copied())
            .collect()
    }

    fn locate(&mut self, sim: &Simulation) {
        self.generation = sim.generation();
        let layout = sim.layout();
        let shown = sim.netlist();
        let shown_nets: HashMap<&str, &[u32]> =
            shown.devices.iter().map(|d| (d.id.as_str(), d.nets.as_slice())).collect();

        // Net numbers belong to one version of a circuit, so nets are found by what they connect.
        self.nets = vec![None; self.net_count];
        for device in &self.netlist.devices {
            let Some(nets) = shown_nets.get(device.id.as_str()) else { continue };
            for (&net, old) in device.nets.iter().zip(*nets) {
                let place = &mut self.nets[net as usize];
                if place.is_none() {
                    *place = layout.nets.iter().position(|n| n == old);
                }
            }
        }
        if let Some(ground) = self.nets.first_mut() {
            *ground = layout.nets.iter().position(|&n| n == bench_engine::GROUND).or(*ground);
        }

        self.readings.clear();
        for (device, names) in self.netlist.devices.iter().zip(&self.names) {
            let found = layout
                .devices
                .iter()
                .enumerate()
                .find(|(_, d)| d.id == device.id && d.model == device.model);
            match found {
                Some((i, d)) => {
                    let terminals = (0..d.terminals).map(|t| Place::Current(d.first_terminal + t));
                    let states = (0..d.states.len()).map(|s| Place::State(d.first_state + s));
                    self.readings
                        .extend(terminals.chain([Place::Power(i)]).chain(states).map(Some));
                }
                None => self.readings.extend(names.iter().map(|_| None)),
            }
        }
        self.voltages.resize(layout.nets.len(), 0.0);
        self.currents.resize(layout.terminal_count, 0.0);
        self.powers.resize(layout.devices.len(), 0.0);
        self.states.resize(layout.state_count, 0.0);
    }

    /// Fills `voltages` and `readings` with the values at the moment shown.
    pub fn read(&mut self, sim: &Simulation, voltages: &mut Vec<f32>, readings: &mut Vec<f32>) {
        if sim.generation() != self.generation {
            self.locate(sim);
        }
        sim.read_voltages(&mut self.voltages);
        sim.read_currents(&mut self.currents);
        sim.read_powers(&mut self.powers);
        sim.read_states(&mut self.states);
        voltages.clear();
        voltages.extend(self.nets.iter().map(|n| n.map_or(f32::NAN, |i| self.voltages[i])));
        readings.clear();
        readings.extend(self.readings.iter().map(|place| match place {
            Some(Place::Current(i)) => self.currents[*i],
            Some(Place::Power(i)) => self.powers[*i],
            Some(Place::State(i)) => self.states[*i],
            None => f32::NAN,
        }));
    }
}

/// Real time that means and effective values cover, in seconds. It holds whole periods of both 50
/// and 60 Hz, and is short enough to see something blink.
const WINDOW: f64 = 0.1;
/// Pieces that the window is made of.
const PIECES: f64 = 24.0;

/// Mean and effective value of every reading over the last moments.
///
/// What is in the middle of the window counts most, so that a tone reads steadily wherever its
/// periods happen to begin and end.
#[derive(Default)]
pub(crate) struct Averages {
    pieces: VecDeque<Piece>,
    scratch: (Vec<f32>, Vec<f32>),
}

#[derive(Default)]
struct Piece {
    duration: f64,
    /// Simulated time in its middle.
    middle: f64,
    voltages: Sums,
    readings: Sums,
}

/// Sums over time of every value and of its square.
#[derive(Default)]
struct Sums(Vec<(f64, f64)>);

impl Sums {
    fn add(&mut self, values: &[f32], weight: f64) {
        self.0.resize(values.len(), (0.0, 0.0));
        for (sum, &v) in self.0.iter_mut().zip(values) {
            let v = f64::from(v);
            sum.0 += v * weight;
            sum.1 += v * v * weight;
        }
    }

    /// Puts every value in its new place. What had none before is unknown.
    fn rearrange(&mut self, places: &[Option<usize>]) {
        const UNKNOWN: (f64, f64) = (f64::NAN, f64::NAN);
        let old = std::mem::take(&mut self.0);
        let value = |p: &Option<usize>| p.and_then(|i| old.get(i).copied()).unwrap_or(UNKNOWN);
        self.0 = places.iter().map(value).collect();
    }
}

impl Averages {
    pub fn clear(&mut self) {
        self.pieces.clear();
    }

    /// Counts the values at this moment for `duration` seconds. `speed` tells how much simulated
    /// time the window holds.
    pub fn add(&mut self, view: &mut View, sim: &Simulation, duration: f64, speed: f64) {
        if duration <= 0.0 {
            return;
        }
        let window = WINDOW * speed;
        if self.pieces.back().is_none_or(|p| p.duration + duration > window / PIECES) {
            self.pieces.push_back(Piece::default());
        }
        let now = sim.time();
        while self.pieces.len() > 2
            && self.pieces.front().is_some_and(|p| (now - p.middle).abs() > window)
        {
            self.pieces.pop_front();
        }
        let (voltages, readings) = &mut self.scratch;
        view.read(sim, voltages, readings);
        let piece = self.pieces.back_mut().expect("just added");
        piece.voltages.add(voltages, duration);
        piece.readings.add(readings, duration);
        let total = piece.duration + duration;
        piece.middle = (piece.middle * piece.duration + now * duration) / total;
        piece.duration = total;
    }

    /// Goes on with another version of the circuit.
    pub fn follow(&mut self, old: &View, new: &View) {
        let nets = new.nets_in(old);
        let readings = new.readings_in(old);
        for piece in &mut self.pieces {
            piece.voltages.rearrange(&nets);
            piece.readings.rearrange(&readings);
        }
    }

    /// Appends to `out` every value now, then their means, then their effective values, first for
    /// the nets and then for the readings of the devices. Returns how many there are of each.
    pub fn write(
        &mut self,
        view: &mut View,
        sim: &Simulation,
        speed: f64,
        out: &mut Vec<f32>,
    ) -> (usize, usize) {
        let (voltages, readings) = &mut self.scratch;
        view.read(sim, voltages, readings);
        let now = sim.time();
        let window = WINDOW * speed;
        let weights: Vec<f64> = self
            .pieces
            .iter()
            .map(|p| {
                let age = ((now - p.middle).abs() / window).clamp(0.0, 1.0);
                (PI * age).sin().powi(2) + 1e-6
            })
            .collect();
        let mut finish = |now: &[f32], sums: fn(&Piece) -> &Sums| {
            let mut means = Vec::with_capacity(now.len());
            let mut effective = Vec::with_capacity(now.len());
            for (i, &value) in now.iter().enumerate() {
                let (mut total, mut sum, mut squares) = (0.0, 0.0, 0.0);
                for (piece, weight) in self.pieces.iter().zip(&weights) {
                    let Some(&(s, q)) = sums(piece).0.get(i) else { continue };
                    if q.is_finite() {
                        total += weight * piece.duration;
                        sum += weight * s;
                        squares += weight * q;
                    }
                }
                let known = total > 0.0 && !value.is_nan();
                means.push(if known { (sum / total) as f32 } else { value });
                effective.push(if known { (squares / total).sqrt() as f32 } else { value.abs() });
            }
            out.extend_from_slice(now);
            out.extend(means);
            out.extend(effective);
        };
        finish(voltages, |p| &p.voltages);
        finish(readings, |p| &p.readings);
        (voltages.len(), readings.len())
    }
}
