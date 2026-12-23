//! From voltages to a part. Transistors come first, because parts of them also look like diodes.

use crate::rig::{HIGH, LOW, PIN_DOWN, PIN_UP, Reading, Rig, SUPPLY, Tie, Ties};
use crate::{Contact, Diode, Finding, Resistor};
use bench_engine::EngineError;

type Result<T> = std::result::Result<T, EngineError>;

/// The smallest and largest values that it can tell from nothing.
const LEAST_FARADS: f64 = 25e-12;
const LEAST_HENRIES: f64 = 10e-6;
const MOST_OHMS: f64 = 50e6;
/// Above this resistance it does not look for an inductor.
const MOST_COIL_OHMS: f64 = 2100.0;
/// Below this the series resistance of a capacitor drowns.
const LEAST_FARADS_FOR_ESR: f64 = 20e-9;

const PAIRS: [(usize, usize); 3] = [(0, 1), (1, 2), (0, 2)];
/// Every order of the three contacts.
const ORDERS: [[usize; 3]; 6] = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

fn contact(index: usize) -> Contact {
    index as Contact + 1
}

fn ties(some: &[(usize, Tie)]) -> Ties {
    let mut all = [Tie::Open; 3];
    for &(i, tie) in some {
        all[i] = tie;
    }
    all
}

pub fn identify(rig: &Rig) -> Result<Finding> {
    if let Some(cell) = cell(rig)? {
        return Ok(cell);
    }
    if let Some(transistor) = bipolar_or_mosfet(rig)? {
        return Ok(transistor);
    }
    if let Some(jfet) = jfet(rig)? {
        return Ok(jfet);
    }
    // An electrolytic capacitor also conducts one way only, but it takes its time in both.
    if let Some(capacitor) = capacitor(rig, 1e-9)? {
        return Ok(capacitor);
    }
    let diodes = diodes(rig)?;
    if !diodes.is_empty() {
        return Ok(Finding::Diodes { diodes });
    }
    if let Some(capacitor) = capacitor(rig, LEAST_FARADS)? {
        return Ok(capacitor);
    }
    let resistors = resistors(rig)?;
    if let [only] = resistors[..]
        && let Some(coil) = inductor(rig, only)?
    {
        return Ok(coil);
    }
    if !resistors.is_empty() {
        return Ok(Finding::Resistors { resistors });
    }
    Ok(Finding::Unknown)
}

/// Discharging the part does not help if it is a battery. The small resistors tell it from parts that
/// only leak a little current of their own.
fn cell(rig: &Rig) -> Result<Option<Finding>> {
    let reading = rig.settle([Tie::down(LOW); 3])?;
    let [plus, .., minus] = {
        let mut order = [0, 1, 2];
        order.sort_by(|&a, &b| reading.volts[b].total_cmp(&reading.volts[a]));
        order
    };
    let volts = reading.across(plus, minus);
    Ok((volts > 0.05).then(|| Finding::Cell { plus: contact(plus), minus: contact(minus), volts }))
}

/// The same test for both polarities. A P type is tested with everything upside down.
#[derive(Clone, Copy)]
struct Side {
    is_n: bool,
}
impl Side {
    /// Towards the end where an N type has its emitter or source.
    fn common(self, ohms: f64) -> Tie {
        if self.is_n { Tie::down(ohms) } else { Tie::up(ohms) }
    }
    fn supply(self, ohms: f64) -> Tie {
        if self.is_n { Tie::up(ohms) } else { Tie::down(ohms) }
    }
    fn common_pin(self) -> Tie {
        self.common(if self.is_n { PIN_DOWN } else { PIN_UP })
    }
    fn supply_pin(self) -> Tie {
        self.supply(if self.is_n { PIN_UP } else { PIN_DOWN })
    }
    /// Counts as positive what flows into an N type.
    fn sign(self, value: f64) -> f64 {
        if self.is_n { value } else { -value }
    }
}
const SIDES: [Side; 2] = [Side { is_n: true }, Side { is_n: false }];

