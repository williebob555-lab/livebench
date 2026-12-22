//! The `audio.*` commands. Their types are in `packages/protocol/src/audio.ts`.

use crate::failure;
use bench_audio::{AudioSystem, ClipState};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::path::PathBuf;

#[derive(Deserialize)]
struct Monitor {
    on: bool,
}

#[derive(Deserialize)]
struct ClipRequest {
    path: PathBuf,
    columns: usize,
}

pub fn run(audio: &AudioSystem, command: &str, args: Value) -> Result<Value, Value> {
    match command {
        "audio.configure" => audio.set_settings(parse(args)?),
        "audio.status" => return Ok(json!(audio.status())),
        "audio.levels" => return Ok(json!(audio.take_levels())),
        "audio.monitorInput" => audio.monitor_input(parse::<Monitor>(args)?.on),
        "audio.testSound" => audio.play_test_sound(),
        "audio.resume" => audio.resume(),
        "audio.refresh" => audio.refresh(),
        "audio.clip" => {
            let ClipRequest { path, columns } = parse(args)?;
            return Ok(match audio.clips().get(&path) {
                ClipState::Loading => json!({ "state": "loading" }),
                ClipState::Ready(clip) => json!({
                    "state": "ready",
                    "info": clip.info(),
                    "overview": clip.overview(columns),
                }),
                ClipState::Failed(error) => json!({
                    "state": "failed",
                    "code": error.code(),
                    "message": error.to_string(),
                }),
            });
        }
        _ => {
            let message = format!("The core has no command '{command}'");
            return Err(failure("unknown-command", &message));
        }
    }
    Ok(Value::Null)
}

fn parse<T: DeserializeOwned>(args: Value) -> Result<T, Value> {
    serde_json::from_value(args).map_err(|error| failure("bad-request", &error.to_string()))
}
