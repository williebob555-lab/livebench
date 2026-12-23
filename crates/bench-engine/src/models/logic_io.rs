//! What goes into digital circuits by hand, and what shows their results.

use super::diodes::{Glow, light};
use crate::circuit::{Builder, Cause, Timer, View};
use crate::noise::hash;
use crate::spec::*;
use crate::wave::Wave;

const POS: (f64, f64) = (0.0, 1e12);
const OPEN: f64 = 1e-12;
/// Moments closer than this are the same.
const NOW: f64 = 1e-11;

const SIGNAL: &[Terminal] =
    &[leg(0, Role::Output, "out", "Signal."), leg(0, Role::Ground, "gnd", "Signal return.")];
const P_HIGH: Param = fixed("high_voltage", "V", 5.0, (0.5, 30.0), "Voltage of a high output.");
const P_OHMS: Param = fixed("output_resistance", "Ω", 50.0, (0.1, 1e6), "Output resistance.");

const P_CONTACT: Param = fixed("resistance", "Ω", 0.05, (1e-6, 1e6), "Contact resistance.");
const P_BOUNCE: Param = fixed(
    "bounce",
    "s",
    3e-3,
    (0.0, 0.1),
    "How long its contacts bounce before they stay closed or open. 0 for a perfect switch.",
);
const P_CONTACT_CURRENT: Param =
    fixed("max_current", "A", 0.05, POS, "Contact rating. 0 for unlimited.");

macro_rules! dip_switch {
    ($name:literal, $about:literal, $n:literal,
     [$($a:literal $ta:literal),*], [$($b:literal $tb:literal),*], [$($p:literal),*]) => {
        ModelSpec {
            name: $name,
            about: $about,
            terminals: &[
                $(leg($a, Role::Other, $ta, "One side of a switch."),)*
                $(leg($b, Role::Other, $tb, "The other side of a switch."),)*
            ],
            params: &[
                $(switch($p, "", 0.0, (0.0, 1.0), "1 when this switch is on."),)*
                P_CONTACT,
                P_BOUNCE,
                P_CONTACT_CURRENT,
            ],
            states: &[],
            presets: &[],
            build: |b| {
                let names = [$($p),*];
                for (k, name) in names.iter().enumerate() {
                    contact(b, k, 2 * $n - 1 - k, name);
                }
            },
        }
    };
}

const LIGHT: &[Param] = &[
    fixed("forward_voltage", "V", 2.0, (0.5, 10.0), "Voltage at the rated current.")
        .varies(Spread::Relative(0.06)),
    fixed("rated_current", "A", 20e-3, (1e-4, 10.0), "Current for full brightness, per segment."),
    fixed("n", "", 2.0, (1.0, 10.0), "Emission coefficient. Sets the steepness."),
    fixed("rs", "Ω", 6.0, POS, "Series resistance."),
    fixed("max_reverse", "V", 5.0, POS, "Reverse voltage it tolerates."),
    fixed("thermal_resistance", "K/W", 120.0, (0.01, 1e5), "Junction to ambient."),
    fixed("max_temperature", "°C", 110.0, (0.0, 1e3), "Junction temperature it survives."),
];
const COLORS: &[Preset] = &[
    preset("red", "Red.", &[("forward_voltage", 1.85), ("n", 1.9), ("rs", 4.0)]),
    preset("yellow", "Yellow.", &[("forward_voltage", 2.0), ("n", 2.0), ("rs", 6.0)]),
    preset("green", "Green.", &[("forward_voltage", 2.1), ("n", 2.1), ("rs", 7.0)]),
    preset("blue", "Blue.", &[("forward_voltage", 3.1), ("n", 3.0), ("rs", 9.0)]),
];

macro_rules! bar {
    ([$($a:literal $ta:literal),*], [$($c:literal $tc:literal),*], [$($s:literal),*]) => {
        ModelSpec {
            name: "led_bar",
            about: "Ten LEDs in a row, for levels and for watching many signals at once. Each needs its own resistor.",
            terminals: &[
                $(leg($a, Role::Other, $ta, "Current enters this LED here."),)*
                $(leg($c, Role::Other, $tc, "Current leaves this LED here."),)*
            ],
            params: LIGHT,
            states: &[$(st($s, "", "Light output, 1 at the rated current."),)*],
            presets: COLORS,
            build: |b| {
                let names = [$($s),*];
                for (k, name) in names.iter().enumerate() {
                    segment(b, k, 19 - k, name);
                }
                lights(b);
            },
        }
    };
}

