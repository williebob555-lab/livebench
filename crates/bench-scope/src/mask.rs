//! Pass/fail testing: whether every sweep stays between two limits.

use crate::source::Source;
use crate::sweep::columns;
use serde::{Deserialize, Serialize};

/// Sweeps that follow each other faster are not all tested, as on real scopes.
const LEAST_SPACING: f64 = 0.5e-3;
/// Tests in one frame. What is left is caught up with in the next ones.
const MAX_TESTS: usize = 200;
/// Verdicts to keep, to go back in time with.
const MAX_VERDICTS: usize = 100_000;

/// The limits, as columns over a stretch of time around the trigger.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaskTest {
    pub channel: usize,
    /// Sweeps triggered before this simulated time do not count.
    pub since: f64,
    /// Seconds from the trigger.
    pub from: f64,
    pub to: f64,
    /// Volts per column. `None` where anything is allowed.
    pub low: Vec<Option<f32>>,
    pub high: Vec<Option<f32>>,
    /// Stops the scope at the first sweep that fails.
    pub stop_on_fail: bool,
}

impl MaskTest {
    fn is_broken_by(&self, source: &dyn Source, trigger: f64) -> bool {
        let seen = columns(source, trigger + self.from, trigger + self.to, self.low.len());
        let below = seen.min.iter().zip(&self.low).any(|(v, low)| low.is_some_and(|low| *v < low));
        below || seen.max.iter().zip(&self.high).any(|(v, high)| high.is_some_and(|high| *v > high))
    }
}

/// Sweeps tested and failed so far.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Tally {
    pub tested: u32,
    pub failed: u32,
}

struct Verdict {
    trigger: f64,
    /// When the sweep was finished.
    at: f64,
    /// Including this one.
    tally: Tally,
}

/// The verdicts on past sweeps, oldest first.
#[derive(Default)]
pub struct Tester {
    mask: Option<MaskTest>,
    verdicts: Vec<Verdict>,
}

impl Tester {
    pub fn set_mask(&mut self, mask: Option<MaskTest>) {
        if self.mask != mask {
            *self = Self { mask, verdicts: Vec::new() };
        }
    }

    /// Tests again, because the signal looks different now.
    pub fn restart(&mut self) {
        self.verdicts.clear();
    }

    pub fn discard_after(&mut self, t: f64) {
        self.verdicts.truncate(self.verdicts.partition_point(|v| v.at <= t));
    }

    /// Judges sweeps by their triggers, which come in order. A sweep is finished `after` seconds
    /// after its trigger.
    pub fn test(
        &mut self,
        channels: &[Option<&dyn Source>],
        triggers: impl Iterator<Item = f64>,
        after: f64,
        now: f64,
    ) {
        let Some(mask) = &self.mask else { return };
        let source = channels.get(mask.channel).copied().flatten();
        let Some((source, (start, end))) = source.and_then(|s| Some((s, s.range()?))) else {
            return;
        };
        let mut tests = 0;
        for trigger in triggers.skip_while(|&t| t < mask.since) {
            let last = self.verdicts.last();
            let tally = last.map_or(Tally::default(), |v| v.tally);
            let at = trigger + after.max(mask.to);
            let halted = mask.stop_on_fail && tally.failed > 0;
            if halted || at > now || trigger + mask.to > end || tests == MAX_TESTS {
                break;
            }
            let too_soon = last.is_some_and(|v| trigger < v.trigger + LEAST_SPACING);
            if too_soon || trigger + mask.from < start {
                continue;
            }
            tests += 1;
            let failed = tally.failed + u32::from(mask.is_broken_by(source, trigger));
            let tally = Tally { tested: tally.tested + 1, failed };
            self.verdicts.push(Verdict { trigger, at, tally });
        }
        if self.verdicts.len() > MAX_VERDICTS {
            // Each verdict knows the totals, so the oldest can go.
            self.verdicts.drain(..MAX_VERDICTS / 2);
        }
    }

    /// The trigger of the newest verdict, before which nothing is left to test.
    pub fn tested_to(&self) -> Option<f64> {
        self.verdicts.last().map(|v| v.trigger)
    }

    pub fn tally(&self, now: f64) -> Tally {
        let seen = self.verdicts.partition_point(|v| v.at <= now);
        seen.checked_sub(1).map_or(Tally::default(), |i| self.verdicts[i].tally)
    }

    /// When the first failure stopped the scope.
    pub fn stop(&self) -> Option<f64> {
        self.mask.as_ref().filter(|m| m.stop_on_fail)?;
        self.verdicts.get(self.verdicts.partition_point(|v| v.tally.failed == 0)).map(|v| v.at)
    }
}
