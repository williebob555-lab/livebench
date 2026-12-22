//! Audio files as a signal source. A file is decoded once, to the simulation's
//! sample rate. After that, reading is a pure function of time, so a circuit
//! hears exactly the same samples when it is rewound and run again.

use crate::input::InputFrame;
use crate::resample::convert;
use serde::Serialize;
use std::fs::File;
use std::path::Path;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as DecodeError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;

/// A clip stays in memory, at about 23 MB per minute.
pub const LONGEST_MINUTES: u32 = 20;

#[derive(Debug, thiserror::Error)]
pub enum ClipError {
    #[error("The file could not be opened: {0}")]
    Unreadable(#[from] std::io::Error),
    #[error(
        "This is not an audio file that can be read. WAV, FLAC, MP3, M4A, Ogg Vorbis and AIFF work."
    )]
    UnknownFormat,
    #[error("The file contains no sound.")]
    Empty,
    #[error("The file is longer than {LONGEST_MINUTES} minutes.")]
    TooLong,
    #[error("The file is damaged: {0}")]
    Damaged(String),
}

impl ClipError {
    /// Stable name for the protocol.
    pub fn code(&self) -> &'static str {
        match self {
            Self::Unreadable(_) => "file-unreadable",
            Self::UnknownFormat => "file-unknown-format",
            Self::Empty => "file-empty",
            Self::TooLong => "file-too-long",
            Self::Damaged(_) => "file-damaged",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipInfo {
    pub seconds: f64,
    pub channels: usize,
    /// The rate stored in the file, before conversion.
    pub sample_rate: u32,
    pub peak: f32,
}

#[derive(Debug, Clone)]
pub struct Clip {
    frames: Vec<InputFrame>,
    rate: u32,
    info: ClipInfo,
}

impl Clip {
    /// Decodes a file. A long one can take seconds, so do not call this from
    /// the simulation thread.
    pub fn open(path: &Path, rate: u32) -> Result<Self, ClipError> {
        let file = File::open(path)?;
        let mut hint = Hint::new();
        if let Some(extension) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(extension);
        }
        let stream = MediaSourceStream::new(Box::new(file), Default::default());
        let mut format = symphonia::default::get_probe()
            .probe(&hint, stream, FormatOptions::default(), MetadataOptions::default())
            .map_err(|_| ClipError::UnknownFormat)?;
        let track = format.default_track(TrackType::Audio).ok_or(ClipError::Empty)?;
        let track_id = track.id;
        let parameters =
            track.codec_params.as_ref().and_then(|p| p.audio()).ok_or(ClipError::UnknownFormat)?;
        let mut decoder = symphonia::default::get_codecs()
            .make_audio_decoder(parameters, &AudioDecoderOptions::default())
            .map_err(|_| ClipError::UnknownFormat)?;

        let mut frames: Vec<InputFrame> = Vec::new();
        let mut samples: Vec<f32> = Vec::new();
        let mut source: Option<(u32, usize)> = None;
        let mut damage = None;
        loop {
            let packet = match format.next_packet() {
                Ok(Some(packet)) => packet,
                Ok(None) | Err(DecodeError::ResetRequired) => break,
                Err(DecodeError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => {
                    break;
                }
                Err(e) => {
                    damage = Some(e.to_string());
                    break;
                }
            };
            if packet.track_id != track_id {
                continue;
            }
            let decoded = match decoder.decode(&packet) {
                Ok(decoded) => decoded,
                // One bad packet is a short gap, not a reason to refuse a song.
                Err(DecodeError::DecodeError(e)) => {
                    damage = Some(e.to_string());
                    continue;
                }
                Err(e) => {
                    damage = Some(e.to_string());
                    break;
                }
            };
            let channels = decoded.spec().channels().count().max(1);
            let file_rate = decoded.spec().rate();
            let (first_rate, _) = *source.get_or_insert((file_rate, channels));
            if file_rate != first_rate || file_rate == 0 {
                damage = Some("its sample rate changes on the way".into());
                break;
            }
            decoded.copy_to_vec_interleaved(&mut samples);
            let right = usize::from(channels > 1);
            frames.extend(
                samples
                    .chunks_exact(channels)
                    .map(|f| [f[0], f[right]].map(|x| if x.is_finite() { x } else { 0.0 })),
            );
            if frames.len() as u64 > u64::from(LONGEST_MINUTES * 60) * u64::from(file_rate) {
                return Err(ClipError::TooLong);
            }
        }
        let (sample_rate, channels) = match (source, damage) {
            (Some(source), _) if !frames.is_empty() => source,
            (_, Some(damage)) => return Err(ClipError::Damaged(damage)),
            _ => return Err(ClipError::Empty),
        };
        let info = ClipInfo {
            seconds: frames.len() as f64 / f64::from(sample_rate),
            channels,
            sample_rate,
            peak: frames.iter().flatten().fold(0.0, |m, x| m.max(x.abs())),
        };
        Ok(Self { frames: convert(&frames, sample_rate, rate), rate, info })
    }

    pub fn info(&self) -> &ClipInfo {
        &self.info
    }

    pub fn len(&self) -> usize {
        self.frames.len()
    }

    pub fn is_empty(&self) -> bool {
        self.frames.is_empty()
    }

    pub fn sample_rate(&self) -> u32 {
        self.rate
    }

    /// The sample at a simulated time, counted in frames since the clip
    /// started. Before the start and, unless it repeats, after the end, the
    /// clip is silent.
    pub fn frame(&self, index: i64, repeat: bool) -> InputFrame {
        let Ok(mut index) = usize::try_from(index) else {
            return [0.0; 2];
        };
        if repeat {
            index %= self.frames.len().max(1);
        }
        self.frames.get(index).copied().unwrap_or_default()
    }

    /// Lowest and highest value in each of `columns` equal parts, for drawing.
    pub fn overview(&self, columns: usize) -> Vec<[f32; 2]> {
        let (columns, length) = (columns.clamp(1, 8192), self.frames.len());
        (0..columns)
            .map(|column| {
                let start = column * length / columns;
                let end = ((column + 1) * length / columns).max(start + 1);
                self.frames[start..end.min(length)]
                    .iter()
                    .flatten()
                    .fold([0f32; 2], |[low, high], x| [low.min(*x), high.max(*x)])
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temporary(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("bench-audio-{}-{name}", std::process::id()))
    }

    fn write_wav(name: &str, rate: u32, channels: u16, frames: u32) -> PathBuf {
        let path = temporary(name);
        let spec = hound::WavSpec {
            channels,
            sample_rate: rate,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut writer = hound::WavWriter::create(&path, spec).unwrap();
        for n in 0..frames {
            for channel in 0..channels {
                let hz = 500.0 * f32::from(channel + 1);
                let x = 0.5 * (std::f32::consts::TAU * hz * n as f32 / rate as f32).sin();
                writer.write_sample((x * 32767.0) as i16).unwrap();
            }
        }
        writer.finalize().unwrap();
        path
    }

    #[test]
    fn reads_a_file_and_converts_its_rate() {
        let path = write_wav("stereo.wav", 44_100, 2, 44_100);
        let clip = Clip::open(&path, 48_000).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(clip.len(), 48_000);
        assert_eq!(clip.info().channels, 2);
        assert!((clip.info().seconds - 1.0).abs() < 1e-9);
        // A quarter period of 500 Hz is 24 samples at 48 kHz.
        assert!((clip.frame(24_024, false)[0] - 0.5).abs() < 0.005);
        assert!((clip.frame(24_012, false)[1] - 0.5).abs() < 0.005);
    }

    #[test]
    fn reading_depends_only_on_time() {
        let path = write_wav("mono.wav", 48_000, 1, 4800);
        let clip = Clip::open(&path, 48_000).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(clip.frame(-1, true), [0.0; 2]);
        assert_eq!(clip.frame(4800, false), [0.0; 2]);
        assert_eq!(clip.frame(4800 + 24, true), clip.frame(24, false));
        assert_eq!(clip.frame(24, false)[0], clip.frame(24, false)[1]);
        let overview = clip.overview(10);
        assert_eq!(overview.len(), 10);
        assert!(overview.iter().all(|[low, high]| *low < -0.49 && *high > 0.49));
        assert_eq!(clip.overview(8000).len(), 8000);
    }

    #[test]
    fn refuses_what_is_not_sound() {
        let path = temporary("text.wav");
        std::fs::write(&path, "not a recording").unwrap();
        let error = Clip::open(&path, 48_000).unwrap_err();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(error.code(), "file-unknown-format");
        let missing = Clip::open(Path::new("/nowhere/at/all.wav"), 48_000).unwrap_err();
        assert_eq!(missing.code(), "file-unreadable");
    }
}