const DIGIT: &[Terminal] = &[
    leg(1, Role::Other, "e", "Lower left segment."),
    leg(2, Role::Other, "d", "Bottom segment."),
    leg(3, Role::Other, "com1", "What all segments share. Joined with the other `com`."),
    leg(4, Role::Other, "c", "Lower right segment."),
    leg(5, Role::Other, "dp", "Decimal point."),
    leg(6, Role::Other, "b", "Upper right segment."),
    leg(7, Role::Other, "a", "Top segment."),
    leg(8, Role::Other, "com2", "What all segments share. Joined with the other `com`."),
    leg(9, Role::Other, "f", "Upper left segment."),
    leg(10, Role::Other, "g", "Middle segment."),
];
const SEGMENTS: &[StateInfo] = &[
    st("a", "", "Light output of the top segment, 1 at the rated current."),
    st("b", "", "Light output of the upper right segment."),
    st("c", "", "Light output of the lower right segment."),
    st("d", "", "Light output of the bottom segment."),
    st("e", "", "Light output of the lower left segment."),
    st("f", "", "Light output of the upper left segment."),
    st("g", "", "Light output of the middle segment."),
    st("dp", "", "Light output of the decimal point."),
];

const fn digit(name: &'static str, about: &'static str, build: fn(&mut Builder)) -> ModelSpec {
    ModelSpec {
        name,
        about,
        terminals: DIGIT,
        params: LIGHT,
        states: SEGMENTS,
        presets: COLORS,
        build,
    }
}

pub const MODELS: &[ModelSpec] = &[
    ModelSpec {
        name: "logic_toggle",
        about: "Gives a steady high or low signal at the flip of a lever.",
        terminals: SIGNAL,
        params: &[switch("level", "", 0.0, (0.0, 1.0), "1 for high, 0 for low."), P_HIGH, P_OHMS],
        states: &[],
        presets: &[],
        build: |b| {
            let level = b.live("level");
            signal(b, move |v| v.s.ctl[level] > 0.5);
        },
    },
    ModelSpec {
        name: "logic_clock",
        about: "Gives a steady beat for counters and registers, or one pulse at a time.",
        terminals: SIGNAL,
        params: &[
            switch("running", "", 1.0, (0.0, 1.0), "1 while it beats by itself."),
            switch("frequency", "Hz", 1.0, (0.01, 1e6), "Beats per second."),
            switch("duty", "", 0.5, (0.01, 0.99), "Share of each beat spent high."),
            switch(
                "pulses",
                "",
                0.0,
                (0.0, 1e9),
                "Counts the single pulses asked for so far. Gives one more whenever it grows.",
            ),
            P_HIGH,
            P_OHMS,
        ],
        states: &[st("high", "", "1 while the output is high.")],
        presets: &[],
        build: |b| {
            let c = Clock {
                running: b.live("running"),
                frequency: b.live("frequency"),
                duty: b.live("duty"),
                pulses: b.live("pulses"),
                aux: b.aux(3),
            };
            let high = move |v: &View| c.high(&v.s.ctl, &v.s.aux, v.s.fraction * v.s.dt);
            signal(b, high);
            b.state("high", move |v| f64::from(u8::from(high(v))));
            b.digital();
            b.timer(c);
        },
    },
    ModelSpec {
        name: "push_button",
        about: "Connects two wires while it is pressed. Like any real contact, it bounces.",
        terminals: &[t("a", "One end."), t("b", "The other end.")],
        params: &[
            switch("pressed", "", 0.0, (0.0, 1.0), "1 while it is pressed."),
            P_CONTACT,
            P_BOUNCE,
            P_CONTACT_CURRENT,
        ],
        states: &[],
        presets: &[],
        build: |b| contact(b, 0, 1, "pressed"),
    },
    dip_switch!(
        "dip_switch_4",
        "Four tiny switches in the shape of a chip.",
        4,
        [1 "a1", 2 "a2", 3 "a3", 4 "a4"],
        [5 "b4", 6 "b3", 7 "b2", 8 "b1"],
        ["on1", "on2", "on3", "on4"]
    ),
    dip_switch!(
        "dip_switch_8",
        "Eight tiny switches in the shape of a chip.",
        8,
        [1 "a1", 2 "a2", 3 "a3", 4 "a4", 5 "a5", 6 "a6", 7 "a7", 8 "a8"],
        [9 "b8", 10 "b7", 11 "b6", 12 "b5", 13 "b4", 14 "b3", 15 "b2", 16 "b1"],
        ["on1", "on2", "on3", "on4", "on5", "on6", "on7", "on8"]
    ),
    bar!(
        [1 "a1", 2 "a2", 3 "a3", 4 "a4", 5 "a5", 6 "a6", 7 "a7", 8 "a8", 9 "a9", 10 "a10"],
        [11 "k10", 12 "k9", 13 "k8", 14 "k7", 15 "k6", 16 "k5", 17 "k4", 18 "k3", 19 "k2",
         20 "k1"],
        ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]
    ),
    digit(
        "seven_segment_cathode",
        "Shows a digit with seven LEDs whose cathodes are joined. A high signal lights a segment.",
        |b| seven_segments(b, false),
    ),
    digit(
        "seven_segment_anode",
        "Shows a digit with seven LEDs whose anodes are joined. A low signal lights a segment.",
        |b| seven_segments(b, true),
    ),
];

