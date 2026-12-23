//! Digital parts: what every chip and every single gate has in common, and the
//! logic of the 74HC family.
//!
//! To the circuit around it, an output is a resistance to one of the supplies
//! and an input is a voltage compared with a threshold. Between two changes a
//! chip is therefore a handful of constant resistors, which cost next to
//! nothing, and many gates can run next to live sound.

use crate::circuit::{Builder, Cause, Held};
use crate::devices::blocks::AmplifyingGate;
use crate::noise::hash;
use crate::spec::*;

const POS: (f64, f64) = (0.0, 1e12);
const SHARE: (f64, f64) = (0.05, 0.95);

pub(super) const STATES: &[StateInfo] = &[st(
    "floating_inputs",
    "",
    "How many inputs are connected to nothing. They read whatever their surroundings make of them.",
)];

const fn params(ohms: f64, rise: f64, fall: f64, volts: (f64, f64), amps: f64) -> [Param; 7] {
    [
        fixed(
            "output_resistance",
            "Ω",
            ohms,
            (0.1, 1e6),
            "Resistance of an output at a supply of 4.5 V. Lower at higher supply voltages.",
        )
        .varies(Spread::Relative(0.2)),
        fixed("rise", "", rise, SHARE, "Share of the supply above which an input counts as high.")
            .varies(Spread::Relative(0.04)),
        fixed("fall", "", fall, SHARE, "Share of the supply below which an input counts as low.")
            .varies(Spread::Relative(0.04)),
        fixed("min_supply", "V", volts.0, (0.5, 100.0), "Supply voltage it needs."),
        fixed("max_supply", "V", volts.1, POS, "Supply voltage it survives. 0 for unlimited."),
        fixed(
            "max_output_current",
            "A",
            amps,
            POS,
            "Rated current of an output. It lasts a while at up to twice that. 0 for unlimited.",
        ),
        fixed("thermal_resistance", "K/W", 70.0, (0.1, 1e4), "Junction to ambient."),
    ]
}
/// Supply voltage the 74HC family needs and survives.
const HC: (f64, f64) = (2.0, 7.0);
/// Ordinary inputs and outputs.
pub(super) const GATE: &[Param] = &params(40.0, 0.51, 0.49, HC, 35e-3);
/// Inputs with hysteresis.
pub(super) const SCHMITT: &[Param] = &params(40.0, 0.53, 0.31, HC, 35e-3);
/// Outputs made for long wires and LEDs.
pub(super) const DRIVER: &[Param] = &params(27.0, 0.51, 0.49, HC, 35e-3);
/// The older family for up to 18 V.
pub(super) const CMOS_4000: &[Param] = &params(450.0, 0.505, 0.495, (3.0, 20.0), 10e-3);

/// Several inputs, one bit each, sorted by the names of their terminals.
#[derive(Clone, Copy)]
pub(super) struct Bits {
    bits: u32,
    width: u32,
}
impl Bits {
    fn get(self, k: u32) -> bool {
        self.bits >> k & 1 == 1
    }
    /// `width` bits from bit `from` on.
    pub fn part(self, from: u32, width: u32) -> u32 {
        self.bits >> from & ((1 << width) - 1)
    }
    pub fn all(self) -> bool {
        self.bits == (1 << self.width) - 1
    }
    pub fn any(self) -> bool {
        self.bits != 0
    }
    fn rises(self, was: Bits, k: u32) -> bool {
        self.get(k) && !was.get(k)
    }
}

/// Outputs, one bit each, sorted by the names of their terminals.
#[derive(Clone, Copy)]
pub(super) struct Out {
    pub high: u32,
    /// Outputs that are not let go of.
    pub on: u32,
}
impl Out {
    fn always(high: u32) -> Self {
        Self { high, on: !0 }
    }
}

/// All bits set or none.
fn every(on: bool) -> u32 {
    if on { !0 } else { 0 }
}
fn bit(on: bool, k: u32) -> u32 {
    u32::from(on) << k
}

