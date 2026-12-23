import type { ParamValue } from '@livebench/catalog';
import type { ScopeMeasurements } from '@livebench/protocol';
import { CHANNELS, type ChannelKey, COLUMNS_ACROSS, ROWS, type ScopeParams } from './params.ts';
import { ceil125, middle } from './scales.ts';

/**
 * Settings that give a steady, well-sized picture of whatever is connected, from measurements over
 * a long stretch of both channels. Null if neither channel has a signal.
 */
export function autoset(
  p: ScopeParams,
  measured: (ScopeMeasurements | null)[],
): Record<string, ParamValue> | null {
  const found = CHANNELS.flatMap((key, index) => {
    const m = measured[index];
    // Under 5 mV there is only noise, unless the probe divides by more.
    return m && Math.max(Math.abs(m.min), Math.abs(m.max)) > 5e-3 ? [{ key, m }] : [];
  });
  if (found.length === 0) return null;

  const changes: Record<string, ParamValue> = {
    ch1On: found.some(({ key }) => key === 'ch1'),
    ch2On: found.some(({ key }) => key === 'ch2'),
    triggerType: 'edge',
    triggerSlope: 'rising',
    triggerMode: 'auto',
    holdoff: 8e-9,
    timeOffset: 0,
    math: 'off',
  };
  // Two traces share the screen, one above the other.
  const rows = found.length === 1 ? ROWS - 2 : ROWS / 2 - 1;
  found.forEach(({ key, m }, index) => {
    const { probe } = p.channels[key];
    const centre = found.length === 1 ? 0 : index === 0 ? ROWS / 4 : -ROWS / 4;
    const swing = m.max - m.min;
    // A steady voltage has no height, so show its distance from zero instead.
    const steady = swing < 0.02 * Math.max(Math.abs(m.min), Math.abs(m.max));
    const low = steady ? Math.min(0, m.min) : m.min;
    const high = steady ? Math.max(0, m.max) : m.max;
    const scale = ceil125((high - low) / rows, 2e-3 * probe, 10 * probe);
    changes[`${key}VoltsPerDiv`] = scale;
    changes[`${key}Position`] = roundTo(centre - (low + high) / 2 / scale, 0.1);
    changes[`${key}Coupling`] = 'dc';
  });

  // The slower signal sets the pace, so that a full cycle of both is visible.
  const rhythmic = found.filter(({ m }) => m.period > 0);
  const slowest = rhythmic.sort((a, b) => b.m.period - a.m.period)[0];
  if (slowest) {
    const { key, m } = slowest;
    changes.secondsPerDiv = ceil125((2.5 * m.period) / COLUMNS_ACROSS, 2e-9, 100);
    changes.triggerSource = key satisfies ChannelKey;
    changes.triggerLevel = middle(m.base, m.top);
    return changes;
  }
  // It moves, but too slowly to show a rhythm yet. Then the trace scrolls along with it.
  const moving = found.find(({ m }) => m.max - m.min > 0.1 * Math.max(-m.min, m.max));
  if (moving) {
    changes.secondsPerDiv = SLOW_SECONDS_PER_DIV;
    changes.triggerSource = moving.key;
    changes.triggerLevel = middle(moving.m.min, moving.m.max);
  }
  return changes;
}

const SLOW_SECONDS_PER_DIV = 0.5;

const roundTo = (value: number, step: number) =>
  Number((Math.round(value / step) * step).toFixed(6));