/// An output between ground and an inner supply.
fn signal(b: &mut Builder, high: impl Fn(&View) -> bool + Copy + Send + Sync + 'static) {
    let (out, gnd) = (b.pin(0), b.pin(1));
    let (volts, g) = (b.p("high_voltage"), 1.0 / b.p("output_resistance"));
    let top = b.node();
    b.v(top, gnd, 1e-3, Wave::Const(volts));
    b.contact(top, out, move |v| if high(v) { g } else { OPEN });
    b.contact(out, gnd, move |v| if high(v) { OPEN } else { g });
}

/// Positions of a clock's parameters and latched states.
#[derive(Clone, Copy)]
struct Clock {
    running: usize,
    frequency: usize,
    duty: usize,
    pulses: usize,
    /// Position in the beat plus one, or 0 while at rest; one more than the
    /// pulses seen; pulses still to give, counting the present one.
    aux: usize,
}

impl Clock {
    /// Position in the beat, or `None` at rest.
    fn phase(&self, ctl: &[f64], aux: &[f64], offset: f64) -> Option<f64> {
        let at = aux[self.aux];
        if at == 0.0 {
            return None;
        }
        let f = ctl[self.frequency];
        let p = at - 1.0 + (offset + NOW) * f;
        let goes_on = ctl[self.running] > 0.5 || p < aux[self.aux + 2].max(1.0);
        goes_on.then(|| p - p.floor())
    }
    fn high(&self, ctl: &[f64], aux: &[f64], offset: f64) -> bool {
        self.phase(ctl, aux, offset).is_some_and(|p| p < ctl[self.duty])
    }
}

impl Timer for Clock {
    fn next(&self, ctl: &[f64], aux: &[f64], offset: f64) -> f64 {
        let Some(p) = self.phase(ctl, aux, offset) else { return f64::INFINITY };
        let to = if p < ctl[self.duty] { ctl[self.duty] } else { 1.0 };
        ((to - p) / ctl[self.frequency] + NOW).max(NOW)
    }

    fn advance(&self, ctl: &[f64], aux: &mut [f64], dt: f64) {
        let [at, seen, waiting] = [0, 1, 2].map(|k| aux[self.aux + k]);
        let asked = ctl[self.pulses] + 1.0;
        let new = if seen > 0.0 { (asked - seen).max(0.0) } else { 0.0 };
        let runs = ctl[self.running] > 0.5;
        let mut waiting = if runs { 0.0 } else { waiting + new };
        let next = if at == 0.0 {
            if runs || waiting > 0.0 { 1.0 } else { 0.0 }
        } else {
            let p = at - 1.0 + dt * ctl[self.frequency];
            let beats = p.floor();
            // A beat that has begun is finished even after the clock is stopped.
            if beats >= 1.0 && !runs && waiting <= beats {
                waiting = 0.0;
                0.0
            } else {
                waiting = (waiting - beats).max(0.0);
                1.0 + p - beats
            }
        };
        aux[self.aux..self.aux + 3].copy_from_slice(&[next, asked, waiting]);
    }
}

/// A contact that bounces.
#[derive(Clone, Copy)]
struct Bounce {
    wanted: usize,
    time: f64,
    seed: u64,
    /// Last position plus one, time since it changed, and how often it has.
    aux: usize,
}

