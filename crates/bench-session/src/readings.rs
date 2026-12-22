//! What every net and device is doing, in the order of the newest circuit.

use bench_engine::{Netlist, Simulation};
use std::collections::HashMap;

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

/// Mean and effective value of every reading over the time between two frames.
#[derive(Default)]
pub(crate) struct Averages {
    duration: f64,
    voltages: Sums,
    readings: Sums,
    scratch: (Vec<f32>, Vec<f32>),
}

#[derive(Default)]
struct Sums {
    values: Vec<(f64, f64)>,
}

impl Sums {
    fn add(&mut self, values: &[f32], weight: f64) {
        self.values.resize(values.len(), (0.0, 0.0));
        for (sum, &v) in self.values.iter_mut().zip(values) {
            let v = f64::from(v);
            sum.0 += v * weight;
            sum.1 += v * v * weight;
        }
    }

    /// Values now, then their means, then their effective values.
    fn finish(&mut self, now: &[f32], duration: f64, out: &mut Vec<f32>) {
        out.extend_from_slice(now);
        if duration > 0.0 && self.values.len() == now.len() {
            out.extend(self.values.iter().map(|s| (s.0 / duration) as f32));
            out.extend(self.values.iter().map(|s| (s.1 / duration).sqrt() as f32));
        } else {
            out.extend_from_slice(now);
            out.extend(now.iter().map(|v| v.abs()));
        }
        self.values.clear();
    }
}

impl Averages {
    /// Counts the values at this moment for `duration` seconds.
    pub fn add(&mut self, view: &mut View, sim: &Simulation, duration: f64) {
        if duration <= 0.0 {
            return;
        }
        let (voltages, readings) = &mut self.scratch;
        view.read(sim, voltages, readings);
        self.voltages.add(voltages, duration);
        self.readings.add(readings, duration);
        self.duration += duration;
    }

    /// Appends all readings to `out` and starts the next average. Returns how many nets and
    /// device readings there are.
    pub fn take(
        &mut self,
        view: &mut View,
        sim: &Simulation,
        out: &mut Vec<f32>,
    ) -> (usize, usize) {
        let (voltages, readings) = &mut self.scratch;
        view.read(sim, voltages, readings);
        self.voltages.finish(voltages, self.duration, out);
        self.readings.finish(readings, self.duration, out);
        self.duration = 0.0;
        (voltages.len(), readings.len())
    }
}
