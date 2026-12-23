use bench_scope::source::{Segment, segments};
use bench_scope::sweep::columns;
use bench_scope::*;
use std::f64::consts::{PI, SQRT_2, TAU};

fn close(a: f64, b: f64, tolerance: f64) {
    assert!((a - b).abs() <= tolerance, "{a} is not within {tolerance} of {b}");
}

fn sine(frequency: f64, peak: f64, until: f64) -> Record {
    Record::sampled(0.0, until, 1.0 / (frequency * 200.0), |t| peak * (TAU * frequency * t).sin())
}

/// A pulse train given as `(start, width)` pairs, 0 V to 5 V with fast edges.
fn pulses(list: &[(f64, f64)], until: f64) -> Record {
    let mut r = Record::new();
    r.push(0.0, 0.0);
    for &(start, width) in list {
        r.push(start, 0.0);
        r.push(start + 1e-7, 5.0);
        r.push(start + width, 5.0);
        r.push(start + width + 1e-7, 0.0);
    }
    r.push(until, 0.0);
    r
}

fn events(record: &Record, kind: TriggerKind, hysteresis: f64) -> Vec<f64> {
    let mut detector = Detector::new(kind, hysteresis);
    let mut found = Vec::new();
    let (from, to) = record.range().unwrap();
    bench_scope::source::segments(record, from, to, |s: Segment| {
        detector.feed(s, |t| found.push(t));
    });
    found
}

fn settings() -> ScopeSettings {
    ScopeSettings {
        time_per_div: 0.2e-3,
        divisions: 10.0,
        trigger_position: 0.5,
        trigger_channel: 0,
        trigger: TriggerKind::Edge { slope: Slope::Rising, level: 0.0 },
        bus: None,
        hysteresis: 0.05,
        holdoff: 0.0,
        mode: Mode::Auto,
        forced_at: None,
        stopped_at: None,
        sweeps: 4,
        columns: 500,
        sampling: None,
        averages: 0,
    }
}

#[test]
fn edge_trigger_is_exact_and_ignores_noise_within_hysteresis() {
    let found = events(
        &sine(1000.0, 1.0, 5.5e-3),
        TriggerKind::Edge { slope: Slope::Rising, level: 0.5 },
        0.05,
    );
    assert_eq!(found.len(), 6);
    for (i, t) in found.iter().enumerate() {
        close(*t, (i as f64 + 1.0 / 12.0) * 1e-3, 1e-7);
    }
    let noisy = Record::sampled(0.0, 10e-3, 1e-6, |t| {
        (TAU * 1000.0 * t).sin() + 0.04 * (TAU * 90_000.0 * t).sin()
    });
    let edge = TriggerKind::Edge { slope: Slope::Rising, level: 0.0 };
    assert!(events(&noisy, edge, 0.0).len() > 9);
    assert!((9..=10).contains(&events(&noisy, edge, 0.1).len()));
}

#[test]
fn pulse_trigger_selects_by_width() {
    let r = pulses(&[(1e-3, 100e-6), (2e-3, 20e-6), (3e-3, 300e-6)], 5e-3);
    let kind = |width| TriggerKind::Pulse { polarity: Polarity::Positive, level: 2.5, width };
    let short = events(&r, kind(Condition::ShorterThan { time: 50e-6 }), 0.1);
    assert_eq!(short.len(), 1);
    close(short[0], 2.02e-3, 1e-6);
    assert_eq!(events(&r, kind(Condition::LongerThan { time: 50e-6 }), 0.1).len(), 2);
    let between = Condition::Between { min: 50e-6, max: 200e-6 };
    assert_eq!(events(&r, kind(between), 0.1).len(), 1);
}

#[test]
fn runt_trigger_finds_only_the_pulse_that_falls_short() {
    let mut r = Record::new();
    for (t, v) in [
        (0.0, 0.0),
        (1.0, 0.0),
        (1.1, 5.0),
        (2.0, 5.0),
        (2.1, 0.0),
        (3.0, 0.0),
        (3.1, 2.0),
        (4.0, 2.0),
        (4.1, 0.0),
        (5.0, 0.0),
    ] {
        r.push(t, v);
    }
    let kind = TriggerKind::Runt { polarity: Polarity::Positive, low: 1.0, high: 4.0 };
    let found = events(&r, kind, 0.1);
    assert_eq!(found.len(), 1);
    close(found[0], 4.05, 1e-9);
}

#[test]
fn transition_trigger_separates_slow_edges_from_fast() {
    let mut r = Record::new();
    for (t, v) in
        [(0.0, 0.0), (1.0, 0.0), (1.1, 10.0), (2.0, 10.0), (2.1, 0.0), (3.0, 0.0), (5.0, 10.0)]
    {
        r.push(t, v);
    }
    let kind = |time| TriggerKind::Transition { slope: Slope::Rising, low: 1.0, high: 9.0, time };
    let slow = events(&r, kind(Condition::LongerThan { time: 1.0 }), 0.0);
    assert_eq!(slow.len(), 1);
    close(slow[0], 4.8, 1e-6);
    let fast = events(&r, kind(Condition::ShorterThan { time: 1.0 }), 0.0);
    assert_eq!(fast.len(), 1);
    close(fast[0], 1.09, 1e-6);
}

#[test]
fn timeout_trigger_reports_each_silence_once() {
    let r = pulses(&[(1.0, 0.5), (2.0, 0.5), (6.0, 0.5)], 12.0);
    let found = events(&r, TriggerKind::Timeout { level: 2.5, time: 2.0 }, 0.1);
    assert_eq!(found.len(), 2, "{found:?}");
    close(found[0], 4.5, 1e-6);
    close(found[1], 8.5, 1e-6);
}

#[test]
fn a_glitch_narrower_than_a_column_is_still_drawn() {
    let r = pulses(&[(0.51234, 2e-6)], 1.0);
    let c = columns(&r, 0.0, 1.0, 100);
    close(f64::from(c.max[51]), 5.0, 1e-6);
    assert_eq!(c.max.iter().filter(|v| **v > 1.0).count(), 1);
    assert!(c.min.iter().all(|v| *v == 0.0));
}

#[test]
fn columns_leave_no_gaps_and_mark_missing_data() {
    let r = Record::sampled(0.0, 1.0, 0.25, |t| t * 8.0);
    let c = columns(&r, 0.0, 2.0, 40);
    for i in 1..20 {
        assert!(c.min[i] <= c.max[i - 1] + 1e-6);
    }
    assert!(c.max[19] >= 7.99 && c.max[30].is_nan());
}