/// `count` gates with `width` inputs each.
pub(super) fn gates(i: Bits, count: u32, width: u32, gate: impl Fn(Bits) -> bool) -> Out {
    let one = |k| bit(gate(Bits { bits: i.part(k * width, width), width }), k);
    Out::always((0..count).map(one).sum())
}

/// 74HC126: a, oe for each buffer.
pub(super) fn switched_buffers(i: Bits) -> Out {
    let pick = |from| (0..4).map(|k| bit(i.get(2 * k + from), k)).sum();
    Out { high: pick(0), on: pick(1) }
}

/// One bit per group of four, as four bits each.
pub(super) fn spread(groups: u32) -> u32 {
    ((groups & 1) * 0x0F) | ((groups >> 1 & 1) * 0xF0)
}

/// 74HC138: /g2a, /g2b, a, b, c, g1.
pub(super) fn decoder(i: Bits) -> Out {
    let works = i.get(5) && i.part(0, 2) == 0;
    Out::always(!bit(works, i.part(2, 3)))
}

/// 74HC139: /1g, /2g, 1a, 1b, 2a, 2b.
pub(super) fn two_decoders(i: Bits) -> Out {
    let low = |k: u32| bit(!i.get(k), 4 * k + i.part(2 + 2 * k, 2));
    Out::always(!(low(0) | low(1)))
}

/// 74HC157: /g, then a and b of each switch, s.
pub(super) fn selector(i: Bits) -> Out {
    let from = 1 + u32::from(i.get(9));
    let one = |k| bit(i.get(2 * k + from) && !i.get(0), k);
    Out::always((0..4).map(one).sum())
}

/// 74HC245: /oe, group a, group b, dir. Outputs are group a, then group b.
pub(super) fn transceiver(i: Bits) -> Out {
    let (a, b) = (i.part(1, 8), i.part(9, 8));
    let on = match (i.get(0), i.get(17)) {
        (true, _) => 0,
        (false, true) => 0xFF00,
        (false, false) => 0x00FF,
    };
    Out { high: b | a << 8, on }
}

/// 74HC74: /1clr, /1pre, /2clr, /2pre, 1clk, 1d, 2clk, 2d. The outputs are
/// /1q, /2q, 1q, 2q.
pub(super) fn flip_flops(i: Bits, was: Bits, m: &mut u32) -> Out {
    let mut high = 0;
    for k in 0..2 {
        let (clear, preset) = (!i.get(2 * k), !i.get(2 * k + 1));
        if clear || preset {
            *m = *m & !(1 << k) | bit(preset, k);
        } else if i.rises(was, 4 + 2 * k) {
            *m = *m & !(1 << k) | bit(i.get(5 + 2 * k), k);
        }
        let q = *m >> k & 1 == 1;
        high |= bit(!q || clear, k) | bit(q, 2 + k);
    }
    Out::always(high)
}

/// 74HC174 and 74HC273: /clr, the inputs, clk.
pub(super) fn register(i: Bits, was: Bits, m: &mut u32, width: u32) -> Out {
    if !i.get(0) {
        *m = 0;
    } else if i.rises(was, 1 + width) {
        *m = i.part(1, width);
    }
    Out::always(*m)
}

/// 74HC374 and 74HC574: /oe, the inputs, clk.
pub(super) fn switched_register(i: Bits, was: Bits, m: &mut u32) -> Out {
    if i.rises(was, 9) {
        *m = i.part(1, 8);
    }
    Out { high: *m, on: every(!i.get(0)) }
}

/// 74HC373 and 74HC573: /oe, the inputs, le.
pub(super) fn latches(i: Bits, m: &mut u32) -> Out {
    if i.get(9) {
        *m = i.part(1, 8);
    }
    Out { high: *m, on: every(!i.get(0)) }
}

