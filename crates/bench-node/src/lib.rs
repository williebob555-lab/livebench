//! N-API binding for the core process. It translates between JSON messages and the simulation, and
//! holds no logic of its own. The messages are described in `packages/protocol`.

mod audio;
mod circuit;
pub mod tester;
pub mod trial;

use bench_audio::{AudioSettings, AudioSystem, Hardware};
use bench_session::Session;
use napi::Env;
use napi::bindgen_prelude::ArrayBuffer;
use napi_derive::napi;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::sync::Arc;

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
    // Dropped first, because its thread plays through the audio system.
    session: Session,
    audio: Arc<AudioSystem>,
}

#[napi]
impl Core {
    #[napi(constructor)]
    pub fn new() -> napi::Result<Self> {
        let audio = AudioSystem::start(SAMPLE_RATE, AudioSettings::default(), Hardware::new)?;
        let audio = Arc::new(audio);
        Ok(Self { session: Session::start(audio.clone())?, audio })
    }

    #[napi]
    pub fn request(&self, command: String, args: String) -> Reply {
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
    pub fn frame<'env>(&self, env: &'env Env) -> napi::Result<Option<ArrayBuffer<'env>>> {
        let bytes = self.session.run(|bench| bench.frame()).flatten();
        bytes.map(|bytes| ArrayBuffer::from_data(env, bytes)).transpose()
    }

    fn run(&self, command: &str, args: Value) -> Result<Value, Value> {
        match command {
            "core.info" => Ok(json!({
                "version": env!("CARGO_PKG_VERSION"),
                "target": format!("{}, {}", std::env::consts::OS, std::env::consts::ARCH),
            })),
            _ if command.starts_with("audio.") => audio::run(&self.audio, command, args),
            _ => circuit::run(&self.session, command, args),
        }
    }
}

fn failure(code: &str, message: &str) -> Value {
    json!({ "code": code, "message": message, "devices": [], "nets": [] })
}

fn parse<T: DeserializeOwned>(args: Value) -> Result<T, Value> {
    serde_json::from_value(args).map_err(|error| failure("bad-request", &error.to_string()))
}