impl Bounce {
    /// Whether the contact is closed `t` after a change to `target`, and when
    /// that ends.
    fn at(&self, target: bool, count: f64, t: f64) -> (bool, f64) {
        if t >= self.time {
            return (target, f64::INFINITY);
        }
        let h = hash(self.seed, count as u64);
        // It touches or lets go at once, then up to six times again, for
        // shorter and shorter moments.
        let flips = 2 * (1 + h % 3);
        let mut closed = target;
        for k in 0..flips {
            let along = (k + 1) as f64 / flips as f64;
            let jitter = ((h >> (8 + 8 * k)) & 0xFF) as f64 / 255.0 - 0.5;
            let end = self.time * (along.sqrt() + 0.15 * jitter * along * (1.0 - along));
            let end = if k + 1 == flips { self.time } else { end };
            if t < end {
                return (closed, end);
            }
            closed = !closed;
        }
        (target, f64::INFINITY)
    }
    fn closed(&self, aux: &[f64], offset: f64) -> (bool, f64) {
        let [last, since, count] = [0, 1, 2].map(|k| aux[self.aux + k]);
        self.at(last > 1.5, count, since + offset + NOW)
    }
}

impl Timer for Bounce {
    fn next(&self, _: &[f64], aux: &[f64], offset: f64) -> f64 {
        let end = self.closed(aux, offset).1;
        (end - aux[self.aux + 1] - offset).max(NOW)
    }

    fn advance(&self, ctl: &[f64], aux: &mut [f64], dt: f64) {
        let wanted = 1.0 + f64::from(u8::from(ctl[self.wanted] > 0.5));
        let last = std::mem::replace(&mut aux[self.aux], wanted);
        if last == wanted {
            aux[self.aux + 1] = (aux[self.aux + 1] + dt).min(1.0);
        } else {
            // The position it starts in was taken long ago.
            aux[self.aux + 1] = if last == 0.0 { 1.0 } else { 0.0 };
            aux[self.aux + 2] += 1.0;
        }
    }
}

fn contact(b: &mut Builder, from: usize, to: usize, position: &str) {
    let (p, q) = (b.pin(from), b.pin(to));
    let bounce = Bounce {
        wanted: b.live(position),
        time: b.p("bounce"),
        seed: b.seed() ^ from as u64,
        aux: b.aux(3),
    };
    let g = 1.0 / b.p("resistance");
    b.contact(p, q, move |v| {
        // Before the first point in time nothing has been taken note of.
        let closed = if v.s.aux[bounce.aux] == 0.0 {
            v.s.ctl[bounce.wanted] > 0.5
        } else {
            bounce.closed(&v.s.aux, v.s.fraction * v.s.dt).0
        };
        if closed { g } else { OPEN }
    });
    b.digital();
    b.timer(bounce);
    let (max, d) = (b.p("max_current"), b.device_index());
    b.lenient_rating(Cause::OverCurrent, max, 3.0, move |v| v.terminal_current(d, from).abs());
}

/// One LED of several in a housing.
fn segment(b: &mut Builder, anode: usize, cathode: usize, name: &'static str) {
    let (a, k) = (b.pin(anode), b.pin(cathode));
    segment_between(b, a, k, name);
    let index = b.device_index();
    let rated = b.p("rated_current");
    b.surge_rating(Cause::OverCurrent, rated, 25.0, move |v| {
        v.terminal_current(index, anode).abs()
    });
}

fn segment_between(
    b: &mut Builder,
    a: crate::circuit::Nd,
    k: crate::circuit::Nd,
    name: &'static str,
) {
    let glow = Glow {
        forward_voltage: b.p("forward_voltage"),
        rated_current: b.p("rated_current"),
        n: b.p("n"),
        rs: b.p("rs"),
    };
    light(b, glow, a, k, name);
    let reverse = b.p("max_reverse");
    b.surge_rating(Cause::ReverseVoltage, reverse, 2.0, move |v| v.v(k, a));
}

fn lights(b: &mut Builder) {
    let (r, t_max) = (b.p("thermal_resistance"), b.p("max_temperature"));
    b.heat_path(0.5 * r, 0.05, 0.5 * r, 5.0, t_max);
}

fn seven_segments(b: &mut Builder, common_anode: bool) {
    let (com, other) = (b.pin(2), b.pin(7));
    b.contact(com, other, |_| 100.0);
    for (pin, name) in
        [(6, "a"), (5, "b"), (3, "c"), (1, "d"), (0, "e"), (8, "f"), (9, "g"), (4, "dp")]
    {
        let own = b.pin(pin);
        let (a, k) = if common_anode { (com, own) } else { (own, com) };
        segment_between(b, a, k, name);
        let index = b.device_index();
        let rated = b.p("rated_current");
        b.surge_rating(Cause::OverCurrent, rated, 25.0, move |v| {
            v.terminal_current(index, pin).abs()
        });
    }
    lights(b);
}