/// Something that is closed, and opens when a little current is sent to the third contact.
fn bipolar_or_mosfet(rig: &Rig) -> Result<Option<Finding>> {
    let mut best: Option<(f64, Side, [usize; 3], Reading)> = None;
    for side in SIDES {
        for [load, control, common] in ORDERS {
            let with = |tie| {
                rig.settle(ties(&[
                    (load, side.supply(LOW)),
                    (control, tie),
                    (common, side.common_pin()),
                ]))
            };
            let closed = side.sign(with(side.common(LOW))?.amps(load));
            if closed > 100e-6 {
                continue;
            }
            let open = with(side.supply(HIGH))?;
            let gained = side.sign(open.amps(load)) - closed;
            if gained > 30e-6 && best.as_ref().is_none_or(|(most, ..)| gained > *most) {
                best = Some((gained, side, [load, control, common], open));
            }
        }
    }
    let Some((_, side, order, open)) = best else { return Ok(None) };
    if side.sign(open.amps(order[1])) > 1e-6 {
        bipolar(rig, side, order, &open).map(Some)
    } else {
        mosfet(rig, side, order).map(Some)
    }
}

/// The gain is measured with the resistor in the collector and in the emitter. The larger result
/// counts, because a transistor with much gain runs out of voltage in the first test.
fn bipolar(rig: &Rig, side: Side, order: [usize; 3], in_collector: &Reading) -> Result<Finding> {
    let [collector, base, emitter] = order;
    let in_emitter = rig.settle(ties(&[
        (collector, side.supply_pin()),
        (base, side.supply(HIGH)),
        (emitter, side.common(LOW)),
    ]))?;
    let gain = (in_collector.amps(collector) / in_collector.amps(base))
        .max(-in_emitter.amps(emitter) / in_emitter.amps(base) - 1.0);
    Ok(Finding::Bipolar {
        npn: side.is_n,
        base: contact(base),
        collector: contact(collector),
        emitter: contact(emitter),
        gain,
        volts: side.sign(in_collector.across(base, emitter)),
    })
}

fn mosfet(rig: &Rig, side: Side, [drain, gate, source]: [usize; 3]) -> Result<Finding> {
    // The gate voltage at which the drain is halfway between open and closed.
    let (mut closed, mut open) = (0.0, SUPPLY);
    let mut threshold = SUPPLY;
    for _ in 0..12 {
        let volts = (closed + open) / 2.0;
        let at_gate = if side.is_n { volts } else { SUPPLY - volts };
        let reading = rig.settle(ties(&[
            (drain, side.supply(LOW)),
            (gate, Tie::To { volts: at_gate, ohms: LOW }),
            (source, side.common_pin()),
        ]))?;
        threshold = reading.across(gate, source);
        if side.sign(reading.across(drain, source)) < SUPPLY / 2.0 {
            open = volts;
        } else {
            closed = volts;
        }
    }
    let farads = capacitance(rig, gate, source, Some(drain))?.unwrap_or(0.0);
    let backwards = rig.settle(ties(&[
        (source, side.supply(LOW)),
        (drain, side.common_pin()),
        (gate, side.common_pin()),
    ]))?;
    let conducts = side.sign(backwards.amps(source)) > 1e-3;
    Ok(Finding::Mosfet {
        n_channel: side.is_n,
        gate: contact(gate),
        drain: contact(drain),
        source: contact(source),
        threshold,
        farads,
        diode: conducts.then(|| side.sign(backwards.across(source, drain))),
    })
}