/// 74HC163: /clr, /load, a, b, c, clk, d, enp, ent. The outputs are qa to qd
/// and rco.
pub(super) fn counter(i: Bits, was: Bits, m: &mut u32) -> Out {
    *m &= 15;
    if i.rises(was, 5) {
        if !i.get(0) {
            *m = 0;
        } else if !i.get(1) {
            *m = i.part(2, 3) | bit(i.get(6), 3);
        } else if i.get(7) && i.get(8) {
            *m = (*m + 1) & 15;
        }
    }
    Out::always(*m | bit(*m == 15 && i.get(8), 4))
}

/// 74HC393: 1clk, 1clr, 2clk, 2clr.
pub(super) fn two_counters(i: Bits, was: Bits, m: &mut u32) -> Out {
    for k in 0..2 {
        let (clock, place) = (2 * k, 4 * k);
        let count = *m >> place & 15;
        let next = if i.get(clock + 1) {
            0
        } else if was.get(clock) && !i.get(clock) {
            (count + 1) & 15
        } else {
            count
        };
        *m = *m & !(15 << place) | next << place;
    }
    Out::always(*m)
}

/// 74HC164: /clr, a, b, clk.
pub(super) fn shift_out(i: Bits, was: Bits, m: &mut u32) -> Out {
    if !i.get(0) {
        *m = 0;
    } else if i.rises(was, 3) {
        *m = (*m << 1 | bit(i.get(1) && i.get(2), 0)) & 0xFF;
    }
    Out::always(*m)
}

/// 74HC165: a, b, c, clk, d, e, f, g, h, inh, ser, sh/ld. The outputs are /qh
/// and qh.
pub(super) fn shift_in(i: Bits, was: Bits, m: &mut u32) -> Out {
    let clock = |i: Bits| i.get(3) || i.get(9);
    if !i.get(11) {
        *m = i.part(0, 3) | i.part(4, 5) << 3;
    } else if clock(i) && !clock(was) {
        *m = (*m << 1 | bit(i.get(10), 0)) & 0xFF;
    }
    let last = *m >> 7 & 1 == 1;
    Out::always(bit(!last, 0) | bit(last, 1))
}

/// 74HC595: /oe, /srclr, rclk, ser, srclk. The outputs are qa to qh and qh'.
/// The storage register is kept in the upper eight bits.
pub(super) fn shift_and_store(i: Bits, was: Bits, m: &mut u32) -> Out {
    let (mut shift, mut store) = (*m & 0xFF, *m >> 8 & 0xFF);
    // With both clocks tied together the storage is one bit behind.
    if i.rises(was, 2) {
        store = shift;
    }
    if !i.get(1) {
        shift = 0;
    } else if i.rises(was, 4) {
        shift = (shift << 1 | bit(i.get(3), 0)) & 0xFF;
    }
    *m = shift | store << 8;
    Out { high: store | bit(shift >> 7 == 1, 8), on: bit(true, 8) | every(!i.get(0)) & 0xFF }
}

/// CD4047. Terminals in the order of their names: /astable, astable, rc_common,
/// reset, retrigger, trigger+, trigger-; outputs /q, c, osc_out, q, r.
///
/// Two inverters in a row form the oscillator. The capacitor carries each jump
/// of the second one back to the input, beyond the supplies.
pub(super) fn multivibrator(i: Bits, was: Bits, m: &mut u32) -> Out {
    const HIGH: u32 = 1;
    const Q: u32 = 2;
    const PULSE: u32 = 4;
    const AGAIN: u32 = 8;
    let mut s = *m & 0xF;
    let astable = !i.get(0) || i.get(1);
    let started = (i.rises(was, 5) && !i.get(6)) || (!i.get(6) && was.get(6) && i.get(5));
    if i.get(3) {
        s &= !(Q | PULSE | AGAIN);
    } else if !astable && started && s & PULSE == 0 {
        s |= PULSE;
    } else if !astable && i.rises(was, 4) && s & PULSE != 0 {
        s |= AGAIN;
    }
    let charged = i.get(2);
    if s & HIGH != 0 && !charged {
        s &= !HIGH;
    } else if s & HIGH == 0 && charged {
        if astable {
            s = (s | HIGH) ^ Q;
        } else if s & PULSE != 0 {
            // The pulse lasts from this jump to the end of the cycle.
            if s & Q == 0 {
                s |= HIGH | Q;
            } else if s & AGAIN != 0 {
                s = s & !AGAIN | HIGH;
            } else {
                s &= !(Q | PULSE);
            }
        }
    }
    *m = s;
    let (high, q) = (s & HIGH != 0, s & Q != 0);
    let high = bit(!q, 0) | bit(high, 1) | bit(high, 2) | bit(q, 3) | bit(!high, 4);
    Out { high, on: every(true) }
}

