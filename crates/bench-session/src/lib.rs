//! Runs a circuit against the clock and joins it to sound, taps and scopes.
//!
//! [`Bench`] is everything about the running circuit and has no thread, so tests can drive its
//! clock. [`Session`] owns the simulation thread that a `Bench` lives on.

mod bench;
mod frame;
mod probes;
mod readings;
mod sound;
mod transport;

pub use bench::{Bench, Broken, Circuit, CircuitDevice, Problem, Recording, Status};
pub use probes::{ScopeRequest, Tap, TapSource};
pub use sound::Sound;
pub use transport::{Direction, StepUnit};

use bench_audio::AudioSystem;
use std::sync::Arc;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel, sync_channel};
use std::thread::JoinHandle;
use std::time::Instant;

type Job = Box<dyn FnOnce(&mut Bench) + Send>;

/// Handle to the simulation thread.
pub struct Session {
    jobs: Option<Sender<Job>>,
    thread: Option<JoinHandle<()>>,
}

impl Session {
    pub fn start(audio: Arc<AudioSystem>) -> std::io::Result<Self> {
        let (jobs, inbox) = channel();
        let thread = std::thread::Builder::new().name("simulation".into()).spawn(move || {
            run_before_drawing();
            run(Bench::new(audio), &inbox);
        })?;
        Ok(Self { jobs: Some(jobs), thread: Some(thread) })
    }

    /// Runs `job` on the simulation thread, between two slices of simulated time, and waits for
    /// its result. `None` means that the thread has died.
    pub fn run<R: Send + 'static>(
        &self,
        job: impl FnOnce(&mut Bench) -> R + Send + 'static,
    ) -> Option<R> {
        let (answer, result) = sync_channel(1);
        let job: Job = Box::new(move |bench| {
            // Nobody listens any more if the session is being dropped.
            let _ = answer.send(job(bench));
        });
        self.jobs.as_ref()?.send(job).ok()?;
        result.recv().ok()
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        self.jobs = None;
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

/// On a computer that draws without a graphics card, drawing takes every core. Time in the circuit,
/// and the sound that depends on it, must not wait for that.
#[cfg(windows)]
fn run_before_drawing() {
    use windows_sys::Win32::System::Threading::{
        GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_ABOVE_NORMAL,
    };
    // SAFETY: the handle always refers to the calling thread and needs no closing. If the call
    // fails, the thread keeps its priority.
    unsafe { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL) };
}

/// Linux only lets the administrator raise priorities.
#[cfg(not(windows))]
fn run_before_drawing() {}

fn run(mut bench: Bench, inbox: &Receiver<Job>) {
    loop {
        let job = match bench.tick(Instant::now()) {
            Some(wait) => inbox.recv_timeout(wait),
            None => inbox.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        match job {
            Ok(job) => job(&mut bench),
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}
