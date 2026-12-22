//! The real sound card, through cpal: WASAPI on Windows, the PulseAudio
//! protocol (which PipeWire serves) or plain ALSA on Linux.

use crate::backend::*;
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{
    BufferSize, DeviceType, ErrorKind, FromSample, InterfaceType, SampleFormat, SizedSample,
    StreamConfig, SupportedBufferSize, SupportedStreamConfig,
};
use std::time::Duration;

const OPEN_TIMEOUT: Duration = Duration::from_secs(5);
/// Frames converted at a time between the device's sample format and `f32`.
const SCRATCH_FRAMES: usize = 1024;

#[derive(Default)]
pub struct Hardware {
    host: Option<cpal::Host>,
}

impl Hardware {
    pub fn new() -> Self {
        Self::default()
    }

    fn host(&mut self) -> &cpal::Host {
        self.host.get_or_insert_with(best_host)
    }
}

/// Finds a device through a connection of its own. Streams of one connection
/// share a thread, and a busy microphone must not hold up the speaker.
fn find(id: &str, output: bool) -> Result<cpal::Device, AudioProblem> {
    let devices = best_host().devices().map_err(explain)?;
    devices
        .filter(|d| if output { d.supports_output() } else { d.supports_input() })
        .find(|d| d.id().is_ok_and(|found| found.to_string() == id))
        .ok_or_else(|| AudioProblem::new(ProblemCode::DeviceLost, "The device is not connected."))
}

#[cfg(target_os = "linux")]
fn best_host() -> cpal::Host {
    cpal::host_from_id(cpal::HostId::PulseAudio)
        .ok()
        .filter(|host| host.devices().is_ok())
        .unwrap_or_else(cpal::default_host)
}

#[cfg(not(target_os = "linux"))]
fn best_host() -> cpal::Host {
    cpal::default_host()
}

fn explain(error: cpal::Error) -> AudioProblem {
    let (code, text) = match error.kind() {
        ErrorKind::DeviceNotAvailable | ErrorKind::StreamInvalidated => {
            (ProblemCode::DeviceLost, "The device was disconnected.")
        }
        ErrorKind::DeviceBusy => (
            ProblemCode::DeviceBusy,
            "Another program is using the device exclusively. Close it, then try again.",
        ),
        ErrorKind::PermissionDenied => (ProblemCode::PermissionDenied, PERMISSION_HELP),
        ErrorKind::UnsupportedConfig | ErrorKind::UnsupportedOperation => (
            ProblemCode::Unsupported,
            "The device does not accept any format that can be used here.",
        ),
        ErrorKind::HostUnavailable => {
            (ProblemCode::AudioServiceMissing, "The system's audio service is not running.")
        }
        _ => return AudioProblem::new(ProblemCode::Other, format!("The device reported: {error}")),
    };
    AudioProblem::new(code, text)
}

#[cfg(target_os = "windows")]
const PERMISSION_HELP: &str = "Windows is blocking the microphone. Allow it in Settings, under Privacy & security, Microphone, \"Let desktop apps access your microphone\".";
#[cfg(not(target_os = "windows"))]
const PERMISSION_HELP: &str = "The system does not allow access to this device.";

/// Whether an error callback means that the stream is over.
fn ends_stream(kind: ErrorKind) -> bool {
    !matches!(kind, ErrorKind::Xrun | ErrorKind::RealtimeDenied | ErrorKind::DeviceChanged)
}

