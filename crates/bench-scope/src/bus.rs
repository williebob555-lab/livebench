//! Reading serial buses.
//!
//! A [`Bus`] watches one or two lines, turns them into highs and lows, and reports each
//! [`Symbol`] at the moment it is certain. Like the trigger's detector it is small and `Copy`, so
//! its state can be kept for rewinding.

use crate::source::{Segment, Source, segments};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Parity {
    None,
    Odd,
    Even,
}

/// Lines are numbered as in [`BusSettings::lines`].
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Protocol {
    /// One line, idle high, lowest bit first.
    Uart { baud: f64, bits: u32, parity: Parity },
    /// Line 0 is the clock and line 1 the data.
    I2c,
    /// Line 0 is the clock and line 1 the data, highest bit first. There is no select line, so a
    /// pause of the clock is what separates words.
    #[serde(rename_all = "camelCase")]
    Spi { rising: bool, bits: u32 },
    /// One line. `idle_high` is false on a wire that is low while nobody sends.
    #[serde(rename_all = "camelCase")]
    Can { baud: f64, idle_high: bool },
    #[serde(rename_all = "camelCase")]
    Lin { baud: f64, idle_high: bool },
}

/// Where a line counts as high.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusLine {
    pub channel: usize,
    pub level: f64,
    pub hysteresis: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BusSettings {
    pub protocol: Protocol,
    /// The second is absent for a protocol with one line.
    pub lines: [Option<BusLine>; 2],
}

/// The order is part of the format of a screen.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SymbolKind {
    Data,
    Start,
    Restart,
    Stop,
    /// Seven bits of address, then 1 to read or 0 to write.
    Address,
    Break,
    Sync,
    Id,
    Length,
    Checksum,
    Acknowledge,
    /// The line did something that the protocol does not allow.
    Error,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Fault {
    Parity,
    /// The stop bit is missing.
    Framing,
    NoAcknowledge,
    /// More equal bits in a row than allowed.
    Stuffing,
    Checksum,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Symbol {
    pub kind: SymbolKind,
    pub from: f64,
    pub to: f64,
    /// When it was certain. Never decreases.
    pub at: f64,
    pub value: u32,
    pub bits: u32,
    pub fault: Option<Fault>,
    /// A CAN frame that asks for data instead of carrying it.
    pub remote: bool,
}

/// What the trigger waits for on a bus. Everything given has to be true.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Wanted {
    pub kind: Option<SymbolKind>,
    pub fault: Option<Fault>,
    pub any_fault: bool,
    pub remote: Option<bool>,
    pub value: Option<Masked>,
    /// The address or identifier at the start of the same message.
    pub id: Option<Masked>,
}

/// A value of which only the bits in `mask` matter.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Masked {
    pub value: u32,
    pub mask: u32,
}

impl Masked {
    fn accepts(self, value: u32) -> bool {
        (value ^ self.value) & self.mask == 0
    }
}

impl Wanted {
    /// `id` is the address or identifier of the message that the symbol belongs to.
    pub fn accepts(&self, s: &Symbol, id: Option<u32>) -> bool {
        self.kind.is_none_or(|kind| s.kind == kind)
            && self.fault.is_none_or(|fault| s.fault == Some(fault))
            && (!self.any_fault || s.fault.is_some())
            && self.remote.is_none_or(|remote| s.remote == remote)
            && self.value.is_none_or(|wanted| wanted.accepts(s.value))
            && self.id.is_none_or(|wanted| id.is_some_and(|id| wanted.accepts(id)))
    }
}

/// Turns a voltage into highs and lows. What moves less than the hysteresis changes nothing.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Line {
    settings: BusLine,
    high: Option<bool>,
}

impl Line {
    fn feed(&mut self, s: Segment) -> Option<(f64, bool)> {
        let BusLine { level, hysteresis, .. } = self.settings;
        let high = *self.high.get_or_insert(s.v0 >= level);
        let edge = if high { level - hysteresis } else { level + hysteresis };
        let crossed = if high { s.v1 <= edge && s.v1 < level } else { s.v1 >= edge };
        crossed.then(|| {
            self.high = Some(!high);
            (s.crossing(edge), !high)
        })
    }
}

