//! Finding lines and fields in a composite video signal by the lengths and spacing of its sync
//! pulses.

use serde::{Deserialize, Serialize};

/// Sync pulses that last longer than this belong to the vertical sync. Those that start a line last
/// 4.7 us, and those of the vertical sync 27 us.
const BROAD: f64 = 12e-6;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VideoStandard {
    Ntsc,
    Pal,
}

impl VideoStandard {
    fn lines(self) -> u16 {
        match self {
            Self::Ntsc => 525,
            Self::Pal => 625,
        }
    }

    fn line_time(self) -> f64 {
        match self {
            Self::Ntsc => 1.001 / 15_750.0,
            Self::Pal => 64e-6,
        }
    }

    /// The line in which the vertical sync of the first field starts, and that of the second.
    fn sync_lines(self) -> (u16, u16) {
        match self {
            Self::Ntsc => (4, 266),
            Self::Pal => (1, 313),
        }
    }
}

/// What to trigger on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "at")]
pub enum VideoPoint {
    AnyLine,
    /// Counted through both fields, from 1.
    Line {
        number: u16,
    },
    AnyField,
    /// The field whose sync starts together with a line, which has the odd lines in NTSC.
    FirstField,
    SecondField,
}

/// Follows the sync pulses.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VideoSync {
    standard: VideoStandard,
    point: VideoPoint,
    /// When the sync pulse that is still going on started.
    pulse: Option<f64>,
    line_start: Option<f64>,
    /// Unknown until the first vertical sync.
    line: Option<u16>,
    in_vertical: bool,
}

impl VideoSync {
    pub fn new(standard: VideoStandard, point: VideoPoint) -> Self {
        Self { standard, point, pulse: None, line_start: None, line: None, in_vertical: false }
    }

    /// The signal entered the sync level at `t`.
    pub fn enter(&mut self, t: f64, mut event: impl FnMut(f64)) {
        self.pulse = Some(t);
        // Around the vertical sync, there are pulses in the middle of lines too.
        let least = 0.75 * self.standard.line_time();
        if self.line_start.is_some_and(|start| t - start < least) {
            return;
        }
        self.line_start = Some(t);
        self.line = self.line.map(|line| line % self.standard.lines() + 1);
        let wanted = match self.point {
            VideoPoint::AnyLine => true,
            VideoPoint::Line { number } => self.line == Some(number),
            _ => false,
        };
        if wanted {
            event(t);
        }
    }

    /// The signal was at the sync level until `t`, and left it there if `leaves`.
    pub fn stay(&mut self, t: f64, leaves: bool, mut event: impl FnMut(f64)) {
        let Some(start) = self.pulse else { return };
        if t - start >= BROAD && !self.in_vertical {
            self.in_vertical = true;
            let first = self.line_start == Some(start);
            let (a, b) = self.standard.sync_lines();
            self.line = Some(if first { a } else { b });
            let wanted = match self.point {
                VideoPoint::AnyField => true,
                VideoPoint::FirstField => first,
                VideoPoint::SecondField => !first,
                _ => false,
            };
            if wanted {
                event(start + BROAD);
            }
        }
        if leaves {
            self.in_vertical &= t - start >= BROAD;
            self.pulse = None;
        }
    }
}
