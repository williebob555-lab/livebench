use crate::{Reply, failure};
use bench_trial::Trial;
use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Task};
use napi_derive::napi;

/// Tests a circuit on a worker thread, so that the live bench keeps running meanwhile.
#[napi]
pub fn run_trial(args: String) -> AsyncTask<TrialTask> {
    AsyncTask::new(TrialTask(args))
}

pub struct TrialTask(String);

impl Task for TrialTask {
    type Output = Reply;
    type JsValue = Reply;

    fn compute(&mut self) -> napi::Result<Reply> {
        let report = serde_json::from_str::<Trial>(&self.0)
            .and_then(|trial| serde_json::to_string(&trial.run()));
        Ok(match report {
            Ok(json) => Reply { ok: true, json },
            Err(error) => {
                Reply { ok: false, json: failure("bad-request", &error.to_string()).to_string() }
            }
        })
    }

    fn resolve(&mut self, _env: Env, reply: Reply) -> napi::Result<Reply> {
        Ok(reply)
    }
}