/// Finds the symbols on a bus whose waveforms are given to it in order.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bus {
    lines: [Option<Line>; 2],
    /// Whether each line is high, as far as the decoder has come.
    high: [bool; 2],
    started: bool,
    decoder: Decoder,
    /// The address or identifier of the message being read.
    id: Option<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Decoder {
    /// For a baud rate that makes no sense.
    Off,
    Uart(Uart),
    I2c(I2c),
    Spi(Spi),
    Can(Can),
}

impl Bus {
    pub fn new(settings: &BusSettings) -> Self {
        let decoder = match settings.protocol {
            Protocol::Uart { baud, .. }
            | Protocol::Lin { baud, .. }
            | Protocol::Can { baud, .. }
                if !(baud > 0.0 && baud.is_finite()) =>
            {
                Decoder::Off
            }
            Protocol::Uart { baud, bits, parity } => {
                Decoder::Uart(Uart::new(baud, bits.clamp(1, 16), parity, true, false))
            }
            Protocol::Lin { baud, idle_high } => {
                Decoder::Uart(Uart::new(baud, 8, Parity::None, idle_high, true))
            }
            Protocol::I2c => Decoder::I2c(I2c::default()),
            Protocol::Spi { rising, bits } => {
                Decoder::Spi(Spi { rising, bits: bits.clamp(1, 32), ..Spi::default() })
            }
            Protocol::Can { baud, idle_high } => Decoder::Can(Can::new(baud, idle_high)),
        };
        Self {
            lines: settings.lines.map(|l| l.map(|settings| Line { settings, high: None })),
            high: [true; 2],
            started: false,
            decoder,
            id: None,
        }
    }

    /// Reads on from `from` to `to`. `sources` are the waveforms of the lines. Calls `found` with
    /// each symbol and the address or identifier it belongs to.
    pub fn read(
        &mut self,
        sources: [Option<&dyn Source>; 2],
        from: f64,
        to: f64,
        mut found: impl FnMut(Symbol, Option<u32>),
    ) {
        let mut edges: Vec<(f64, usize, bool)> = Vec::new();
        for (i, (line, source)) in self.lines.iter_mut().zip(sources).enumerate() {
            if let (Some(line), Some(source)) = (line, source) {
                segments(source, from, to, |s| {
                    // The state before the first edge is needed as well.
                    let before = line.high;
                    let edge = line.feed(s);
                    if before.is_none() {
                        self.high[i] = edge.map_or(line.high == Some(true), |(_, high)| !high);
                    }
                    edges.extend(edge.map(|(t, high)| (t, i, high)));
                });
            }
        }
        // In step with each other, the clock (line 0) comes first.
        edges.sort_by(|a, b| a.0.total_cmp(&b.0));
        if !self.started {
            self.started = true;
            self.decoder.begin(from, self.high);
        }
        let Self { decoder, high, id, .. } = self;
        let mut report = |s: Symbol| {
            match s.kind {
                SymbolKind::Start | SymbolKind::Restart | SymbolKind::Break => *id = None,
                SymbolKind::Address | SymbolKind::Id => *id = Some(s.value),
                _ => {}
            }
            found(s, *id);
        };
        for (t, line, now_high) in edges {
            decoder.wait(t, high[0], &mut report);
            high[line] = now_high;
            decoder.edge(t, line, *high, &mut report);
        }
        decoder.wait(to, high[0], &mut report);
    }
}

type Report<'a> = &'a mut dyn FnMut(Symbol);

impl Decoder {
    fn begin(&mut self, t: f64, high: [bool; 2]) {
        if let Self::Can(can) = self {
            can.quiet_since = (high[0] == can.idle_high).then_some(t);
        }
    }

    /// Time passes up to `t` without any change.
    fn wait(&mut self, t: f64, high: bool, report: Report) {
        match self {
            Self::Uart(uart) => uart.wait(t, high, report),
            Self::Can(can) => can.wait(t, high, report),
            Self::Off | Self::I2c(_) | Self::Spi(_) => {}
        }
    }

