use bench_scope::*;

/// Builds a waveform of 0 V and 3.3 V with edges of 10 ns.
struct Wire {
    record: Record,
    t: f64,
    v: f64,
}

impl Wire {
    fn new(high: bool) -> Self {
        let mut record = Record::new();
        let v = if high { 3.3 } else { 0.0 };
        record.push(0.0, v);
        Self { record, t: 0.0, v }
    }

    fn hold(&mut self, high: bool, time: f64) -> &mut Self {
        let v = if high { 3.3 } else { 0.0 };
        if v != self.v {
            self.record.push(self.t, self.v);
            self.record.push(self.t + 10e-9, v);
            self.v = v;
        }
        self.t += time;
        self.record.push(self.t, v);
        self
    }
}

fn line(channel: usize) -> BusLine {
    BusLine { channel, level: 1.65, hysteresis: 0.2 }
}

/// Reads the whole at once, and again in odd little pieces, which must not matter.
fn read(protocol: Protocol, wires: &[&Record]) -> Vec<Symbol> {
    let settings = BusSettings { protocol, lines: [Some(line(0)), wires.get(1).map(|_| line(1))] };
    let sources = [Some(wires[0] as &dyn Source), wires.get(1).map(|w| *w as &dyn Source)];
    let (from, to) = wires[0].range().unwrap();
    let read = |pieces: usize| {
        let mut bus = Bus::new(&settings);
        let mut found = Vec::new();
        let at = |i: usize| from + (to - from) * i as f64 / pieces as f64;
        (0..pieces).for_each(|i| bus.read(sources, at(i), at(i + 1), |s, _| found.push(s)));
        found
    };
    let whole = read(1);
    assert_eq!(whole, read(977));
    assert!(whole.is_sorted_by(|a, b| a.at <= b.at));
    whole
}

fn of(found: &[Symbol], kind: SymbolKind) -> Vec<u32> {
    found.iter().filter(|s| s.kind == kind).map(|s| s.value).collect()
}

fn faults(found: &[Symbol]) -> Vec<Fault> {
    found.iter().filter_map(|s| s.fault).collect()
}

const BAUD: f64 = 9600.0;

/// One frame. `extra` are the bits between the data and the stop bit.
fn send(wire: &mut Wire, byte: u8, extra: &[bool]) {
    let bit = 1.0 / BAUD;
    wire.hold(false, bit);
    (0..8).for_each(|i| _ = wire.hold(byte >> i & 1 == 1, bit));
    extra.iter().for_each(|&b| _ = wire.hold(b, bit));
    wire.hold(true, bit);
}

fn uart(parity: Parity) -> Protocol {
    Protocol::Uart { baud: BAUD, bits: 8, parity }
}

#[test]
fn uart_reads_bytes_without_pause_between_them() {
    let mut wire = Wire::new(true);
    wire.hold(true, 1e-3);
    b"Hello".iter().for_each(|&b| send(&mut wire, b, &[]));
    wire.hold(true, 1e-3);
    let found = read(uart(Parity::None), &[&wire.record]);
    assert_eq!(of(&found, SymbolKind::Data), b"Hello".map(u32::from));
    assert_eq!(faults(&found), []);
    let first = found.iter().find(|s| s.kind == SymbolKind::Data).unwrap();
    assert!((first.from - 1e-3).abs() < 1e-7 && (first.to - 1e-3 - 10.0 / BAUD).abs() < 1e-7);
}

#[test]
fn uart_tolerates_a_sender_that_is_two_percent_off() {
    let mut wire = Wire::new(true);
    wire.hold(true, 1e-3);
    [0x00, 0xFF, 0xA5].iter().for_each(|&b| send(&mut wire, b, &[]));
    wire.hold(true, 1e-3);
    for baud in [BAUD * 0.98, BAUD * 1.02] {
        let found = read(Protocol::Uart { baud, bits: 8, parity: Parity::None }, &[&wire.record]);
        assert_eq!(of(&found, SymbolKind::Data), [0x00, 0xFF, 0xA5], "{baud}");
    }
}

#[test]
fn uart_finds_wrong_parity_and_a_missing_stop_bit() {
    let mut wire = Wire::new(true);
    wire.hold(true, 1e-3);
    // 0x07 has three ones, so even parity adds a one.
    send(&mut wire, 0x07, &[true]);
    send(&mut wire, 0x07, &[false]);
    wire.hold(true, 1e-3);
    let found = read(uart(Parity::Even), &[&wire.record]);
    assert_eq!(of(&found, SymbolKind::Data), [7, 7]);
    assert_eq!(faults(&found), [Fault::Parity]);
    let mut wire = Wire::new(true);
    wire.hold(true, 1e-3).hold(false, 20.0 / BAUD).hold(true, 1e-3);
    assert_eq!(faults(&read(uart(Parity::None), &[&wire.record])), [Fault::Framing]);
}