#[test]
fn sweep_is_centred_on_the_trigger() {
    let r = sine(1000.0, 1.0, 20.2e-3);
    let frame = Scope::new(settings()).frame(&[Some(&r)], Some(&r), [None; 2], 20.2e-3);
    assert_eq!(frame.status, Status::Triggered);
    let s = frame.sweeps.iter().find(|s| s.acquisition.complete).unwrap();
    let middle = f64::from(s.channels[0].min[250] + s.channels[0].max[249]) / 2.0;
    close(middle, 0.0, 0.02);
    assert_eq!(frame.sweeps.iter().filter(|s| s.acquisition.complete).count(), 4);
}

#[test]
fn rewinding_shows_the_same_screen_and_never_the_future() {
    let r = sine(997.0, 1.0, 40e-3);
    let mut played = Record::new();
    let mut live = Scope::new(settings());
    let mut screens = Vec::new();
    r.visit(0.0, 40e-3, &mut |t, v| {
        for (i, (&t, &v)) in t.iter().zip(v).enumerate() {
            played.push(t, f64::from(v));
            if i % 97 == 96 {
                screens.push((t, live.frame(&[Some(&played)], Some(&played), [None; 2], t)));
            }
        }
    });
    assert!(screens.len() > 50);
    for (t, before) in screens.iter().rev() {
        // `Debug` is compared because NaN columns are never equal.
        assert_eq!(
            format!("{before:?}"),
            format!("{:?}", live.frame(&[Some(&played)], Some(&played), [None; 2], *t))
        );
    }
}

#[test]
fn changing_the_past_replaces_later_triggers() {
    let mut r = sine(1000.0, 1.0, 20e-3);
    let mut scope = Scope::new(settings());
    for i in 1..=20 {
        let mut part = r.clone();
        part.truncate(i as f64 * 1e-3);
        scope.frame(&[Some(&part)], Some(&part), [None; 2], i as f64 * 1e-3);
    }
    r.truncate(10e-3);
    scope.discard_after(10e-3);
    for i in 1..=4000 {
        let t = 10e-3 + i as f64 * 5e-6;
        r.push(t, (TAU * 500.0 * (t - 10e-3)).sin());
    }
    let edited = scope.frame(&[Some(&r)], Some(&r), [None; 2], 30e-3);
    let fresh = Scope::new(settings()).frame(&[Some(&r)], Some(&r), [None; 2], 30e-3);
    assert_eq!(format!("{edited:?}"), format!("{fresh:?}"));
}

#[test]
fn single_keeps_the_first_trigger_after_arming() {
    let r = sine(1000.0, 1.0, 30e-3);
    let mut scope =
        Scope::new(ScopeSettings { mode: Mode::Single { armed_at: 5.2e-3 }, ..settings() });
    assert_eq!(scope.frame(&[Some(&r)], Some(&r), [None; 2], 5.5e-3).status, Status::Armed);
    let frame = scope.frame(&[Some(&r)], Some(&r), [None; 2], 29e-3);
    assert_eq!(frame.status, Status::Stopped);
    close(frame.sweeps[0].acquisition.trigger.unwrap(), 7e-3, 1e-6);
}

#[test]
fn auto_draws_without_a_trigger_and_normal_waits() {
    let r = Record::sampled(0.0, 50e-3, 1e-5, |_| 3.0);
    let mut scope = Scope::new(settings());
    let frame = scope.frame(&[Some(&r)], Some(&r), [None; 2], 50.5e-3 - 1e-3);
    assert_eq!(frame.status, Status::Free);
    assert!(!frame.sweeps.is_empty());
    scope.set_settings(ScopeSettings { mode: Mode::Normal, ..settings() });
    let frame = scope.frame(&[Some(&r)], Some(&r), [None; 2], 50e-3);
    assert_eq!((frame.status, frame.sweeps.len()), (Status::Armed, 0));
    scope.set_settings(ScopeSettings { time_per_div: 0.1, ..settings() });
    assert_eq!(scope.frame(&[Some(&r)], Some(&r), [None; 2], 50e-3).status, Status::Roll);
}

#[test]
fn roll_mode_always_shows_the_latest_stretch() {
    let r = sine(1000.0, 1.0, 50e-3);
    let mut scope = Scope::new(ScopeSettings { mode: Mode::Roll, ..settings() });
    let frame = scope.frame(&[Some(&r)], Some(&r), [None; 2], 31.3e-3);
    assert_eq!((frame.status, frame.sweeps.len()), (Status::Roll, 1));
    close(frame.sweeps[0].acquisition.to, 31.3e-3, 1e-12);
}

#[test]
fn holdoff_spaces_triggers() {
    let r = sine(1000.0, 1.0, 50e-3);
    let s = ScopeSettings { holdoff: 7.5e-3, time_per_div: 0.05e-3, ..settings() };
    let frame = Scope::new(s).frame(&[Some(&r)], Some(&r), [None; 2], 50e-3);
    let times: Vec<f64> = frame.sweeps.iter().filter_map(|s| s.acquisition.trigger).collect();
    assert!(times.len() > 1);
    for pair in times.windows(2) {
        close(pair[0] - pair[1], 8e-3, 1e-6);
    }
}

#[test]
fn sine_measurements() {
    let r = Record::sampled(0.0, 10.4e-3, 1e-6, |t| 0.5 + 2.0 * (TAU * 1000.0 * t).sin());
    let m = measure(&r, 0.0, 10.4e-3).unwrap();
    close(m.frequency.unwrap(), 1000.0, 0.01);
    close(m.peak_to_peak(), 4.0, 1e-3);
    close(m.amplitude(), 4.0, 1e-3);
    close(m.mean, 0.5, 1e-4);
    close(m.ac_rms, 2.0 / SQRT_2, 1e-4);
    close(m.rms, (0.25f64 + 2.0).sqrt(), 1e-4);
    close(m.duty.unwrap(), 0.5, 1e-3);
    // 10% to 90% of a sine takes asin(0.8) / pi of its period.
    close(m.rise_time.unwrap(), 0.8f64.asin() / PI * 1e-3, 1e-7);
}