    fn edge(&mut self, t: f64, line: usize, high: [bool; 2], report: Report) {
        match self {
            Self::Off => {}
            Self::Uart(uart) => uart.edge(t, high[0]),
            Self::Can(can) => can.edge(t, high[0]),
            Self::I2c(i2c) => i2c.edge(t, line, high, report),
            Self::Spi(spi) => spi.edge(t, line, high, report),
        }
    }
}

const fn symbol(kind: SymbolKind, from: f64, to: f64, at: f64) -> Symbol {
    Symbol { kind, from, to, at, value: 0, bits: 0, fault: None, remote: false }
}

/// UART frames, and LIN, which is made of them.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Uart {
    bit: f64,
    bits: u32,
    parity: Parity,
    idle_high: bool,
    lin: bool,
    /// When the start bit of the frame being read began.
    start: Option<f64>,
    /// Bits of the frame read so far, with the start bit, lowest first.
    count: u32,
    value: u32,
    /// Bytes since the last break, for LIN.
    place: Option<u32>,
}

impl Uart {
    fn new(baud: f64, bits: u32, parity: Parity, idle_high: bool, lin: bool) -> Self {
        let (bit, place) = (1.0 / baud, None);
        Self { bit, bits, parity, idle_high, lin, start: None, count: 0, value: 0, place }
    }

    fn edge(&mut self, t: f64, high: bool) {
        if self.start.is_none() && high != self.idle_high {
            (self.start, self.count, self.value) = (Some(t), 0, 0);
        }
    }

    fn wait(&mut self, until: f64, high: bool, report: Report) {
        let one = high == self.idle_high;
        let length = 1 + self.bits + u32::from(self.parity != Parity::None);
        while let Some(start) = self.start {
            // Bits are read in the middle, where they are the most certain.
            let at = start + (f64::from(self.count) + 0.5) * self.bit;
            if at >= until {
                return;
            }
            if self.count == 0 && one {
                // Too short for a start bit.
                self.start = None;
                return;
            }
            if self.count == 0 && !self.lin {
                report(symbol(SymbolKind::Start, start, start + self.bit, at));
            }
            if self.count < length {
                self.value |= u32::from(one) << self.count;
                self.count += 1;
                continue;
            }
            self.start = None;
            let to = start + f64::from(length + 1) * self.bit;
            self.finish(start, to, at, one, report);
        }
    }

