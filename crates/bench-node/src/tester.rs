use crate::{Core, Reply, failure};
use bench_engine::Condition;
use bench_tester::{Request, test};
use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Task};
use napi_derive::napi;

#[napi]
impl Core {
    /// Finds out what is plugged into a component tester. The measurements run on a worker thread,
    /// so that the live bench keeps running meanwhile.
    #[napi]
    pub fn run_tester(&self, args: String) -> AsyncTask<TesterTask> {
        let condition = self.session.run(|bench| bench.condition()).unwrap_or_default();
        AsyncTask::new(TesterTask { args, condition })
    }
}

pub struct TesterTask {
    args: String,
    condition: Condition,
}

impl Task for TesterTask {
    type Output = Reply;
    type JsValue = Reply;

    fn compute(&mut self) -> napi::Result<Reply> {
        let report = serde_json::from_str::<Request>(&self.args)
            .and_then(|request| serde_json::to_string(&test(&request, &self.condition)));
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