/// A chip or gate with outputs that pull up and down.
pub(super) fn digital(
    b: &mut Builder,
    logic: impl Fn(Bits, Bits, &mut u32) -> Out + Send + Sync + 'static,
) {
    build(b, true, "", None, logic);
}
/// One whose outputs only pull down.
pub(super) fn pull_down(
    b: &mut Builder,
    logic: impl Fn(Bits, Bits, &mut u32) -> Out + Send + Sync + 'static,
) {
    build(b, false, "", None, logic);
}

/// A chip with one input, `free`, that may swing beyond the supplies.
pub(super) fn with_free_input(
    b: &mut Builder,
    free: &'static str,
    logic: impl Fn(Bits, Bits, &mut u32) -> Out + Send + Sync + 'static,
) {
    build(b, true, free, None, logic);
}

/// Inverting gates. Beside a crystal they amplify instead of switching.
pub(super) fn inverting(b: &mut Builder, count: u32, inputs: u32, kind: Inverting) {
    build(b, true, "", Some((inputs as usize, kind)), move |i, _, _| {
        gates(i, count, inputs, |x| match kind {
            Inverting::Nand => !x.all(),
            Inverting::Nor => !x.any(),
        })
    });
}
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Inverting {
    Nand,
    Nor,
}

// Latched states of a chip. Bits are kept as whole numbers.
const SEEN: usize = 0;
const MEMORY: usize = 1;
const HIGH: usize = 2;
const ON: usize = 3;
/// Supply voltage its outputs are set for, 0 while it does not work.
const POWER: usize = 4;
/// Steps in a row in which an output wanted to change.
const BUSY: usize = 5;
/// Inputs that conduct to the supply, and to ground.
const ABOVE: usize = 6;
const BELOW: usize = 7;
/// Voltage lost in each output.
const LOST: usize = 8;

/// Time by which an amplifying gate lags behind its input, and the resistance that models it.
const DELAY: f64 = 8e-9;
const LATE_OHMS: f64 = 100e3;

/// Drop of the protection diodes of an input, and the resistance behind them.
const DIODE: f64 = 0.6;
const DIODE_OHMS: f64 = 50.0;
const OFF: f64 = 1e-12;

/// Conductance of an output that loses `lost` volts at a supply of `power`:
/// like the transistor it is, it gives no more current beyond some voltage.
fn strength(power: f64, lost: f64, g: f64) -> f64 {
    let g = g * (power - 1.0).max(0.1) / 3.5;
    let knee = (power - 1.2).max(0.3);
    if lost < knee { g * (1.0 - 0.5 * lost / knee) } else { g * 0.5 * knee / lost }
}