#[test]
fn pulse_measurements_use_settled_levels() {
    // 25% duty, 10 us edges, with a brief overshoot to 5.5 V.
    let mut r = Record::new();
    for i in 0..10 {
        let t = i as f64 * 1e-3;
        for (dt, v) in
            [(0.0, 0.0), (10e-6, 5.0), (12e-6, 5.5), (14e-6, 5.0), (250e-6, 5.0), (260e-6, 0.0)]
        {
            r.push(t + dt, v);
        }
    }
    r.push(10e-3, 0.0);
    let m = measure(&r, 0.0, 10e-3).unwrap();
    close(m.top, 5.0, 0.03);
    close(m.base, 0.0, 0.03);
    close(m.overshoot, 0.1, 0.01);
    close(m.duty.unwrap(), 0.25, 1e-3);
    close(m.rise_time.unwrap(), 8e-6, 1e-7);
    close(m.fall_time.unwrap(), 8e-6, 1e-7);
    close(m.frequency.unwrap(), 1000.0, 0.01);
}

#[test]
fn constant_voltage_has_no_timing() {
    let r = Record::sampled(0.0, 1.0, 0.1, |_| 12.0);
    let m = measure(&r, 0.0, 1.0).unwrap();
    close(m.mean, 12.0, 1e-9);
    close(m.rms, 12.0, 1e-9);
    assert_eq!((m.frequency, m.rise_time, m.cycles), (None, None, 0));
}

#[test]
fn phase_has_the_right_sign() {
    let a = sine(1000.0, 1.0, 10e-3);
    let lag = Record::sampled(0.0, 10e-3, 1e-6, |t| 0.3 * (TAU * 1000.0 * t - PI / 4.0).sin());
    close(phase_degrees(&a, &lag, 0.0, 10e-3).unwrap(), -45.0, 0.1);
    let inverted = sine(1000.0, -1.0, 10e-3);
    close(phase_degrees(&a, &inverted, 0.0, 10e-3).unwrap().abs(), 180.0, 0.1);
}

#[test]
fn spectrum_reads_level_and_distortion() {
    let r = Record::sampled(0.0, 0.5, 2e-6, |t| {
        let x = TAU * 1000.0 * t;
        SQRT_2 * (x.sin() + 0.01 * (2.0 * x).sin() + 0.02 * (3.0 * x).sin())
    });
    for window in [Window::Hann, Window::FlatTop, Window::BlackmanHarris] {
        let s = SpectrumSettings { window, ..Default::default() };
        let d = spectrum(&r, 0.5, &s).unwrap().distortion.unwrap();
        close(d.fundamental, 1000.0, 0.5);
        close(d.level, 1.0, 2e-3);
        close(d.thd, 0.0005f64.sqrt(), 2e-4);
        close(d.thd_plus_noise, 0.0005f64.sqrt(), 5e-4);
        close(d.harmonics[0], 0.01, 1e-4);
    }
}

#[test]
fn spectrum_keeps_level_at_high_frequency() {
    let r = Record::sampled(0.0, 0.3, 1e-6, |t| SQRT_2 * (TAU * 18_000.0 * t).sin());
    let d = spectrum(&r, 0.3, &SpectrumSettings::default()).unwrap().distortion.unwrap();
    close(d.level, 1.0, 3e-3);
}

#[test]
fn spectrum_needs_enough_history_and_a_tone() {
    let short = sine(1000.0, 1.0, 10e-3);
    assert!(spectrum(&short, 10e-3, &SpectrumSettings::default()).is_none());
    let silent = Record::sampled(0.0, 0.5, 1e-4, |_| 1.0);
    let s = spectrum(&silent, 0.5, &SpectrumSettings::default()).unwrap();
    close(f64::from(s.magnitude[0]), 1.0, 1e-6);
    assert!(s.distortion.is_none());
}

#[test]
fn maths_channel_keeps_corners_of_both_inputs() {
    let mut a = Record::new();
    let mut b = Record::new();
    for (t, v) in [(0.0, 0.0), (1.0, 4.0), (3.0, 4.0)] {
        a.push(t, v);
    }
    for (t, v) in [(0.0, 1.0), (2.0, 1.0), (3.0, 3.0)] {
        b.push(t, v);
    }
    let d = Record::combined(&a, &b, MathOp::Subtract, 0.0, 3.0);
    let mut seen = Vec::new();
    d.visit(0.0, 3.0, &mut |t, v| seen.extend(t.iter().copied().zip(v.iter().copied())));
    assert_eq!(seen, vec![(0.0, -1.0), (1.0, 3.0), (2.0, 3.0), (3.0, 1.0)]);
}

#[test]
fn settings_match_the_protocol_spelling() {
    let json = serde_json::to_value(settings()).unwrap();
    assert_eq!(json["timePerDiv"], 0.2e-3);
    assert_eq!(json["trigger"]["type"], "edge");
    assert_eq!(json["trigger"]["slope"], "rising");
    assert_eq!(json["mode"]["mode"], "auto");
    let single = serde_json::to_value(Mode::Single { armed_at: 1.0 }).unwrap();
    assert_eq!(single["armedAt"], 1.0);
}

#[test]
fn window_trigger_reports_leaving_the_band_either_way() {
    let mut r = Record::new();
    for (t, v) in [(0.0, 0.0), (1.0, 2.0), (3.0, -2.0), (4.0, 0.0)] {
        r.push(t, v);
    }
    let found = events(&r, TriggerKind::Window { low: -1.0, high: 1.0 }, 0.1);
    assert_eq!(found, vec![0.5, 2.5]);
}

#[test]
fn held_trigger_ignores_what_is_over_too_soon() {
    let r = pulses(&[(1.0, 0.1), (2.0, 1.0), (4.0, 0.4), (5.0, 0.6)], 6.0);
    let found = events(&r, TriggerKind::Held { level: 2.5, time: 0.5 }, 0.1);
    assert_eq!(found.len(), 2, "{found:?}");
    close(found[0], 2.5, 1e-6);
    close(found[1], 5.5, 1e-6);
}

#[test]
fn interval_trigger_finds_the_missing_pulse() {
    let r = pulses(&[(1.0, 0.1), (2.0, 0.1), (4.0, 0.1), (5.0, 0.1)], 6.0);
    let time = Condition::LongerThan { time: 1.5 };
    let found = events(&r, TriggerKind::Interval { slope: Slope::Rising, level: 2.5, time }, 0.1);
    assert_eq!(found.len(), 1);
    close(found[0], 4.0, 1e-6);
}