/// Something that is open until the third contact closes it, which is a diode to both ends.
fn jfet(rig: &Rig) -> Result<Option<Finding>> {
    let mut best: Option<(f64, Finding)> = None;
    for side in SIDES {
        for [drain, gate, source] in ORDERS {
            // Forwards the gate conducts to the channel, and backwards it does not.
            let (hot, cold) = (
                rig.settle(ties(&[(gate, side.supply(LOW)), (source, side.common_pin())]))?,
                rig.settle(ties(&[(gate, side.common(LOW)), (source, side.supply_pin())]))?,
            );
            if side.sign(hot.amps(gate)) < 1e-3 || side.sign(-cold.amps(gate)) > 10e-6 {
                continue;
            }
            let with = |tie| {
                rig.settle(ties(&[
                    (drain, side.supply_pin()),
                    (gate, tie),
                    (source, side.common(LOW)),
                ]))
            };
            let reading = with(side.common(HIGH))?;
            let amps = side.sign(-reading.amps(source));
            let more = side.sign(-with(side.supply(HIGH))?.amps(source));
            if amps < 20e-6 || more - amps < 50e-6 {
                continue;
            }
            if best.as_ref().is_none_or(|(most, _)| amps > most * 1.001) {
                let finding = Finding::Jfet {
                    n_channel: side.is_n,
                    gate: contact(gate),
                    drain: contact(drain),
                    source: contact(source),
                    amps,
                    gate_volts: reading.across(gate, source),
                };
                best = Some((amps, finding));
            }
        }
    }
    Ok(best.map(|(_, finding)| finding))
}

/// Resistance as it appears at the small and at the large test current. `None` for no current.
fn apparent_ohms(rig: &Rig, from: usize, to: usize) -> Result<Option<(f64, f64, Reading)>> {
    let strong = rig.settle(ties(&[(from, Tie::up(LOW)), (to, Tie::DOWN)]))?;
    let weak = rig.settle(ties(&[(from, Tie::up(HIGH)), (to, Tie::DOWN)]))?;
    if weak.across(from, to) / weak.amps(from) > MOST_OHMS || weak.amps(from) <= 0.0 {
        return Ok(None);
    }
    let ohms = |r: &Reading| r.across(from, to) / r.amps(from);
    Ok(Some((ohms(&weak), ohms(&strong), strong)))
}

/// A diode's voltage hardly depends on the current, so its resistance seems to.
fn diodes(rig: &Rig) -> Result<Vec<Diode>> {
    let mut found = Vec::new();
    for (a, b) in PAIRS.into_iter().flat_map(|(a, b)| [(a, b), (b, a)]) {
        let Some((weak, strong, reading)) = apparent_ohms(rig, a, b)? else { continue };
        let volts = reading.across(a, b);
        if weak > 3.0 * strong && volts < 4.6 {
            found.push((a, b, volts));
        }
    }
    let joins = |a: usize, b: usize| found.iter().any(|&(x, y, _)| (x, y) == (a, b));
    found
        .iter()
        // Two diodes in series look like a third one from end to end.
        .filter(|&&(a, b, _)| !(joins(a, 3 - a - b) && joins(3 - a - b, b)))
        .map(|&(anode, cathode, volts)| {
            Ok(Diode {
                anode: contact(anode),
                cathode: contact(cathode),
                volts,
                farads: capacitance(rig, cathode, anode, None)?.unwrap_or(0.0),
            })
        })
        .collect()
}

fn resistors(rig: &Rig) -> Result<Vec<Resistor>> {
    let mut found = Vec::new();
    for (a, b) in PAIRS {
        if let Some((weak, strong, _)) = apparent_ohms(rig, a, b)? {
            let ohms = if strong < 10e3 { strong } else { weak };
            found.push(Resistor { contacts: [contact(a), contact(b)], ohms: ohms.max(0.0) });
        }
    }
    if let [first, second, third] = found[..] {
        // The largest of three is the other two in series.
        let largest = first.ohms.max(second.ohms).max(third.ohms);
        let index = found.iter().position(|r| r.ohms == largest).unwrap_or(2);
        found.remove(index);
    }
    Ok(found)
}