#[test]
fn uart_ignores_a_glitch_and_nonsense_settings() {
    let mut wire = Wire::new(true);
    wire.hold(true, 1e-3).hold(false, 5e-6).hold(true, 1e-3);
    assert_eq!(read(uart(Parity::None), &[&wire.record]), []);
    for baud in [0.0, -1.0, f64::NAN, f64::INFINITY] {
        read(Protocol::Uart { baud, bits: 8, parity: Parity::None }, &[&wire.record]);
        read(Protocol::Can { baud, idle_high: true }, &[&wire.record]);
    }
}

#[test]
fn a_line_that_only_just_crosses_its_level_does_not_stay_there() {
    let mut record = Record::new();
    for (t, v) in [(0.0, 3.3), (1e-3, 3.3), (1.001e-3, 1.6), (1.002e-3, 3.3), (3e-3, 3.3)] {
        record.push(t, v);
    }
    assert_eq!(read(uart(Parity::None), &[&record]), []);
}

/// Clock and data lines that move together.
struct Pair(Wire, Wire);

impl Pair {
    fn hold(&mut self, clock: bool, data: bool) {
        self.0.hold(clock, 2.5e-6);
        self.1.hold(data, 2.5e-6);
    }

    fn i2c_byte(&mut self, byte: u8, heard: bool) {
        for bit in (0..8).rev().map(|i| byte >> i & 1 == 1).chain([!heard]) {
            self.hold(false, bit);
            self.hold(true, bit);
            self.hold(true, bit);
            self.hold(false, bit);
        }
    }

    fn i2c_start(&mut self) {
        self.hold(false, true);
        self.hold(true, true);
        self.hold(true, false);
        self.hold(false, false);
    }

    fn i2c_stop(&mut self) {
        self.hold(false, false);
        self.hold(true, false);
        self.hold(true, true);
    }
}

#[test]
fn i2c_reads_a_register() {
    let mut p = Pair(Wire::new(true), Wire::new(true));
    p.hold(true, true);
    p.i2c_start();
    p.i2c_byte(0x90, true);
    p.i2c_byte(0x01, true);
    p.i2c_start();
    p.i2c_byte(0x91, true);
    p.i2c_byte(0xC3, false);
    p.i2c_stop();
    p.hold(true, true);
    let found = read(Protocol::I2c, &[&p.0.record, &p.1.record]);
    use SymbolKind::*;
    let kinds: Vec<_> = found.iter().map(|s| s.kind).collect();
    assert_eq!(kinds, [Start, Address, Data, Restart, Address, Data, Stop]);
    assert_eq!(of(&found, Address), [0x90, 0x91]);
    assert_eq!(of(&found, Data), [0x01, 0xC3]);
    assert_eq!(faults(&found), [Fault::NoAcknowledge]);
}

#[test]
fn spi_separates_words_by_the_pause_between_them() {
    for rising in [true, false] {
        let mut p = Pair(Wire::new(!rising), Wire::new(false));
        p.hold(!rising, false);
        // Three stray bits, then two words.
        for (word, bits) in [(0b101, 3), (0xA5, 8), (0x3C, 8)] {
            for bit in (0..bits).rev().map(|i| word >> i & 1 == 1) {
                p.hold(!rising, bit);
                p.hold(rising, bit);
            }
            (0..12).for_each(|_| p.hold(!rising, false));
        }
        let found = read(Protocol::Spi { rising, bits: 8 }, &[&p.0.record, &p.1.record]);
        assert_eq!(of(&found, SymbolKind::Data), [0xA5, 0x3C]);
    }
}

#[test]
fn lin_reads_break_sync_identifier_and_data() {
    let mut wire = Wire::new(true);
    send(&mut wire, 0x11, &[]);
    wire.hold(true, 1e-3).hold(false, 13.0 / BAUD).hold(true, 1.0 / BAUD);
    for byte in [0x55, protected(0x23), 0x4A, 0x55] {
        send(&mut wire, byte, &[]);
    }
    wire.hold(true, 1e-3);
    let found = read(Protocol::Lin { baud: BAUD, idle_high: true }, &[&wire.record]);
    use SymbolKind::*;
    let kinds: Vec<_> = found.iter().map(|s| s.kind).collect();
    assert_eq!(kinds, [Break, Sync, Id, Data, Data]);
    assert_eq!((of(&found, Id), faults(&found)), (vec![0x23], vec![]));
}