    fn finish(&mut self, from: f64, to: f64, at: f64, stop: bool, report: Report) {
        let read = self.value >> 1;
        let value = read & ((1 << self.bits) - 1);
        let ones = read.count_ones() % 2;
        let fault = match self.parity {
            _ if !stop => Some(Fault::Framing),
            Parity::Odd if ones == 0 => Some(Fault::Parity),
            Parity::Even if ones == 1 => Some(Fault::Parity),
            _ => None,
        };
        let mut found =
            Symbol { value, bits: self.bits, fault, ..symbol(SymbolKind::Data, from, to, at) };
        if self.lin {
            if value == 0 && !stop {
                self.place = Some(0);
                return report(symbol(SymbolKind::Break, from, to, at));
            }
            // Nothing makes sense before the first break.
            let Some(place) = &mut self.place else { return };
            match *place {
                0 => {
                    found.kind = SymbolKind::Sync;
                    if value != 0x55 {
                        found.fault = Some(Fault::Framing);
                    }
                }
                1 => {
                    // Six bits of identifier and two that check them.
                    let bit = |i: u32| value >> i & 1;
                    let even = bit(0) ^ bit(1) ^ bit(2) ^ bit(4);
                    let odd = 1 ^ bit(1) ^ bit(3) ^ bit(4) ^ bit(5);
                    (found.kind, found.value, found.bits) = (SymbolKind::Id, value & 0x3F, 6);
                    if (even, odd) != (bit(6), bit(7)) {
                        found.fault = Some(Fault::Parity);
                    }
                }
                _ => {}
            }
            *place += 1;
        }
        report(found);
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct I2c {
    /// Between a start and a stop.
    active: bool,
    /// Whether the next byte is the address.
    first: bool,
    from: f64,
    count: u32,
    value: u32,
}

impl I2c {
    fn edge(&mut self, t: f64, line: usize, [clock, data]: [bool; 2], report: Report) {
        if line == 1 {
            // Data changes while the clock is high only to start or to stop.
            if !clock {
                return;
            }
            let kind = match (data, self.active) {
                (true, false) => return,
                (true, true) => SymbolKind::Stop,
                (false, false) => SymbolKind::Start,
                (false, true) => SymbolKind::Restart,
            };
            *self = Self { active: !data, first: true, ..Self::default() };
            return report(symbol(kind, t, t, t));
        }
        if !clock || !self.active {
            return;
        }
        if self.count == 0 {
            (self.from, self.value) = (t, 0);
        }
        self.count += 1;
        if self.count <= 8 {
            self.value = self.value << 1 | u32::from(data);
            return;
        }
        let kind = if self.first { SymbolKind::Address } else { SymbolKind::Data };
        // Low means that somebody has heard it.
        let fault = data.then_some(Fault::NoAcknowledge);
        report(Symbol { value: self.value, bits: 8, fault, ..symbol(kind, self.from, t, t) });
        (self.first, self.count) = (false, 0);
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Spi {
    rising: bool,
    bits: u32,
    from: f64,
    count: u32,
    value: u32,
    /// The last bit read, and when.
    last: Option<(f64, bool)>,
    /// From one bit to the next.
    period: Option<f64>,
}

impl Spi {
    fn edge(&mut self, t: f64, line: usize, [clock, data]: [bool; 2], report: Report) {
        if line == 1 || clock != self.rising {
            return;
        }
        if let Some((before, bit)) = self.last {
            let gap = t - before;
            match self.period {
                // A pause.
                Some(period) if gap > 3.0 * period => (self.count, self.value) = (0, 0),
                // What seemed to be the rhythm was a pause: the word began one bit ago.
                Some(period) if gap < period / 3.0 => {
                    (self.count, self.value, self.from) = (1, u32::from(bit), before);
                    self.period = Some(gap);
                }
                _ => self.period = Some(gap),
            }
        }
        if self.count == 0 {
            self.from = t;
        }
        self.last = Some((t, data));
        self.count += 1;
        self.value = self.value << 1 | u32::from(data);
        if self.count == self.bits {
            let found = symbol(SymbolKind::Data, self.from, t, t);
            report(Symbol { value: self.value, bits: self.bits, ..found });
            (self.count, self.value) = (0, 0);
        }
    }
}

/// Equal bits after which a sender inserts one that is different.
const STUFF_AFTER: u32 = 5;
/// Bits of rest after which a new frame can begin.
const CAN_REST: f64 = 9.0;

const CHECKSUM_BITS: u32 = 15;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Can {
    bit: f64,
    idle_high: bool,
    /// While no frame is being read: since when the line has been at rest.
    quiet_since: Option<f64>,
    reading: bool,
    /// When the next bit is read.
    next: f64,
    /// The last bit on the wire, and how many in a row were like it.
    last: bool,
    run: u32,
    /// The bits of the message, up to the end of its checksum, with the newest lowest.
    frame: u128,
    count: u32,
    /// Bits read after the checksum.
    tail: u32,
    /// Where the present field began.
    from: f64,
}

impl Can {
    fn new(baud: f64, idle_high: bool) -> Self {
        Self {
            bit: 1.0 / baud,
            idle_high,
            quiet_since: None,
            reading: false,
            next: 0.0,
            last: true,
            run: 0,
            frame: 0,
            count: 0,
            tail: 0,
            from: 0.0,
        }
    }

    fn edge(&mut self, t: f64, high: bool) {
        if high == self.idle_high {
            if !self.reading {
                self.quiet_since = Some(t);
            }
            return;
        }
        if !self.reading {
            let rested = self.quiet_since.is_some_and(|since| t - since >= CAN_REST * self.bit);
            self.quiet_since = None;
            if !rested {
                return;
            }
            (self.reading, self.from) = (true, t);
            (self.run, self.frame, self.count, self.tail) = (0, 0, 0, 0);
        }
        // Every such edge is where a bit begins, which keeps the reading in step.
        self.next = t + 0.5 * self.bit;
    }

    fn wait(&mut self, until: f64, high: bool, report: Report) {
        let one = high == self.idle_high;
        while self.reading && self.next < until {
            let at = self.next;
            self.next += self.bit;
            self.take(one, at, report);
            if !self.reading && one {
                self.quiet_since = Some(at);
            }
        }
    }

    fn take(&mut self, one: bool, at: f64, report: Report) {
        let end = at + 0.5 * self.bit;
        let inserted = self.run == STUFF_AFTER;
        let complete = self.length().is_some_and(|length| self.count == length);
        if !complete || (inserted && self.tail == 0) {
            if self.run > 0 && one == self.last {
                self.run += 1;
            } else {
                (self.last, self.run) = (one, 1);
            }
            if self.run > STUFF_AFTER {
                self.reading = false;
                let found = symbol(SymbolKind::Error, end - 6.0 * self.bit, end, at);
                return report(Symbol { fault: Some(Fault::Stuffing), ..found });
            }
            if inserted {
                return;
            }
        }
        if complete {
            // The end of the checksum, and then the bit in which the others say they heard it.
            self.tail += 1;
            if self.tail == 2 {
                self.reading = false;
                let fault = one.then_some(Fault::NoAcknowledge);
                report(Symbol {
                    fault,
                    ..symbol(SymbolKind::Acknowledge, end - self.bit, end, at)
                });
            }
            return;
        }
        self.frame = self.frame << 1 | u128::from(one);
        self.count += 1;
        if let Some(found) = self.field(end, at) {
            self.from = end;
            report(found);
        }
    }

    /// Bits of the message by their place in it, from 0 for the start bit.
    fn bits(&self, first: u32, count: u32) -> u32 {
        (self.frame >> (self.count - first - count)) as u32 & ((1 << count) - 1)
    }

    /// Where the length is, once it is known how long the identifier is.
    fn length_at(&self) -> Option<u32> {
        (self.count >= 14).then(|| if self.bits(13, 1) == 1 { 35 } else { 15 })
    }

    fn is_remote(&self, length_at: u32) -> bool {
        self.bits(if length_at == 35 { 32 } else { 12 }, 1) == 1
    }

    /// Bits before the checksum, once known.
    fn covered(&self) -> Option<u32> {
        let at = self.length_at().filter(|at| self.count >= at + 4)?;
        let bytes = if self.is_remote(at) { 0 } else { self.bits(at, 4).min(8) };
        Some(at + 4 + 8 * bytes)
    }

    fn length(&self) -> Option<u32> {
        Some(self.covered()? + CHECKSUM_BITS)
    }

    /// The field that ends with the newest bit.
    fn field(&self, end: f64, at: f64) -> Option<Symbol> {
        let field = |kind, value, bits| Symbol { value, bits, ..symbol(kind, self.from, end, at) };
        if self.count == 1 {
            return Some(field(SymbolKind::Start, 0, 0));
        }
        let length_at = self.length_at()?;
        let extended = length_at == 35;
        if !extended && self.count == 14 {
            let remote = self.is_remote(length_at);
            return Some(Symbol { remote, ..field(SymbolKind::Id, self.bits(1, 11), 11) });
        }
        if extended && self.count == 33 {
            let id = self.bits(1, 11) << 18 | self.bits(14, 18);
            let remote = self.is_remote(length_at);
            return Some(Symbol { remote, ..field(SymbolKind::Id, id, 29) });
        }
        if self.count == length_at + 4 {
            return Some(field(SymbolKind::Length, self.bits(length_at, 4), 4));
        }
        let covered = self.covered()?;
        if self.count <= covered {
            let whole = (self.count - length_at - 4).is_multiple_of(8);
            return whole.then(|| field(SymbolKind::Data, self.bits(self.count - 8, 8), 8));
        }
        (self.count == covered + CHECKSUM_BITS).then(|| {
            let sent = self.bits(covered, CHECKSUM_BITS);
            let right = (0..covered).fold(0, |sum: u32, i| {
                let flip = self.bits(i, 1) != sum >> 14 & 1;
                (sum << 1 & 0x7FFF) ^ if flip { 0x4599 } else { 0 }
            });
            let fault = (sent != right).then_some(Fault::Checksum);
            Symbol { fault, ..field(SymbolKind::Checksum, sent, CHECKSUM_BITS) }
        })
    }
}