/// The largest capacitor between any two contacts.
fn capacitor(rig: &Rig, least: f64) -> Result<Option<Finding>> {
    let mut best: Option<(f64, usize, usize)> = None;
    for (a, b) in PAIRS {
        // Diodes only have capacitance one way.
        let Some(forwards) = capacitance(rig, a, b, None)? else { continue };
        let Some(backwards) = capacitance(rig, b, a, None)? else { continue };
        let farads = forwards.min(backwards);
        if farads >= least && best.is_none_or(|(most, ..)| farads > most * 1.01) {
            best = Some((farads, a, b));
        }
    }
    let Some((farads, a, b)) = best else { return Ok(None) };
    let esr = if farads >= LEAST_FARADS_FOR_ESR { Some(esr(rig, a, b, farads)?) } else { None };
    Ok(Some(Finding::Capacitor { contacts: [contact(a), contact(b)], farads, esr }))
}

/// Times how long the voltage takes to reach a fifth of the supply. `None` if it is there at once,
/// or never. `grounded` is a contact that is tied down together with `to`.
fn capacitance(rig: &Rig, from: usize, to: usize, grounded: Option<usize>) -> Result<Option<f64>> {
    const GOAL: f64 = SUPPLY / 5.0;
    for (ohms, first, last) in [(HIGH, 20e-6, 0.5), (LOW, 20e-9, 100.0)] {
        let mut tied = ties(&[(from, Tie::up(ohms)), (to, Tie::DOWN)]);
        if let Some(other) = grounded {
            tied[other] = Tie::DOWN;
        }
        let mut window = first;
        while window < last {
            let seen = rig.watch(tied, window)?;
            let above = seen.iter().position(|(_, r)| r.across(from, to) >= GOAL);
            if let Some(index) = above {
                if index == 0 {
                    return Ok(None);
                }
                let ((t0, before), (t1, after)) = (&seen[index - 1], &seen[index]);
                let (v0, v1) = (before.across(from, to), after.across(from, to));
                let time = t0 + (t1 - t0) * (GOAL - v0) / (v1 - v0);
                let resistance = ohms + PIN_DOWN;
                return Ok(Some(time / (resistance * (SUPPLY / (SUPPLY - GOAL)).ln())));
            }
            window *= 4.0;
        }
    }
    Ok(None)
}

/// The voltage that is there before any charge has built up.
fn esr(rig: &Rig, a: usize, b: usize, farads: f64) -> Result<f64> {
    let seen = rig.watch(ties(&[(a, Tie::up(LOW)), (b, Tie::DOWN)]), 0.005 * LOW * farads)?;
    let (t0, early) = seen[seen.len() / 2];
    let (t1, late) = seen[seen.len() - 1];
    let (v0, v1) = (early.across(a, b), late.across(a, b));
    let at_first = v0 - (v1 - v0) * t0 / (t1 - t0);
    Ok((at_first / early.amps(a)).max(0.0))
}

/// Times how long the current takes to reach half of what the resistance allows.
fn inductor(rig: &Rig, coil: Resistor) -> Result<Option<Finding>> {
    if coil.ohms > MOST_COIL_OHMS {
        return Ok(None);
    }
    let [a, b] = coil.contacts.map(|contact| usize::from(contact) - 1);
    let around = coil.ohms + PIN_UP + PIN_DOWN;
    let half = SUPPLY / around / 2.0;
    let mut window = 0.2e-6;
    while window < 100.0 {
        let seen = rig.watch(ties(&[(a, Tie::UP), (b, Tie::DOWN)]), window)?;
        // The capacitance between the turns lets a short spike through at first.
        if let Some(below) = seen.iter().rposition(|(_, r)| r.amps(a) < half)
            && below + 1 < seen.len()
        {
            let ((t0, before), (t1, after)) = (&seen[below], &seen[below + 1]);
            let share = (half - before.amps(a)) / (after.amps(a) - before.amps(a));
            let time = t0 + (t1 - t0) * share;
            let henries = time * around / std::f64::consts::LN_2;
            return Ok((henries >= LEAST_HENRIES).then_some(Finding::Inductor {
                contacts: coil.contacts,
                henries,
                ohms: coil.ohms,
            }));
        }
        if seen[0].1.amps(a) >= half {
            return Ok(None);
        }
        window *= 4.0;
    }
    Ok(None)
}
