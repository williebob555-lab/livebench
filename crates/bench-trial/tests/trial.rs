use bench_trial::Trial;
use serde_json::{Value, json};
use std::f64::consts::FRAC_1_SQRT_2;

fn run(trial: Value) -> Value {
    let trial: Trial = serde_json::from_value(trial).expect("a valid trial");
    serde_json::to_value(trial.run()).expect("a report")
}

fn device(id: &str, model: &str, nets: &[u32], params: Value) -> Value {
    json!({ "id": id, "model": model, "preset": null, "nets": nets, "params": params })
}

fn voltage(plus: u32) -> Value {
    json!({ "kind": "voltage", "plus": plus, "minus": 0 })
}

fn number(report: &Value, run: usize, id: &str) -> f64 {
    report["runs"][run]["values"][id].as_f64().unwrap_or_else(|| panic!("{id} in {report}"))
}

#[test]
fn a_filter_is_measured_at_two_frequencies() {
    let at = |f: f64| {
        json!({
            "id": f.to_string(),
            "set": [{ "device": "gen", "param": "frequency", "value": f }],
            "settle": 0.01, "window": 0.01,
            "measures": [
                { "id": "gain", "quantity": "gain", "input": voltage(1), "output": voltage(2), "frequency": f },
                { "id": "small", "quantity": "response", "source": "gen", "plus": 2, "minus": 0, "frequency": f }
            ]
        })
    };
    let report = run(json!({
        "netlist": { "devices": [
            device("gen", "function_generator", &[1, 0], json!({ "output_resistance": 0.1 })),
            device("r", "resistor", &[1, 2], json!({ "resistance": 1591.5 })),
            device("c", "capacitor", &[2, 0], json!({ "capacitance": 1e-7 })),
        ]},
        "runs": [at(1000.0), at(10_000.0)],
    }));
    for (run, expected) in [(0, FRAC_1_SQRT_2), (1, 0.0995)] {
        assert!((number(&report, run, "gain") - expected).abs() < 0.005, "{report}");
        assert!((number(&report, run, "small") - expected).abs() < 0.005, "{report}");
    }
}

#[test]
fn a_burnt_part_is_named_with_its_cause() {
    let report = run(json!({
        "netlist": { "devices": [
            device("v", "voltage_source", &[1, 0], json!({ "voltage": 9.0 })),
            device("led", "led", &[1, 0], json!({})),
        ]},
        "runs": [{ "id": "on", "settle": 0.5, "window": 0.1, "measures": [] }],
    }));
    assert_eq!(report["runs"][0]["failures"][0]["device"], "led", "{report}");
}

/// Half a watt into a part takes it seconds to heat up, and a test is over long before.
#[test]
fn a_part_that_would_burn_later_is_found_in_a_short_test() {
    let with = |resistance: f64| {
        let report = run(json!({
            "netlist": { "devices": [
                device("v", "voltage_source", &[1, 0], json!({ "voltage": 9.0 })),
                device("r", "resistor", &[1, 0], json!({ "resistance": resistance })),
            ]},
            "runs": [{ "id": "on", "settle": 0.02, "window": 0.02, "measures": [] }],
        }));
        assert_eq!(report["runs"][0]["failures"], json!([]), "{report}");
        report["runs"][0]["worn"].clone()
    };
    let worn = with(200.0);
    assert_eq!(worn[0]["device"], "r", "{worn}");
    assert_eq!(worn[0]["cause"], "overheated", "{worn}");
    assert_eq!(with(400.0), json!([]));
}

#[test]
fn a_contradictory_circuit_is_an_error_and_not_a_crash() {
    let report = run(json!({
        "netlist": { "devices": [device("r", "resistor", &[1, 0], json!({ "resistance": -5.0 }))]},
        "runs": [{ "id": "on", "settle": 0.0, "window": 0.1, "measures": [] }],
    }));
    assert_eq!(report["runs"][0]["error"]["code"], "parameter_out_of_range");
}

#[test]
fn a_tone_is_measured_without_knowing_its_frequency() {
    let report = run(json!({
        "netlist": { "devices": [
            device("gen", "function_generator", &[1, 0], json!({ "frequency": 440.0 })),
            device("r", "resistor", &[1, 0], json!({ "resistance": 1000.0 })),
        ]},
        "runs": [{ "id": "on", "settle": 0.01, "window": 0.05, "measures": [
            { "id": "tone", "quantity": "frequency", "signal": voltage(1), "level": 0.0 },
            { "id": "never", "quantity": "frequency", "signal": voltage(1), "level": 100.0 },
        ] }],
    }));
    assert!((number(&report, 0, "tone") - 440.0).abs() < 0.5, "{report}");
    assert!(report["runs"][0]["values"]["never"].is_null(), "{report}");
}

#[test]
fn switches_are_flipped_during_a_run() {
    let flip = |at: f64, value: bool| json!({ "at": at, "device": "s", "param": "closed", "value": value });
    let run_with = |settle: f64, window: f64| {
        run(json!({
            "netlist": { "devices": [
                device("v", "voltage_source", &[1, 0], json!({ "voltage": 5.0 })),
                device("s", "switch_spst", &[1, 2], json!({ "closed": false })),
                device("r", "resistor", &[2, 0], json!({ "resistance": 1000.0 })),
            ]},
            // Out of order on purpose.
            "runs": [{ "id": "on", "settle": settle, "window": window,
                "actions": [flip(0.02, false), flip(0.01, true)],
                "measures": [{ "id": "v", "quantity": "mean", "signal": voltage(2) }] }],
        }))
    };
    assert!(number(&run_with(0.005, 0.004), 0, "v") < 0.01);
    assert!((number(&run_with(0.012, 0.004), 0, "v") - 5.0).abs() < 0.01);
    assert!((number(&run_with(0.005, 0.01), 0, "v") - 2.5).abs() < 0.05);
    assert!(number(&run_with(0.025, 0.004), 0, "v") < 0.01);
}
