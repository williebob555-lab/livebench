//! The `circuit.*`, `transport.*`, `taps.*` and `scopes.*` commands. Their types are in
//! `packages/protocol/src/core.ts`.

use crate::{failure, parse};
use bench_engine::{EngineError, Value as ParamValue};
use bench_session::{Bench, Circuit, Direction, ScopeRequest, Session, StepUnit, Tap};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Load {
    netlist: Circuit,
    keep_state: bool,
}

#[derive(Deserialize)]
struct SetParam {
    device: String,
    param: String,
    value: ParamValue,
}

#[derive(Deserialize)]
struct Repair {
    device: String,
}

#[derive(Deserialize)]
struct RealParams {
    device: String,
}

#[derive(Deserialize)]
struct SetSpread {
    draw: Option<u64>,
}

#[derive(Deserialize)]
struct Play {
    direction: Direction,
    speed: f64,
}

#[derive(Deserialize)]
struct Step {
    direction: Direction,
    unit: StepUnit,
}

#[derive(Deserialize)]
struct Seek {
    time: f64,
}

#[derive(Deserialize)]
struct Taps {
    taps: Vec<Tap>,
}

#[derive(Deserialize)]
struct Scopes {
    scopes: Vec<ScopeRequest>,
}

pub fn run(session: &Session, command: &str, args: Value) -> Result<Value, Value> {
    match command {
        "circuit.load" => {
            let Load { netlist, keep_state } = parse(args)?;
            on(session, move |bench| {
                let readings = bench.load(netlist, keep_state)?;
                Ok::<_, EngineError>(json!({ "deviceReadings": readings }))
            })
        }
        "circuit.unload" => on(session, |bench| bench.unload()),
        "circuit.setParam" => {
            let SetParam { device, param, value } = parse(args)?;
            on(session, move |bench| bench.set_param(&device, &param, value))
        }
        "circuit.repair" => {
            let Repair { device } = parse(args)?;
            on(session, move |bench| bench.repair(&device))
        }
        "circuit.setSpread" => {
            let SetSpread { draw } = parse(args)?;
            on(session, move |bench| bench.set_spread(draw))
        }
        "circuit.realParams" => {
            let RealParams { device } = parse(args)?;
            on(session, move |bench| json!(bench.real_params(&device)))
        }
        "circuit.status" => on(session, |bench| status(bench)),
        "transport.play" => {
            let Play { direction, speed } = parse(args)?;
            on(session, move |bench| bench.play(direction, speed))
        }
        "transport.pause" => on(session, |bench| bench.pause()),
        "transport.step" => {
            let Step { direction, unit } = parse(args)?;
            on(session, move |bench| bench.step(direction, unit))
        }
        "transport.seek" => {
            let Seek { time } = parse(args)?;
            on(session, move |bench| bench.seek(time))
        }
        "taps.set" => {
            let Taps { taps } = parse(args)?;
            on(session, move |bench| bench.set_taps(taps))
        }
        "scopes.set" => {
            let Scopes { scopes } = parse(args)?;
            on(session, move |bench| bench.set_scopes(scopes))
        }
        _ => {
            let message = format!("The core has no command '{command}'");
            Err(failure("unknown-command", &message))
        }
    }
}

/// What a job on the bench can return.
trait Answer: Send + 'static {
    fn answer(self) -> Result<Value, Value>;
}
impl Answer for () {
    fn answer(self) -> Result<Value, Value> {
        Ok(Value::Null)
    }
}
impl Answer for Value {
    fn answer(self) -> Result<Value, Value> {
        Ok(self)
    }
}
impl<A: Answer> Answer for Result<A, EngineError> {
    fn answer(self) -> Result<Value, Value> {
        self.map_err(|error| describe(&error))?.answer()
    }
}

fn on<A: Answer>(
    session: &Session,
    job: impl FnOnce(&mut Bench) -> A + Send + 'static,
) -> Result<Value, Value> {
    match session.run(job) {
        Some(result) => result.answer(),
        // The app then starts a new core and loads the circuit into it.
        None => panic!("the simulation thread has died"),
    }
}

fn status(bench: &Bench) -> Value {
    let status = bench.status();
    let mut value = json!(status);
    if let Some(problem) = &status.problem {
        value["problem"]["error"] = describe(&problem.error);
    }
    value
}

/// A `CoreError`, which names the devices and nets that the bench should point at.
fn describe(error: &EngineError) -> Value {
    use EngineError::*;
    let details = json!(error);
    let (devices, nets): (Vec<&String>, &[u32]) = match error {
        Undetermined { nets, devices } | NoConvergence { nets, devices, .. } => {
            (devices.iter().collect(), nets)
        }
        DuplicateDevice { device }
        | UnknownDevice { device }
        | UnknownModel { device, .. }
        | UnknownPreset { device, .. }
        | UnknownParameter { device, .. }
        | UnknownTerminal { device, .. }
        | UnknownState { device, .. }
        | NotAPort { device }
        | WrongTerminalCount { device, .. }
        | ParameterOutOfRange { device, .. } => (vec![device], &[]),
        UnknownNet { net } => (vec![], std::slice::from_ref(net)),
        UnknownSignal | InvalidTimeStep { .. } => (vec![], &[]),
    };
    json!({
        "code": details["code"],
        "message": error.to_string(),
        "devices": devices,
        "nets": nets,
    })
}