fn build(
    b: &mut Builder,
    pulls_up: bool,
    free: &str,
    inverts: Option<(usize, Inverting)>,
    logic: impl Fn(Bits, Bits, &mut u32) -> Out + Send + Sync + 'static,
) {
    let terminals = b.terminals();
    let sorted = |wanted: fn(Role) -> bool| {
        let mut found: Vec<usize> =
            (0..terminals.len()).filter(|&i| wanted(terminals[i].role)).collect();
        found.sort_by_key(|&i| terminals[i].name);
        found
    };
    let inputs = sorted(Role::listens);
    let outputs = sorted(|r| matches!(r, Role::Output | Role::Both));
    let (vcc, gnd) =
        (b.pin(sorted(|r| r == Role::Supply)[0]), b.pin(sorted(|r| r == Role::Ground)[0]));
    let seed = b.seed();
    let at = b.aux(LOST + outputs.len());
    b.digital();

    let g_out = 1.0 / b.p("output_resistance");
    // Inputs and outputs of gates that amplify, which are none of the switching logic's business.
    let (mut analog_in, mut analog_out) = (0u32, 0u32);
    for (k, &pin) in outputs.iter().enumerate() {
        let out = b.pin(pin);
        if let Some((width, kind)) = inverts {
            let own = &inputs[k * width..(k + 1) * width];
            let hysteresis = b.p("rise") - b.p("fall");
            if hysteresis < 0.1 && own.iter().any(|&i| b.meets(i, "crystal")) {
                analog_out |= 1 << k;
                analog_in |= ((1 << width) - 1) << (k * width);
                // It follows its input a little late, which is what lets a crystal start even
                // without a resistor behind the output.
                let late = |b: &mut Builder, pin: usize| {
                    let (input, inside) = (b.pin(pin), b.node());
                    b.r(inside, gnd, LATE_OHMS);
                    b.c(inside, gnd, DELAY / LATE_OHMS);
                    b.gain(gnd, inside, input, gnd, 1.0 / LATE_OHMS);
                    inside
                };
                let first = late(b, own[0]);
                let last = if width > 1 { late(b, own[width - 1]) } else { first };
                b.nonlinear(
                    AmplifyingGate { g: g_out, any: kind == Inverting::Nor },
                    1.0,
                    [(vcc, gnd), (first, gnd), (last, gnd), (out, gnd)],
                    [(vcc, out), (out, gnd)],
                    [true, true],
                );
                continue;
            }
        }
        let drive = move |v: &Held, up: bool| {
            let aux = &v.aux[at..];
            let is = |word: usize| aux[word] as u32 >> k & 1 == 1;
            if is(ON) && is(HIGH) == up && aux[POWER] > 0.0 {
                strength(aux[POWER], aux[LOST + k], g_out)
            } else {
                OFF
            }
        };
        if pulls_up {
            b.held(vcc, out, 0.0, move |v| drive(v, true));
        }
        b.held(out, gnd, 0.0, move |v| drive(v, false));
    }

    // Protection diodes from every input to both supplies.
    let clamped = |pin: usize| terminals[pin].name != free;
    let held_in = inputs.iter().enumerate().filter(|(_, pin)| clamped(**pin));
    let clamps = held_in.clone().fold(0, |bits, (k, _)| bits | 1u32 << k);
    for (k, &pin) in held_in {
        let input = b.pin(pin);
        for (word, a, c) in [(ABOVE, input, vcc), (BELOW, gnd, input)] {
            b.held(a, c, DIODE, move |v| {
                if v.aux[at + word] as u32 >> k & 1 == 1 { 1.0 / DIODE_OHMS } else { OFF }
            });
        }
    }
    let floating: Vec<usize> = inputs.iter().copied().filter(|&pin| b.floats(pin)).collect();
    for &pin in &floating {
        let input = b.pin(pin);
        // It changes its mind at every tick.
        let drifts_up = move |v: &Held| hash(seed ^ pin as u64, v.tick) >> 40 & 1 == 1;
        const LEAK: f64 = 1e-9;
        b.held_ticking(vcc, input, move |v| if drifts_up(v) { LEAK } else { OFF });
        b.held_ticking(input, gnd, move |v| if drifts_up(v) { OFF } else { LEAK });
    }
    let count = floating.len() as f64;
    b.state("floating_inputs", move |_| count);

    let (rise, fall, least) = (b.p("rise"), b.p("fall"), 0.6 * b.p("min_supply"));
    let places = |b: &mut Builder, pins: &[usize]| -> Vec<usize> {
        pins.iter().map(|&p| b.pin(p).u as usize).collect()
    };
    let (ins, outs) = (places(b, &inputs), places(b, &outputs));
    let mask = (1u32 << outs.len()) - 1;
    let width = ins.len() as u32;
    let (plus, minus) = (vcc.u as usize, gnd.u as usize);
    b.latch(move |x, _, aux| {
        let aux = &mut aux[at..at + LOST + outs.len()];
        let (ground, supply) = (x[minus], x[plus] - x[minus]);

        // Inputs, and those pushed beyond the supplies.
        let seen = aux[SEEN] as u32;
        let (was_above, was_below) = (aux[ABOVE] as u32, aux[BELOW] as u32);
        let (mut now, mut above, mut below) = (0, 0, 0);
        for (k, &n) in ins.iter().enumerate() {
            let v = x[n] - ground;
            let threshold = if seen >> k & 1 == 1 { fall } else { rise };
            now |= bit(v > threshold * supply && analog_in >> k & 1 == 0, k as u32);
            let beyond = |was: u32, over: f64| {
                bit(over > if was >> k & 1 == 1 { DIODE } else { DIODE + 0.01 }, k as u32)
            };
            above |= beyond(was_above, v - supply);
            below |= beyond(was_below, -v);
        }
        let (above, below) = (above & clamps, below & clamps);
        let clamped = above != was_above || below != was_below;
        (aux[ABOVE], aux[BELOW]) = (f64::from(above), f64::from(below));

        if supply < least {
            let worked = aux[POWER] > 0.0;
            aux[..ABOVE].fill(0.0);
            return worked || clamped;
        }
        let (high, on) = (aux[HIGH] as u32, aux[ON] as u32);
        let starts = aux[POWER] == 0.0;
        if starts || (supply / aux[POWER] - 1.0).abs() > 0.03 {
            aux[POWER] = supply;
        }
        for (k, &n) in outs.iter().enumerate().filter(|(k, _)| analog_out >> k & 1 == 0) {
            let lost = if high >> k & 1 == 1 { supply + ground - x[n] } else { x[n] - ground };
            let lost = if on >> k & 1 == 1 { lost.max(0.0) } else { 0.0 };
            if (lost - aux[LOST + k]).abs() > 0.2 {
                aux[LOST + k] = lost;
            }
        }
        if now == seen && !starts && aux[BUSY] == 0.0 {
            return clamped;
        }

        // Memories wake up holding anything at all.
        let mut memory = if starts { hash(seed, 1) as u32 & 0xFFFF } else { aux[MEMORY] as u32 };
        let before = memory;
        let was = Bits { bits: if starts { now } else { seen }, width };
        let next = logic(Bits { bits: now, width }, was, &mut memory);
        aux[SEEN] = f64::from(now);
        aux[MEMORY] = f64::from(memory);

        let wanted = ((next.on ^ on) | (next.high ^ high) & next.on) & mask;
        aux[BUSY] = if wanted == 0 { 0.0 } else { aux[BUSY] + 1.0 };
        // Gates in a ring chase each other. No two real ones are equally fast,
        // which decides who wins, and a ring that goes on and on is slowed down
        // to where it can still be followed.
        let luck = hash(seed, aux[BUSY] as u64);
        let allowed = match aux[BUSY] {
            n if n <= 12.0 => mask,
            n if n <= 60.0 => luck as u32,
            _ => (luck & luck >> 13 & luck >> 26 & luck >> 39) as u32,
        };
        let change = wanted & allowed;
        aux[HIGH] = f64::from(high & !change | next.high & change);
        aux[ON] = f64::from(on & !change | next.on & change);
        for (k, lost) in aux[LOST..].iter_mut().enumerate() {
            if change >> k & 1 == 1 {
                *lost = 0.0;
            }
        }
        change != 0 || clamped || (memory != before && !starts)
    });

    let (index, count) = (b.device_index(), inputs.len());
    let rated = b.p("max_output_current");
    b.lenient_rating(Cause::OverCurrent, rated, 2.0, move |v| {
        outputs.iter().map(|&pin| v.terminal_current(index, pin).abs()).fold(0.0, f64::max)
    });
    // The protection diodes carry whatever comes in beyond the supplies.
    b.lenient_rating(Cause::OverCurrent, 20e-3, 2.0, move |v| {
        let clamped = v.s.aux[at + ABOVE] as u32 | v.s.aux[at + BELOW] as u32;
        if clamped == 0 {
            return 0.0;
        }
        (0..count)
            .filter(|k| clamped >> k & 1 == 1)
            .map(|k| v.terminal_current(index, inputs[k]).abs())
            .fold(0.0, f64::max)
    });
    let max = b.p("max_supply");
    b.rating(Cause::OverVoltage, max, move |v| v.v(vcc, gnd));
    b.rating(Cause::ReverseVoltage, 0.7, move |v| v.v(gnd, vcc));
    let r = b.p("thermal_resistance");
    b.heat_path(0.3 * r, 0.02, 0.7 * r, 8.0, 150.0);
}