fn request() -> ScopeRequest {
    ScopeRequest {
        settings: settings(),
        channels: vec![
            ChannelInput { on: true, gain: 10.0, front_end: None },
            ChannelInput { on: false, gain: 1.0, front_end: None },
        ],
        pattern: None,
        mask: None,
        math: Some(MathInput { op: MathOp::Subtract, a: 0, b: 1 }),
        spectrum: None,
    }
}

#[test]
fn view_scales_inputs_and_has_the_documented_layout() {
    let (a, b) = (sine(1000.0, 0.1, 20e-3), sine(1000.0, 0.5, 20e-3));
    let mut bytes = vec![0xAA; 8];
    ScopeView::new(request()).render(&[Some(&a), Some(&b)], 20e-3, &mut bytes);
    let section = &bytes[8..];
    let int = |at: usize| u32::from_le_bytes(section[at..at + 4].try_into().unwrap()) as usize;
    let double = |at: usize| f64::from_le_bytes(section[at..at + 8].try_into().unwrap());
    let (channels, columns, sweeps, fields) = (int(8), int(12), int(16), int(28));
    assert_eq!((int(0), channels, columns), (section.len(), 3, 500));
    let body = 120 + channels * fields * 8 + sweeps * 32;
    assert_eq!(section.len(), body + sweeps * channels * columns * 8);
    // Channel 1 reads 1 V through its x10 factor; channel 2 is off; maths is 1 - 0.5.
    close(double(120 + 8), 1.0, 1e-3);
    assert!(double(120 + fields * 8).is_nan());
    close(double(120 + 2 * fields * 8 + 8), 0.5, 1e-3);
}

#[test]
fn view_triggers_on_a_channel_that_is_not_shown() {
    let (a, b) = (sine(1000.0, 0.1, 20e-3), sine(500.0, 0.5, 20e-3));
    let mut r = request();
    r.settings.trigger_channel = 1;
    let mut bytes = Vec::new();
    ScopeView::new(r).render(&[Some(&a), Some(&b)], 20e-3, &mut bytes);
    assert_eq!(bytes[4], 1);
}

#[test]
#[ignore = "timing; run with --release --ignored --nocapture"]
fn view_is_fast_enough_for_every_frame() {
    // Two channels of 1 s of audio-rate history, the usual worst case at 1x.
    let a = Record::sampled(0.0, 1.0, 1e-6, |t| (TAU * 1000.0 * t).sin());
    let mut r = request();
    r.channels[1].on = true;
    r.settings.time_per_div = 10e-3;
    r.spectrum = Some(FrequencyRequest { channel: 0, settings: SpectrumSettings::default() });
    let mut view = ScopeView::new(r);
    let mut bytes = Vec::new();
    for _ in 0..3 {
        bytes.clear();
        let start = std::time::Instant::now();
        view.render(&[Some(&a), Some(&a)], 1.0, &mut bytes);
        println!("{:?}, {} bytes", start.elapsed(), bytes.len());
    }
}

#[test]
fn view_shows_the_same_when_rewound_and_after_the_past_changes() {
    let sampling = |oversampling| Some(Sampling { interval: 3.3e-6, oversampling });
    for (sampling, averages) in
        [(None, 0), (sampling(1.0), 0), (sampling(64.0), 0), (sampling(1.0), 4)]
    {
        let mut r = request();
        (r.settings.sampling, r.settings.averages) = (sampling, averages);
        shows_the_same_when_rewound(r);
    }
}

fn shows_the_same_when_rewound(mut r: ScopeRequest) {
    r.spectrum = Some(FrequencyRequest {
        channel: 0,
        settings: SpectrumSettings { size_log2: 8, ..Default::default() },
    });
    let a = sine(1000.0, 0.1, 30e-3);
    let render = |view: &mut ScopeView, a: &Record, now: f64| {
        let mut out = Vec::new();
        view.render(&[Some(a), Some(a)], now, &mut out);
        out
    };
    let mut view = ScopeView::new(r.clone());
    let forward: Vec<_> = (1..30).map(|i| render(&mut view, &a, f64::from(i) * 1.01e-3)).collect();
    for i in (1..30).rev() {
        assert!(render(&mut view, &a, f64::from(i) * 1.01e-3) == forward[i as usize - 1]);
    }
    let mut changed = a.clone();
    changed.truncate(12e-3);
    view.discard_after(12e-3);
    for i in 1..=3600 {
        let t = 12e-3 + f64::from(i) * 5e-6;
        changed.push(t, 0.2 * (TAU * 700.0 * t).sin());
    }
    for i in 12..30 {
        let now = f64::from(i) * 1e-3;
        let fresh = render(&mut ScopeView::new(r.clone()), &changed, now);
        assert!(render(&mut view, &changed, now) == fresh, "differs at {now}");
    }
}

/// `packages/protocol/src/scope.test.ts` decodes the same file, so the two sides
/// cannot drift apart. After a deliberate change to the layout, write it again
/// with `UPDATE_GOLDEN=1 cargo test -p bench-scope`.
#[test]
fn layout_matches_the_file_the_user_interface_is_tested_with() {
    // A triangle wave of 1 kHz, which needs no maths library and so is the same
    // on every system.
    let mut triangle = Record::new();
    for i in 0..=40 {
        triangle.push(f64::from(i) * 0.5e-3, if i % 2 == 0 { -0.25 } else { 0.25 });
    }
    let mut r = request();
    r.settings.columns = 20;
    r.settings.sweeps = 2;
    r.channels[0].gain = 4.0;
    r.math = None;
    // Eight bits down, eight bits up: a start bit, seven zeros and a one.
    r.settings.bus = Some(uart(16e3));
    let mut bytes = Vec::new();
    ScopeView::new(r).render(&[Some(&triangle), None], 19.5e-3, &mut bytes);
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../packages/protocol/src/scope.golden.bin");
    if std::env::var_os("UPDATE_GOLDEN").is_some() {
        std::fs::write(path, &bytes).unwrap();
    }
    assert!(std::fs::read(path).unwrap() == bytes, "the layout changed");
}

fn limited(source: &Record, front_end: FrontEnd) -> Limited<Record> {
    Limited { source: source.clone(), front_end, sampling: None, channel: 0 }
}