fn kind_of(description: &cpal::DeviceDescription, output: bool) -> DeviceKind {
    match description.device_type() {
        DeviceType::Headphones | DeviceType::Earpiece | DeviceType::HearingAid => {
            return DeviceKind::Headphones;
        }
        DeviceType::Headset | DeviceType::Handset => return DeviceKind::Headset,
        DeviceType::Microphone => return DeviceKind::Microphone,
        _ => {}
    }
    // Drivers often report nothing, or "speaker" for every output. Names are
    // the better source then.
    let name = description.name().to_lowercase();
    let has = |words: &[&str]| words.iter().any(|w| name.contains(w));
    if has(&["headset", "hands-free"]) {
        DeviceKind::Headset
    } else if has(&["headphone", "earphone", "earbud", "airpods"]) {
        DeviceKind::Headphones
    } else if matches!(
        description.interface_type(),
        InterfaceType::Hdmi | InterfaceType::DisplayPort | InterfaceType::Spdif
    ) || has(&["hdmi", "displayport", "s/pdif", "spdif", "digital output"])
    {
        DeviceKind::Digital
    } else if description.interface_type() == InterfaceType::Line
        || has(&["line in", "line out", "line-in"])
    {
        DeviceKind::Line
    } else if output && (description.device_type() == DeviceType::Speaker || has(&["speaker"])) {
        DeviceKind::Speakers
    } else if !output && has(&["mic"]) {
        DeviceKind::Microphone
    } else {
        DeviceKind::Unknown
    }
}

/// ALSA lists dozens of converters and pseudo devices next to real ones. One,
/// `null`, takes samples without end and would make time run wild.
fn is_real_alsa(name: &str) -> bool {
    let kind = name.split(':').next().unwrap_or_default();
    matches!(kind, "default" | "pipewire" | "pulse" | "sysdefault" | "front" | "hdmi" | "iec958")
}

fn describe(device: &cpal::Device, output: bool, default: Option<&str>) -> Option<DeviceInfo> {
    let id = device.id().ok()?.to_string();
    // A monitor records what the computer plays, our own output included.
    if !output && id.ends_with(".monitor") {
        return None;
    }
    if id.strip_prefix("alsa:").is_some_and(|name| !is_real_alsa(name)) {
        return None;
    }
    let config =
        if output { device.default_output_config() } else { device.default_input_config() }.ok()?;
    let description = device.description().ok()?;
    Some(DeviceInfo {
        is_default: default == Some(id.as_str()),
        id,
        name: description.name().to_owned(),
        kind: kind_of(&description, output),
        channels: config.channels(),
        sample_rate: config.sample_rate(),
    })
}

/// Configurations to try: a short buffer first, then the device's own choice.
fn attempts(supported: &SupportedStreamConfig, buffer_seconds: f32) -> Vec<StreamConfig> {
    let own = supported.config();
    let mut list = Vec::with_capacity(2);
    if let SupportedBufferSize::Range { min, max } = *supported.buffer_size() {
        let frames = (buffer_seconds * own.sample_rate as f32) as u32;
        let mut short = own;
        short.buffer_size = BufferSize::Fixed(frames.clamp(min.max(1), max.max(1)));
        list.push(short);
    }
    list.push(own);
    list
}

macro_rules! with_sample_type {
    ($format:expr, $T:ident => $build:expr) => {
        match $format {
            SampleFormat::F32 => {
                type $T = f32;
                $build
            }
            SampleFormat::F64 => {
                type $T = f64;
                $build
            }
            SampleFormat::I8 => {
                type $T = i8;
                $build
            }
            SampleFormat::I16 => {
                type $T = i16;
                $build
            }
            SampleFormat::I24 => {
                type $T = cpal::I24;
                $build
            }
            SampleFormat::I32 => {
                type $T = i32;
                $build
            }
            SampleFormat::U8 => {
                type $T = u8;
                $build
            }
            SampleFormat::U16 => {
                type $T = u16;
                $build
            }
            SampleFormat::U32 => {
                type $T = u32;
                $build
            }
            _ => Err(ErrorKind::UnsupportedConfig.into()),
        }
    };
}

fn on_error(mut failed: OnFailure) -> impl FnMut(cpal::Error) + Send + 'static {
    move |error| {
        if ends_stream(error.kind()) {
            failed(explain(error));
        }
    }
}

fn build_output<T: SizedSample + FromSample<f32>>(
    device: &cpal::Device,
    config: StreamConfig,
    mut callback: OutputCallback,
    failed: OnFailure,
) -> Result<cpal::Stream, cpal::Error> {
    let channels = usize::from(config.channels).max(1);
    let mut scratch = vec![0f32; SCRATCH_FRAMES * channels];
    device.build_output_stream::<T, _, _>(
        config,
        move |data, _| {
            for part in data.chunks_mut(SCRATCH_FRAMES * channels) {
                let mixed = &mut scratch[..part.len()];
                callback(mixed);
                for (out, x) in part.iter_mut().zip(mixed) {
                    *out = <T as FromSample<f32>>::from_sample_(*x);
                }
            }
        },
        on_error(failed),
        Some(OPEN_TIMEOUT),
    )
}