const IN: &str = "Input.";
const OUT: &str = "Output.";
const TWO: &[Terminal] = &[
    leg(0, Role::Input, "a", IN),
    leg(0, Role::Input, "b", IN),
    leg(0, Role::Output, "y", OUT),
    leg(0, Role::Supply, "vcc", "Supply."),
    leg(0, Role::Ground, "gnd", "Ground."),
];
const ONE: &[Terminal] = &[
    leg(0, Role::Input, "a", IN),
    leg(0, Role::Output, "y", OUT),
    leg(0, Role::Supply, "vcc", "Supply."),
    leg(0, Role::Ground, "gnd", "Ground."),
];
const FAMILIES: &[Preset] = &[
    preset("74HC", "Fast, for 2 to 6 V.", &[]),
    preset(
        "74HC Schmitt",
        "With hysteresis, like the 74HC14. For slow or noisy signals.",
        &[("rise", 0.53), ("fall", 0.31)],
    ),
    preset(
        "CD4000",
        "The older family for 3 to 18 V. Runs from a 9 V battery, with weak outputs.",
        &[
            ("output_resistance", 450.0),
            ("min_supply", 3.0),
            ("max_supply", 20.0),
            ("max_output_current", 10e-3),
        ],
    ),
];

const fn gate(
    name: &'static str,
    about: &'static str,
    terminals: &'static [Terminal],
    build: fn(&mut Builder),
) -> ModelSpec {
    ModelSpec { name, about, terminals, params: GATE, states: STATES, presets: FAMILIES, build }
}