#[test]
fn bandwidth_attenuates_and_slows_edges() {
    let at_corner = Record::sampled(0.0, 1e-3, 1e-8, |t| (TAU * 100e3 * t).sin());
    let front_end = FrontEnd { bandwidth: 100e3, ..FrontEnd::IDEAL };
    let m = measure(&limited(&at_corner, front_end), 0.5e-3, 1e-3).unwrap();
    close(m.ac_rms, 0.5, 2e-3);
    // Rise time is 0.35 / bandwidth, however few steps the solver took.
    let mut edge = Record::new();
    for (t, v) in [(0.0, 0.0), (100e-6, 0.0), (100.001e-6, 1.0), (300e-6, 1.0)] {
        edge.push(t, v);
    }
    let m = measure(&limited(&edge, front_end), 0.0, 300e-6).unwrap();
    close(m.rise_time.unwrap(), 3.5e-6, 0.35e-6);
}

#[test]
fn a_window_reads_the_same_wherever_it_starts() {
    let r = Record::sampled(0.0, 1e-3, 1e-7, |t| (TAU * 50e3 * t).sin());
    let l = limited(&r, FrontEnd { bandwidth: 100e3, noise: 0.01, step: 0.0 });
    let (a, b) = (columns(&l, 0.4e-3, 0.6e-3, 200), columns(&l, 0.5e-3, 0.6e-3, 100));
    for i in 0..100 {
        close(f64::from(a.max[100 + i]), f64::from(b.max[i]), 2e-3);
    }
}

#[test]
fn resolution_and_noise_have_the_stated_size() {
    let flat = Record::sampled(0.0, 1.0, 1e-5, |_| 1.234);
    let step = FrontEnd { step: 0.05, ..FrontEnd::IDEAL };
    close(measure(&limited(&flat, step), 0.0, 1.0).unwrap().mean, 1.25, 1e-6);
    let mut noise = Vec::new();
    limited(&flat, FrontEnd { noise: 0.02, ..FrontEnd::IDEAL })
        .visit(0.0, 1.0, &mut |_, v| noise.extend(v.iter().map(|v| f64::from(*v) - 1.234)));
    let rms = (noise.iter().map(|v| v * v).sum::<f64>() / noise.len() as f64).sqrt();
    close(rms, 0.02, 3e-4);
}

fn sampled(source: &Record, interval: f64, oversampling: f64) -> Limited<Record> {
    let front_end = FrontEnd { step: 0.04, ..FrontEnd::IDEAL };
    let sampling = Some(Sampling { interval, oversampling });
    Limited { source: source.clone(), front_end, sampling, channel: 0 }
}

fn values(source: &dyn Source) -> Vec<f64> {
    let (from, to) = source.range().unwrap();
    let mut out = Vec::new();
    source.visit(from, to, &mut |_, v| out.extend(v.iter().map(|v| f64::from(*v))));
    out
}

#[test]
fn samples_miss_what_happens_between_them_and_averages_do_not() {
    // A glitch of 1 us between two samples that are 10 us apart.
    let glitch = pulses(&[(503e-6, 1e-6)], 1e-3);
    let highest = |s: &dyn Source| values(s).into_iter().fold(f64::MIN, f64::max);
    close(highest(&glitch), 5.0, 1e-9);
    close(highest(&sampled(&glitch, 10e-6, 1.0)), 0.0, 1e-9);
    // A tenth of an interval at 5 V.
    close(highest(&sampled(&glitch, 10e-6, 10_000.0)), 0.5, 1e-2);
}

#[test]
fn too_few_samples_show_a_false_slow_wave() {
    // 10.1 kHz sampled at 10 kS/s looks like 100 Hz.
    let fast = sine(10_100.0, 1.0, 50e-3);
    let m = measure(&sampled(&fast, 100e-6, 1.0), 0.0, 45e-3).unwrap();
    close(m.frequency.unwrap(), 100.0, 1.0);
    // The trigger counts at the input and is not fooled.
    let mut scope = Scope::new(ScopeSettings {
        time_per_div: 4e-3,
        sampling: Some(Sampling { interval: 100e-6, oversampling: 1.0 }),
        ..settings()
    });
    scope.frame(&[Some(&fast)], Some(&fast), [None; 2], 50e-3);
    close(scope.trigger_rate(50e-3).unwrap(), 10_100.0, 1.0);
}

#[test]
fn a_long_straight_piece_is_sampled_in_steps() {
    let mut ramp = Record::new();
    ramp.push(0.0, 0.0);
    ramp.push(1.0, 1.0);
    let v = values(&sampled(&ramp, 0.01, 1.0));
    assert_eq!(v.len(), 101);
    assert!(v.iter().all(|v| ((v / 0.04).round() - v / 0.04).abs() < 1e-4));
    // Averaged readings tell finer steps apart.
    close(values(&sampled(&ramp, 0.01, 256.0))[50], 0.505, 1.3e-3);
}

#[test]
fn averaging_keeps_what_repeats_and_shrinks_noise() {
    let mut r = request();
    r.math = None;
    r.settings.averages = 16;
    r.settings.hysteresis = 0.3;
    r.channels[0].gain = 1.0;
    let noisy = FrontEnd { noise: 0.1, ..FrontEnd::IDEAL };
    r.channels[0].front_end = Some(noisy);
    r.settings.sampling = Some(Sampling { interval: 0.5e-6, oversampling: 1.0 });
    let a = sine(1000.0, 1.0, 60e-3);
    let mut scope = Scope::new(r.settings);
    let input =
        Limited { source: a.clone(), front_end: noisy, sampling: r.settings.sampling, channel: 0 };
    let frame = scope.frame(&[Some(&input)], Some(&a), [None; 2], 60e-3);
    let averaged = frame.averaged.unwrap();
    assert_eq!((frame.sweeps.len(), averaged.count), (1, 16));
    let trigger = frame.sweeps[0].acquisition.trigger.unwrap();
    let mut errors = Vec::new();
    averaged.traces[0].as_ref().unwrap().visit(0.0, 1.0, &mut |t, v| {
        errors.extend(
            t.iter().zip(v).map(|(t, v)| f64::from(*v) - (TAU * 1000.0 * (t - trigger)).sin()),
        );
    });
    let rms = (errors.iter().map(|e| e * e).sum::<f64>() / errors.len() as f64).sqrt();
    // 0.1 V divided by the root of 16, and a little less where a point falls between samples.
    assert!((0.015..0.027).contains(&rms), "{rms}");
}

