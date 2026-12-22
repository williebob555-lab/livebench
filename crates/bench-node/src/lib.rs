//! N-API binding for the core process. It translates between JSON messages and the simulation, and
//! holds no logic of its own. The messages are described in `packages/protocol`.

mod audio;
mod trial;

use bench_audio::{AudioSettings, AudioSystem, Hardware};
use napi::bindgen_prelude::ArrayBuffer;
use napi_derive::napi;
use serde_json::{Value, json};

/// The answer to a command. `json` is the result, or a `CoreError` if `ok` is false.
#[napi(object)]
pub struct Reply {
    pub ok: bool,
    pub json: String,
}

/// The rate at which the simulation exchanges samples with audio devices and files.
const SAMPLE_RATE: u32 = 48_000;

#[napi]
pub struct Core {
    audio: AudioSystem,
}

#[napi]
impl Core {
    #[napi(constructor)]
    pub fn new() -> napi::Result<Self> {
        let audio = AudioSystem::start(SAMPLE_RATE, AudioSettings::default(), Hardware::new)?;
        Ok(Self { audio })
    }

    #[napi]
    pub fn request(&mut self, command: String, args: String) -> Reply {
        let result = serde_json::from_str(&args)
            .map_err(|error| failure("bad-request", &error.to_string()))
            .and_then(|args| self.run(&command, args));
        match result {
            Ok(value) => Reply { ok: true, json: value.to_string() },
            Err(error) => Reply { ok: false, json: error.to_string() },
        }
    }

    /// The newest frame, or null while no circuit is loaded.
    #[napi]
    pub fn frame(&mut self) -> Option<ArrayBuffer<'static>> {
        None
    }

    fn run(&mut self, command: &str, args: Value) -> Result<Value, Value> {
        match command {
            "core.info" => Ok(json!({
                "version": env!("CARGO_PKG_VERSION"),
                "target": format!("{}, {}", std::env::consts::OS, std::env::consts::ARCH),
            })),
            "circuit.unload" => Ok(Value::Null),
            _ if command.starts_with("audio.") => audio::run(&self.audio, command, args),
            _ => Err(failure("unknown-command", &format!("The core has no command '{command}'"))),
        }
    }
}

fn failure(code: &str, message: &str) -> Value {
    json!({ "code": code, "message": message, "devices": [], "nets": [] })
}