fn build_input<T: SizedSample>(
    device: &cpal::Device,
    config: StreamConfig,
    mut callback: InputCallback,
    failed: OnFailure,
) -> Result<cpal::Stream, cpal::Error>
where
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels).max(1);
    let mut scratch = vec![0f32; SCRATCH_FRAMES * channels];
    device.build_input_stream::<T, _, _>(
        config,
        move |data, _| {
            for part in data.chunks(SCRATCH_FRAMES * channels) {
                let heard = &mut scratch[..part.len()];
                for (x, sample) in heard.iter_mut().zip(part) {
                    *x = <f32 as FromSample<T>>::from_sample_(*sample);
                }
                callback(heard);
            }
        },
        on_error(failed),
        Some(OPEN_TIMEOUT),
    )
}

/// Tries each configuration until one starts.
fn open(
    supported: &SupportedStreamConfig,
    buffer_seconds: f32,
    mut build: impl FnMut(StreamConfig, StreamFormat) -> Option<Result<cpal::Stream, cpal::Error>>,
) -> Result<OpenStream, AudioProblem> {
    let mut problem = AudioProblem::new(ProblemCode::Other, "The device could not be started.");
    for config in attempts(supported, buffer_seconds) {
        let format = StreamFormat {
            sample_rate: config.sample_rate,
            channels: usize::from(config.channels),
        };
        let Some(built) = build(config, format) else {
            break;
        };
        match built.and_then(|stream| stream.play().map(|()| stream)) {
            Ok(stream) => {
                return Ok(OpenStream { format, guard: Box::new(stream) });
            }
            Err(error) => problem = explain(error),
        }
    }
    Err(problem)
}

impl Backend for Hardware {
    fn devices(&mut self) -> Result<Devices, AudioProblem> {
        // After a fallback, return to the sound server as soon as it is back.
        #[cfg(target_os = "linux")]
        if self.host.as_ref().is_some_and(|h| h.id() == cpal::HostId::Alsa) {
            self.host = None;
        }
        let host = self.host();
        let id = |device: Option<cpal::Device>| Some(device?.id().ok()?.to_string());
        let default_output = id(host.default_output_device());
        let default_input = id(host.default_input_device());
        let all: Vec<_> = match host.devices() {
            Ok(devices) => devices.collect(),
            Err(error) => {
                // The audio service may have restarted. Connect again next time.
                self.host = None;
                return Err(explain(error));
            }
        };
        Ok(Devices {
            outputs: all
                .iter()
                .filter_map(|d| describe(d, true, default_output.as_deref()))
                .collect(),
            inputs: all
                .iter()
                .filter_map(|d| describe(d, false, default_input.as_deref()))
                .collect(),
        })
    }

    fn open_output(
        &mut self,
        id: &str,
        buffer_seconds: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<OutputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        let device = find(id, true)?;
        let supported = device.default_output_config().map_err(explain)?;
        open(&supported, buffer_seconds, |config, format| {
            let callback = callback(format)?;
            Some(with_sample_type!(supported.sample_format(), T =>
                build_output::<T>(&device, config, callback, failed())))
        })
    }

    fn open_input(
        &mut self,
        id: &str,
        buffer_seconds: f32,
        callback: &mut dyn FnMut(StreamFormat) -> Option<InputCallback>,
        failed: &dyn Fn() -> OnFailure,
    ) -> Result<OpenStream, AudioProblem> {
        let device = find(id, false)?;
        let supported = device.default_input_config().map_err(explain)?;
        open(&supported, buffer_seconds, |config, format| {
            let callback = callback(format)?;
            Some(with_sample_type!(supported.sample_format(), T =>
                build_input::<T>(&device, config, callback, failed())))
        })
    }
}