#[test]
fn single_waits_for_every_sweep_of_an_average() {
    let a = sine(1000.0, 1.0, 40e-3);
    let mode = Mode::Single { armed_at: 5e-3 };
    let mut scope = Scope::new(ScopeSettings { mode, averages: 4, ..settings() });
    let mut at = |now: f64| {
        let frame = scope.frame(&[Some(&a)], Some(&a), [None; 2], now);
        (frame.status, frame.averaged.map_or(0, |a| a.count))
    };
    assert_eq!(at(9.5e-3), (Status::Triggered, 2));
    assert_eq!(at(20e-3), (Status::Stopped, 4));
    assert_eq!(at(39e-3), (Status::Stopped, 4));
}

/// A steady voltage, on which nothing ever triggers.
fn steady() -> Record {
    Record::sampled(0.0, 50e-3, 1e-4, |_| 1.0)
}

fn triggers(s: ScopeSettings, record: &Record, now: f64) -> (Status, Vec<Option<f64>>) {
    let frame = Scope::new(s).frame(&[Some(record)], Some(record), [None; 2], now);
    (frame.status, frame.sweeps.iter().map(|s| s.acquisition.trigger).collect())
}

#[test]
fn a_forced_trigger_draws_once_without_an_event() {
    let mut s = ScopeSettings { mode: Mode::Normal, ..settings() };
    assert_eq!(triggers(s, &steady(), 20e-3), (Status::Armed, vec![]));
    s.forced_at = Some(10e-3);
    // Not yet pressed, just after, and long after: a normal sweep stays on the screen.
    assert_eq!(triggers(s, &steady(), 9e-3), (Status::Armed, vec![]));
    assert_eq!(triggers(s, &steady(), 12e-3), (Status::Triggered, vec![Some(10e-3)]));
    assert_eq!(triggers(s, &steady(), 40e-3), (Status::Armed, vec![Some(10e-3)]));
}

#[test]
fn a_forced_trigger_ends_the_wait_after_single() {
    let mode = Mode::Single { armed_at: 5e-3 };
    let mut s = ScopeSettings { mode, forced_at: Some(4e-3), ..settings() };
    assert_eq!(triggers(s, &steady(), 20e-3).0, Status::Armed, "forced before arming");
    s.forced_at = Some(8e-3);
    assert_eq!(triggers(s, &steady(), 20e-3), (Status::Stopped, vec![Some(8e-3)]));
    // The part of the screen before the trigger is recorded first.
    s.forced_at = Some(5e-3);
    assert_eq!(triggers(s, &steady(), 20e-3), (Status::Stopped, vec![Some(6e-3)]));
}

#[test]
fn a_forced_trigger_does_not_disturb_a_running_sweep() {
    let wave = sine(1000.0, 1.0, 30e-3);
    let mut s = ScopeSettings { mode: Mode::Normal, ..settings() };
    let undisturbed = triggers(s, &wave, 20.3e-3);
    s.forced_at = Some(15.4e-3);
    assert_eq!(triggers(s, &wave, 20.3e-3), undisturbed);
}

/// Trigger times of a pattern on two inputs, newest first.
fn pattern(pattern: [Option<PatternInput>; 2], a: &Record, b: &Record, now: f64) -> Vec<f64> {
    let trigger = TriggerKind::Edge { slope: Slope::Rising, level: 0.0 };
    pattern_on(&pattern, trigger, &[a, b], now)
}

fn pattern_on(
    pattern: &[Option<PatternInput>],
    trigger: TriggerKind,
    inputs: &[&Record],
    now: f64,
) -> Vec<f64> {
    let mut r = request();
    r.channels = vec![ChannelInput { on: true, gain: 1.0, front_end: None }; inputs.len()];
    (r.math, r.pattern) = (None, Some(pattern.to_vec()));
    r.settings.mode = Mode::Normal;
    r.settings.trigger = trigger;
    r.settings.time_per_div = 0.09e-3;
    let mut bytes = Vec::new();
    let inputs: Vec<_> = inputs.iter().map(|&r| Some(r as &dyn Source)).collect();
    ScopeView::new(r).render(&inputs, now, &mut bytes);
    let int = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap()) as usize;
    let ranges = 120 + int(8) * int(28) * 8;
    let trigger = |i: usize| ranges + i * 32 + 16;
    (0..int(16))
        .map(|i| f64::from_le_bytes(bytes[trigger(i)..trigger(i) + 8].try_into().unwrap()))
        .collect()
}

#[test]
fn pattern_trigger_waits_for_both_inputs() {
    let (high, low) = (
        Some(PatternInput { high: true, level: 2.5, volts_per_div: 1.0 }),
        Some(PatternInput { high: false, level: 2.5, volts_per_div: 2.0 }),
    );
    let a = pulses(&[(1e-3, 3e-3), (6e-3, 1e-3)], 10e-3);
    let b = pulses(&[(2e-3, 6e-3)], 10e-3);
    let at = |found: Vec<f64>, expected: &[f64]| {
        assert_eq!(found.len(), expected.len(), "{found:?}");
        found.iter().zip(expected).for_each(|(t, e)| close(*t, *e, 2e-7));
    };
    // Newest first.
    at(pattern([high, high], &a, &b, 9.9e-3), &[6e-3, 2e-3]);
    at(pattern([high, low], &a, &b, 9.9e-3), &[1e-3]);
    at(pattern([low, high], &a, &b, 9.9e-3), &[7e-3, 4e-3]);
    at(pattern([None, high], &a, &b, 9.9e-3), &[2e-3]);
    at(pattern([None, None], &a, &b, 9.9e-3), &[]);
}

#[test]
fn pattern_trigger_finds_a_moment_between_two_samples() {
    // One falls while the other rises: both are above 0.4 only for a moment around the middle.
    let ramp = |from: f64, to: f64| {
        let mut r = Record::new();
        r.push(0.0, from);
        r.push(10e-3, to);
        r
    };
    let above = |level| Some(PatternInput { high: true, level, volts_per_div: 0.1 });
    let found = pattern([above(0.4), above(0.4)], &ramp(0.0, 1.0), &ramp(1.0, 0.0), 9.9e-3);
    assert_eq!(found.len(), 1);
    close(found[0], 4e-3, 1e-8);
}

