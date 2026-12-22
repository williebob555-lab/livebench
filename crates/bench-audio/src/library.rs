//! The audio files that a circuit uses, decoded in the background.

use crate::clip::{Clip, ClipError};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

#[derive(Debug, Clone)]
pub enum ClipState {
    Loading,
    Ready(Arc<Clip>),
    Failed(Arc<ClipError>),
}

#[derive(Debug, Clone)]
pub struct ClipLibrary {
    rate: u32,
    clips: Arc<Mutex<HashMap<PathBuf, ClipState>>>,
}

impl ClipLibrary {
    pub(crate) fn new(rate: u32) -> Self {
        Self { rate, clips: Arc::default() }
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<PathBuf, ClipState>> {
        self.clips.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Returns at once. The first request for a file starts to decode it, and
    /// so does a request after a failure was reported, since the file may be
    /// there now.
    pub fn get(&self, path: &Path) -> ClipState {
        let mut clips = self.lock();
        match clips.get(path) {
            Some(ClipState::Failed(error)) => {
                let failed = ClipState::Failed(error.clone());
                clips.remove(path);
                return failed;
            }
            Some(state) => return state.clone(),
            None => {}
        }
        let (library, path) = (self.clone(), path.to_owned());
        let key = path.clone();
        let decoding = std::thread::Builder::new().name("audio-file".into()).spawn(move || {
            let state = match Clip::open(&path, library.rate) {
                Ok(clip) => ClipState::Ready(Arc::new(clip)),
                Err(error) => ClipState::Failed(Arc::new(error)),
            };
            // Gone if the circuit was closed in the meantime.
            if let Some(entry) = library.lock().get_mut(&path) {
                *entry = state;
            }
        });
        let state = match decoding {
            Ok(_) => ClipState::Loading,
            Err(error) => return ClipState::Failed(Arc::new(error.into())),
        };
        clips.insert(key, state.clone());
        state
    }

    /// Frees every clip that is not in `used`.
    pub fn retain(&self, used: &[PathBuf]) {
        self.lock().retain(|path, _| used.contains(path));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    fn settle(library: &ClipLibrary, path: &Path) -> ClipState {
        let start = Instant::now();
        loop {
            match library.get(path) {
                ClipState::Loading if start.elapsed() < Duration::from_secs(5) => {
                    std::thread::sleep(Duration::from_millis(5));
                }
                state => return state,
            }
        }
    }

    #[test]
    fn loads_in_the_background_and_retries_after_a_failure() {
        let path = std::env::temp_dir().join(format!("bench-library-{}.wav", std::process::id()));
        let library = ClipLibrary::new(48_000);
        assert!(matches!(settle(&library, &path), ClipState::Failed(_)));

        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: 48_000,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut writer = hound::WavWriter::create(&path, spec).unwrap();
        (0..480).for_each(|n| writer.write_sample(n as i16).unwrap());
        writer.finalize().unwrap();
        let ClipState::Ready(clip) = settle(&library, &path) else { panic!("not loaded") };
        std::fs::remove_file(&path).unwrap();
        assert_eq!(clip.len(), 480);
        library.retain(&[]);
        assert!(library.lock().is_empty());
    }
}