/// From the table in the LIN specification.
fn protected(id: u8) -> u8 {
    match id {
        0x23 => 0xA3,
        _ => unreachable!(),
    }
}

/// The checksum as the CAN specification words it.
fn crc(bits: &[bool]) -> u32 {
    bits.iter().fold(0, |crc, &bit| {
        let next = bit ^ (crc & 0x4000 != 0);
        let shifted = crc << 1 & 0x7FFF;
        if next { shifted ^ 0x4599 } else { shifted }
    })
}

/// A frame on the wire: `true` is recessive.
fn can(id: u32, extended: bool, remote: bool, data: &[u8], heard: bool) -> Vec<bool> {
    let mut bits = vec![false];
    let push = |bits: &mut Vec<bool>, value: u32, count: u32| {
        bits.extend((0..count).rev().map(|i| value >> i & 1 == 1));
    };
    if extended {
        push(&mut bits, id >> 18, 11);
        bits.extend([true, true]);
        push(&mut bits, id & 0x3FFFF, 18);
        bits.extend([remote, false, false]);
    } else {
        push(&mut bits, id, 11);
        bits.extend([remote, false, false]);
    }
    push(&mut bits, data.len() as u32, 4);
    if !remote {
        data.iter().for_each(|&b| push(&mut bits, u32::from(b), 8));
    }
    let sum = crc(&bits);
    push(&mut bits, sum, 15);
    let mut wire = Vec::new();
    let mut run = 0;
    for bit in bits {
        run = if wire.last() == Some(&bit) { run + 1 } else { 1 };
        wire.push(bit);
        if run == 5 {
            wire.push(!bit);
            run = 1;
        }
    }
    wire.extend([true, !heard, true]);
    wire.extend([true; 10]);
    wire
}

fn can_wire(frames: &[Vec<bool>], idle_high: bool) -> Record {
    let bit = 1.0 / 500e3;
    let mut wire = Wire::new(idle_high);
    wire.hold(idle_high, 20.0 * bit);
    frames.iter().flatten().for_each(|&b| _ = wire.hold(b == idle_high, bit));
    wire.hold(idle_high, 20.0 * bit);
    wire.record
}

#[test]
fn can_reads_frames_with_inserted_bits() {
    // Long runs of equal bits, in every kind of frame.
    let frames = [
        can(0x7FF, false, false, &[0x00, 0x00, 0xFF], true),
        can(0x000, false, true, &[1, 2], true),
        can(0x1ABC_DEF0, true, false, &[1, 2, 3, 4, 5, 6, 7, 0xF8], true),
        can(0x123, false, false, &[], false),
    ];
    for idle_high in [true, false] {
        let record = can_wire(&frames, idle_high);
        let found = read(Protocol::Can { baud: 500e3, idle_high }, &[&record]);
        assert_eq!(of(&found, SymbolKind::Id), [0x7FF, 0x000, 0x1ABC_DEF0, 0x123]);
        assert_eq!(of(&found, SymbolKind::Length), [3, 2, 8, 0]);
        assert_eq!(of(&found, SymbolKind::Data), [0, 0, 0xFF, 1, 2, 3, 4, 5, 6, 7, 0xF8]);
        assert_eq!(faults(&found), [Fault::NoAcknowledge]);
        let remote: Vec<_> =
            found.iter().filter(|s| s.kind == SymbolKind::Id).map(|s| s.remote).collect();
        assert_eq!(remote, [false, true, false, false]);
    }
}

#[test]
fn can_reads_every_identifier_and_byte() {
    for i in 0..256u32 {
        let frame = can(i * 8 % 0x7FF, false, false, &[i as u8, !i as u8], true);
        let found =
            read(Protocol::Can { baud: 500e3, idle_high: true }, &[&can_wire(&[frame], true)]);
        assert_eq!(of(&found, SymbolKind::Data), [i, !i & 0xFF]);
        assert_eq!(faults(&found), []);
    }
}

#[test]
fn can_finds_a_damaged_frame_and_reads_the_next_one() {
    let good = can(0x155, false, false, &[0x55], true);
    let mut wrong = good.clone();
    wrong[20] = !wrong[20];
    let mut stuck = good.clone();
    stuck[3..12].fill(false);
    let record = can_wire(&[wrong, stuck, good], true);
    let found = read(Protocol::Can { baud: 500e3, idle_high: true }, &[&record]);
    assert_eq!(faults(&found), [Fault::Checksum, Fault::Stuffing]);
    assert_eq!(*of(&found, SymbolKind::Data).last().unwrap(), 0x55);
}