#[test]
fn pattern_trigger_finds_a_number_on_many_lines() {
    // A four-bit counter that counts every millisecond.
    let bit = |n: i32| {
        let half = 1e-3 * f64::from(1 << n);
        let ones: Vec<_> = (0..16 >> n).map(|i| (half * f64::from(2 * i + 1), half)).collect();
        pulses(&ones, 32e-3)
    };
    let bits = [bit(0), bit(1), bit(2), bit(3)];
    let wanted: Vec<_> = [true, false, true, true]
        .map(|high| Some(PatternInput { high, level: 2.5, volts_per_div: 1.0 }))
        .to_vec();
    // Several bits change at once, and for a moment the lines show numbers that are not there.
    let held = TriggerKind::Held { level: 0.0, time: 1e-6 };
    let found = pattern_on(&wanted, held, &bits.each_ref(), 31.5e-3);
    // Binary 1101 is 13, and 16 later it comes again.
    assert_eq!(found.len(), 2, "{found:?}");
    close(found[0], 29.001e-3, 1e-6);
    close(found[1], 13.001e-3, 1e-6);
}

#[test]
fn a_new_pattern_searches_history_again() {
    let (a, b) = (pulses(&[(5e-3, 2e-3)], 20e-3), pulses(&[], 20e-3));
    let input = |high| Some(PatternInput { high, level: 2.5, volts_per_div: 1.0 });
    let mut r = request();
    r.channels = vec![ChannelInput { on: true, gain: 1.0, front_end: None }; 2];
    r.settings.mode = Mode::Normal;
    let render = |view: &mut ScopeView| {
        let mut out = Vec::new();
        view.render(&[Some(&a), Some(&b)], 19e-3, &mut out);
        out
    };
    r.pattern = Some(vec![input(true), input(true)]);
    let mut view = ScopeView::new(r.clone());
    let nothing = render(&mut view);
    r.pattern = Some(vec![input(true), input(false)]);
    view.set_request(r.clone());
    let found = render(&mut view);
    assert!(found != nothing);
    assert!(found == render(&mut ScopeView::new(r)));
}

fn uart(baud: f64) -> BusSettings {
    BusSettings {
        protocol: Protocol::Uart { baud, bits: 8, parity: Parity::None },
        lines: [Some(BusLine { channel: 0, level: 0.0, hysteresis: 0.1 }), None],
    }
}

/// `text` over and over, as a UART sends it at 10 kbaud, with a pause after every byte.
fn chatter(text: &[u8], until: f64) -> Record {
    let mut r = Record::new();
    let (bit, mut t) = (1e-4, 0.0);
    r.push(0.0, 1.0);
    for &byte in text.iter().cycle() {
        if t > until {
            return r;
        }
        let bits = (0..8).map(|i| byte >> i & 1 == 1);
        for one in std::iter::repeat_n(true, 5).chain([false]).chain(bits).chain([true]) {
            let v = if one { 1.0 } else { -1.0 };
            r.push(t + 1e-7, v);
            t += bit;
            r.push(t, v);
        }
    }
    r
}

fn bus_request(wanted: Wanted) -> ScopeRequest {
    let mut r = request();
    r.math = None;
    r.channels[0].gain = 1.0;
    r.settings.bus = Some(uart(10e3));
    r.settings.trigger = TriggerKind::Bus { wanted };
    r.settings.mode = Mode::Normal;
    r
}

#[test]
fn bus_trigger_waits_for_one_byte() {
    let value = Some(Masked { value: 0x62, mask: 0xFF });
    let r = bus_request(Wanted { kind: Some(SymbolKind::Data), value, ..Wanted::default() });
    let input = chatter(b"abc", 60e-3);
    let mut scope = Scope::new(r.settings);
    let bus = [Some(&input as &dyn Source), None];
    let frame = scope.frame(&[Some(&input)], None, bus, 50e-3);
    // The three bytes take 1.5 ms each.
    let newest: Vec<f64> = frame.sweeps.iter().filter_map(|s| s.acquisition.trigger).collect();
    assert!(newest.len() > 2);
    for pair in newest.windows(2) {
        close(pair[0] - pair[1], 4.5e-3, 1e-6);
    }
    let seen: Vec<u32> = scope
        .symbols(0.0, 50e-3, 50e-3)
        .filter(|s| s.kind == SymbolKind::Data)
        .map(|s| s.value)
        .collect();
    assert_eq!(seen[..4], b"abca".map(u32::from));
    // Nothing is known before it has happened.
    assert!(scope.symbols(0.0, 50e-3, 0.54e-3).next().is_none());
}

#[test]
fn a_bus_shows_the_same_when_rewound_and_after_the_past_changes() {
    let render = |view: &mut ScopeView, a: &Record, now: f64| {
        let mut out = Vec::new();
        view.render(&[Some(a), None], now, &mut out);
        out
    };
    let r = bus_request(Wanted { kind: Some(SymbolKind::Data), ..Wanted::default() });
    let a = chatter(b"livebench", 30e-3);
    let mut view = ScopeView::new(r.clone());
    // The simulation makes the waveform while it is watched.
    let upto = |record: &Record, t: f64| {
        let mut part = Record::new();
        segments(record, 0.0, t, |s| {
            part.push(s.t0, s.v0);
            part.push(s.t1, s.v1);
        });
        part
    };
    let forward: Vec<_> = (1..29)
        .map(|i| f64::from(i) * 1.01e-3)
        .map(|t| render(&mut view, &upto(&a, t), t))
        .collect();
    for i in (1..29).rev() {
        assert!(render(&mut view, &a, f64::from(i) * 1.01e-3) == forward[i as usize - 1]);
    }
    let mut changed = upto(&a, 12e-3);
    view.discard_after(12e-3);
    let other = chatter(b"UUU", 30e-3);
    segments(&other, 12.001e-3, 30e-3, |s| {
        changed.push(s.t0, s.v0);
        changed.push(s.t1, s.v1);
    });
    for i in 13..30 {
        let now = f64::from(i) * 1e-3;
        let fresh = render(&mut ScopeView::new(r.clone()), &changed, now);
        assert!(render(&mut view, &changed, now) == fresh, "differs at {now}");
    }
}