pub const MODELS: &[ModelSpec] = &[
    gate("gate_and", "High only while both inputs are high.", TWO, |b| {
        digital(b, |i, _, _| gates(i, 1, 2, Bits::all))
    }),
    gate("gate_or", "High while at least one input is high.", TWO, |b| {
        digital(b, |i, _, _| gates(i, 1, 2, Bits::any))
    }),
    gate("gate_not", "The opposite of its input.", ONE, |b| inverting(b, 1, 1, Inverting::Nor)),
    gate(
        "gate_nand",
        "Low only while both inputs are high. Every other gate can be made from these.",
        TWO,
        |b| inverting(b, 1, 2, Inverting::Nand),
    ),
    gate("gate_nor", "High only while both inputs are low.", TWO, |b| {
        inverting(b, 1, 2, Inverting::Nor)
    }),
    gate("gate_xor", "High while the inputs differ.", TWO, |b| {
        digital(b, |i, _, _| gates(i, 1, 2, |x| x.any() && !x.all()))
    }),
    gate("gate_xnor", "High while the inputs are the same.", TWO, |b| {
        digital(b, |i, _, _| gates(i, 1, 2, |x| !x.any() || x.all()))
    }),
    gate("gate_buffer", "Repeats its input with a strong output.", ONE, |b| {
        digital(b, |i, _, _| gates(i, 1, 1, Bits::any))
    }),
];