/// Between 0.8 and 1.2 times a sine of 1 V, wherever it is above 0.5 V.
fn sine_mask() -> MaskTest {
    let shape = |i: usize| (TAU * (i as f64 + 0.5) / 100.0).sin();
    let limit = |factor: f64| {
        (0..100).map(|i| Some((shape(i) * factor) as f32).filter(|v| *v > 0.5)).collect()
    };
    MaskTest {
        channel: 0,
        since: 0.0,
        from: 0.0,
        to: 1e-3,
        low: limit(0.8),
        high: limit(1.2),
        stop_on_fail: false,
    }
}

/// A sine of 1 kHz that is too high from 10 ms to 11 ms.
fn sine_with_a_bump() -> Record {
    Record::sampled(0.0, 20e-3, 5e-6, |t| {
        let height = if (10e-3..11e-3).contains(&t) { 0.15 } else { 0.1 };
        height * (TAU * 1000.0 * t).sin()
    })
}

fn tally_at(view: &mut ScopeView, input: &Record, now: f64) -> (u32, u32, u8) {
    let mut bytes = Vec::new();
    view.render(&[Some(input), None], now, &mut bytes);
    let double = |at: usize| f64::from_le_bytes(bytes[at..at + 8].try_into().unwrap()) as u32;
    (double(104), double(112), bytes[4])
}

fn mask_request(mask: MaskTest) -> ScopeRequest {
    let mut r = request();
    r.math = None;
    r.settings.time_per_div = 0.09e-3;
    r.settings.trigger_position = 0.0;
    r.mask = Some(mask);
    r
}

#[test]
fn mask_test_counts_sweeps_that_leave_the_limits() {
    let input = sine_with_a_bump();
    let mut view = ScopeView::new(mask_request(sine_mask()));
    let (tested, failed, _) = tally_at(&mut view, &input, 9.9e-3);
    assert!((8..=10).contains(&tested), "{tested}");
    assert_eq!(failed, 0);
    let (later, failed, _) = tally_at(&mut view, &input, 20e-3);
    assert!(later > tested + 8 && failed == 1, "{later} {failed}");
    // Going back shows the earlier count, and so does coming back again.
    assert_eq!(tally_at(&mut view, &input, 9.9e-3).0, tested);
    assert_eq!(tally_at(&mut view, &input, 20e-3).0, later);
    // A different future is tested afresh.
    view.discard_after(9.9e-3);
    let clean = sine(1000.0, 0.1, 20e-3);
    let (again, failed, _) = tally_at(&mut view, &clean, 20e-3);
    assert_eq!((again, failed), (later, 0));
}

#[test]
fn mask_test_can_stop_the_scope_and_start_later() {
    let input = sine_with_a_bump();
    let mask = MaskTest { stop_on_fail: true, ..sine_mask() };
    let mut view = ScopeView::new(mask_request(mask.clone()));
    assert_eq!(tally_at(&mut view, &input, 9.9e-3).2, 1);
    let stopped = tally_at(&mut view, &input, 15e-3);
    assert_eq!((stopped.1, stopped.2), (1, 4));
    assert_eq!(tally_at(&mut view, &input, 20e-3), stopped);
    view.set_request(mask_request(MaskTest { since: 12e-3, ..mask }));
    let (tested, failed, status) = tally_at(&mut view, &input, 20e-3);
    assert!((6..=8).contains(&tested), "{tested}");
    assert_eq!((failed, status), (0, 1));
}

/// Two pictures of composite video, 0 V in the sync pulses and 0.3 V or more elsewhere. Returns the
/// start of the first field's vertical sync in the second picture too.
fn video(standard: VideoStandard) -> (Record, f64, f64) {
    let (lines, line) = match standard {
        VideoStandard::Ntsc => (525, 1.001 / 15_750.0),
        VideoStandard::Pal => (625, 64e-6),
    };
    // Half lines before, in and after the vertical sync.
    let part = if standard == VideoStandard::Ntsc { 6 } else { 5 };
    let mut r = Record::new();
    r.push(0.0, 0.3);
    // Counted from the vertical sync of the first field, which starts 100 lines after the start.
    let origin = 100.0 * line;
    for half in -200i32..4 * lines - 200 {
        let t = origin + f64::from(half) * line / 2.0;
        // One field is an odd number of half lines.
        let place = (half.rem_euclid(2 * lines)).rem_euclid(lines);
        let width = if place < part {
            line / 2.0 - 4.7e-6
        } else if place < 2 * part || place >= lines - part {
            2.35e-6
        } else if half.rem_euclid(2) == 0 {
            4.7e-6
        } else {
            continue;
        };
        r.push(t + 1e-6, 0.3);
        r.push(t + 1.1e-6, 0.0);
        r.push(t + 1.1e-6 + width, 0.0);
        r.push(t + 1.2e-6 + width, 0.3);
        if width == 4.7e-6 {
            r.push(t + 20e-6, 0.8);
            r.push(t + 50e-6, 0.4);
        }
    }
    (r, origin + 1e-6, line)
}

#[test]
fn video_trigger_finds_lines_and_fields() {
    use VideoPoint::*;
    for (standard, lines, first) in
        [(VideoStandard::Ntsc, 525.0, 4), (VideoStandard::Pal, 625.0, 1)]
    {
        let (signal, sync, line) = video(standard);
        let found = |point| {
            let polarity = Polarity::Positive;
            events(&signal, TriggerKind::Video { standard, polarity, level: 0.15, point }, 0.02)
        };
        let any = found(AnyLine);
        assert!(any.windows(2).all(|w| (w[1] - w[0] - line).abs() < 1e-7), "{standard:?}");
        assert!(any.len() as f64 >= 2.0 * lines - 1.0, "{}", any.len());

        let odd = found(FirstField);
        assert_eq!(odd.len(), 2);
        close(odd[0], sync + 12e-6, 1e-6);
        close(odd[1] - odd[0], lines * line, 1e-7);
        let even = found(SecondField);
        close(even[0] - odd[0], lines / 2.0 * line, 1e-7);
        assert_eq!(found(AnyField).len(), odd.len() + even.len());

        // Line 100 of the first field, and one of the second, which starts after 262.5 or 312.5.
        for number in [100u16, 400] {
            let at = found(Line { number });
            close(at[0] - sync, f64::from(number - first) * line, 1e-6);
            close(at[1] - at[0], lines * line, 1e-7);
        }
        // Even the line with which the vertical sync starts, once the pictures have been counted.
        close(found(Line { number: first })[0], sync + lines * line, 1e-6);
    }
}
