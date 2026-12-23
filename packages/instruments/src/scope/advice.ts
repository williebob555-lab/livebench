import type { ParamValue, ScopeLimits } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';
import { formatQuantity } from '@livebench/ui';
import type { RunState } from '../shared/run-state.ts';
import { type BusParams, busChannels, hasClock, usesBus } from './bus.ts';
import {
  CHANNELS,
  COLUMNS_ACROSS,
  channelIndex,
  memoryDepth,
  ROWS,
  type ScopeParams,
  sampleRate,
  triggerLevels,
  usesTwoLevels,
} from './params.ts';
import { middle } from './scales.ts';

export interface Advice {
  tone: 'fine' | 'hint' | 'problem';
  text: string;
  /** A change that would help. */
  fix?: { label: string; changes: Record<string, ParamValue> };
}

const volts = (value: number) => formatQuantity(value, 'V');
const screenTime = (p: ScopeParams) => formatQuantity(COLUMNS_ACROSS * p.secondsPerDiv, 's');

/** Says in words what the scope is doing and, if the picture misleads, why and what to do. */
export function advise(
  p: ScopeParams,
  limits: ScopeLimits,
  run: RunState,
  screen: ScopeScreen | null,
): Advice {
  if (!screen) return { tone: 'fine', text: 'Waiting for the simulation.' };

  for (const key of CHANNELS) {
    const { on, probe, probeSwitch } = p.channels[key];
    if ((!on && key !== p.triggerSource) || probe === probeSwitch) continue;
    const factor = probe / probeSwitch;
    const wrong = factor > 1 ? `${factor} times too high` : `${1 / factor} times too low`;
    return {
      tone: 'problem',
      text: `The ${key.toUpperCase()} probe is switched to ${probeSwitch}X but the scope is set to ${probe}X, so its voltages read ${wrong}.`,
      fix: { label: `Set to ${probeSwitch}X`, changes: { [`${key}Probe`]: String(probeSwitch) } },
    };
  }

  for (const key of CHANNELS) {
    const { on, voltsPerDiv, position } = p.channels[key];
    const m = screen.measurements[channelIndex(key)];
    if (!on || !m) continue;
    const top = m.max / voltsPerDiv + position;
    const bottom = m.min / voltsPerDiv + position;
    if (bottom > ROWS / 2 || top < -ROWS / 2) {
      return {
        tone: 'hint',
        text: `${key.toUpperCase()} is ${bottom > 0 ? 'above' : 'below'} the screen: it is between ${volts(m.min)} and ${volts(m.max)}.`,
        fix: { label: 'Bring it into view', changes: centred(key, m.min, m.max, voltsPerDiv) },
      };
    }
  }

  const quiet = onlyNoise(p, limits, screen);
  if (quiet) return quiet;
  const missed = tooFewSamples(p, limits, screen);
  if (missed) return missed;

  const misread = usesBus(p) ? adviseBus(p, screen) : null;
  if (misread) return misread;
  if (screen.status !== 'stopped') {
    if (p.triggerType === 'pattern') return advisePattern(p, screen);
    if (p.triggerType === 'serial') {
      return screen.status === 'triggered'
        ? { tone: 'fine', text: 'The middle of the screen is the moment that Decode found it.' }
        : { tone: 'fine', text: 'Waiting for it to appear on the line that Decode reads.' };
    }
  }

  const name = p.triggerSource.toUpperCase();
  const m = screen.measurements[channelIndex(p.triggerSource)];
  if (screen.status === 'stopped') {
    return run.armedAt !== null && run.stoppedAt === null
      ? { tone: 'fine', text: 'Caught one event. Press Single for the next, or Run to continue.' }
      : { tone: 'fine', text: 'Stopped. The simulation may still be running.' };
  }
  if (screen.status === 'triggered') {
    const at = usesTwoLevels(p.triggerType)
      ? `${volts(p.triggerLowerLevel)} and ${volts(p.triggerLevel)}`
      : volts(p.triggerLevel);
    return {
      tone: 'fine',
      text:
        p.triggerType === 'edge'
          ? `Each drawing starts where ${name} ${SLOPE_WORDS[p.triggerSlope]} ${at}, so the wave stands still.`
          : `Triggered on ${name}.`,
    };
  }

  if (m && !usesTwoLevels(p.triggerType)) {
    const swing = m.max - m.min;
    const level = middle(m.min, m.max);
    if (swing < 0.2 * p.channels[p.triggerSource].voltsPerDiv) {
      return {
        tone: 'hint',
        text: `${name} stays at ${volts(m.mean)} for all of the ${screenTime(p)} on the screen, so there is nothing to trigger on. A slow signal needs more time per division.`,
      };
    }
    if (p.triggerLevel >= m.max || p.triggerLevel <= m.min) {
      return {
        tone: 'hint',
        text: `${name} stays between ${volts(m.min)} and ${volts(m.max)} and never crosses the trigger level of ${volts(p.triggerLevel)}, so the trace cannot stand still.`,
        fix: { label: `Set level to ${volts(level)}`, changes: { triggerLevel: level } },
      };
    }
  }
  if (screen.status === 'roll') {
    return {
      tone: 'fine',
      text: 'Slow time base: the trace scrolls while it waits for a trigger.',
    };
  }
  return {
    tone: 'fine',
    text:
      screen.status === 'armed'
        ? `Waiting for a trigger on ${name}.`
        : `No trigger on ${name} yet. Auto mode draws anyway.`,
  };
}

/** Says why a bus cannot be read, if so. */
function adviseBus(p: ScopeParams, screen: ScopeScreen): Advice | null {
  for (const key of busChannels(p)) {
    const m = screen.measurements[channelIndex(key)];
    const { logicLevel } = p.channels[key];
    if (!m || m.max - m.min < 0.1 || (m.min < logicLevel && m.max > logicLevel)) continue;
    const better = middle(m.min, m.max);
    return {
      tone: 'hint',
      text: `${key.toUpperCase()} stays between ${volts(m.min)} and ${volts(m.max)}. Its logic level is ${volts(logicLevel)}, so it always counts as ${m.min >= logicLevel ? 'high' : 'low'} and there is nothing to read.`,
      fix: { label: `Set level to ${volts(better)}`, changes: { [`${key}LogicLevel`]: better } },
    };
  }
  return adviseBaud(p, screen);
}

/** Says so when the bytes on a line without a clock make no sense. */
export function adviseBaud(p: BusParams, screen: ScopeScreen): Advice | null {
  const bytes = screen.symbols.filter(({ kind }) => kind === 'data' || kind === 'error');
  const broken = bytes.filter(({ fault }) => fault === 'framing' || fault === 'stuffing');
  if (hasClock(p.decodeProtocol) || broken.length < 2 || broken.length < bytes.length / 3) {
    return null;
  }
  return {
    tone: 'problem',
    text: `Many values do not end as they should, so the baud rate of ${formatQuantity(p.decodeBaud, 'Bd', 4)} is probably not the one the sender uses. The shortest pulse is usually one bit, and the baud rate is 1 divided by its time.`,
  };
}

function advisePattern(p: ScopeParams, screen: ScopeScreen): Advice {
  const wanted = triggerLevels(p).map((level) => {
    const m = screen.measurements[channelIndex(level.channel)];
    const high = p.channels[level.channel].pattern === 'high';
    const name = level.channel.toUpperCase();
    return {
      ...level,
      text: `${name} is ${high ? 'above' : 'below'} ${volts(level.volts)}`,
      // Whether the whole signal is on the wrong side.
      never: m && (high ? m.max <= level.volts : m.min >= level.volts) ? m : null,
      name,
    };
  });
  if (wanted.length === 0) {
    return {
      tone: 'hint',
      text: 'CH1 and CH2 are both set to X, which means they do not matter, so there is nothing to wait for. Set one to H or L in the Trigger menu.',
    };
  }
  const pattern = wanted.map(({ text }) => text).join(' and ');
  if (screen.status === 'triggered') {
    return { tone: 'fine', text: `Each drawing starts at the moment that ${pattern}.` };
  }
  for (const { name, id, volts: level, never } of wanted) {
    // Halfway up a steady voltage is no use as a level.
    if (!never || never.max - never.min < 1e-3) continue;
    const better = middle(never.min, never.max);
    return {
      tone: 'hint',
      text: `${name} stays between ${volts(never.min)} and ${volts(never.max)}, so it never gets past its level of ${volts(level)}.`,
      fix: { label: `Set level to ${volts(better)}`, changes: { [id]: better } },
    };
  }
  return { tone: 'fine', text: `Waiting for the moment that ${pattern}.` };
}

/** From the lowest to the highest value that noise reaches on a screen, in multiples of its RMS. */
const NOISE_SPAN = 10;

/** The scope triggers on its own noise too, but that is not a signal worth explaining. */
function onlyNoise(p: ScopeParams, limits: ScopeLimits, screen: ScopeScreen): Advice | null {
  const m = screen.measurements[channelIndex(p.triggerSource)];
  const { probe } = p.channels[p.triggerSource];
  if (p.triggerType === 'pattern' || p.triggerType === 'serial') return null;
  if (!m || screen.status === 'stopped' || !(m.max - m.min < NOISE_SPAN * limits.noise * probe)) {
    return null;
  }
  return {
    tone: 'hint',
    text: `${p.triggerSource.toUpperCase()} stays at ${volts(m.mean)} for all of the ${screenTime(p)} on the screen. The fuzz on the trace is this scope's own noise.`,
  };
}

const MEMORY_STEPS = [4e3, 40e3, 400e3, 4e6];
/** With fewer samples in a cycle, its shape can no longer be recognized. */
const SAMPLES_PER_CYCLE = 5;

/** A signal that is faster than the samples shows up as a wave that is not there. */
function tooFewSamples(p: ScopeParams, limits: ScopeLimits, screen: ScopeScreen): Advice | null {
  if (p.acquireMode === 'peak' || p.triggerType !== 'edge' || p.triggerSlope === 'either')
    return null;
  const rate = sampleRate(p, limits);
  const needed = SAMPLES_PER_CYCLE * screen.triggerRate;
  if (!(needed > rate)) return null;
  const factor = memoryDepth(p, limits) / rate;
  const depth = MEMORY_STEPS.find((step) => step <= limits.memory && step / factor >= needed);
  const name = p.triggerSource.toUpperCase();
  const signal = formatQuantity(screen.triggerRate, 'Hz');
  return {
    tone: 'problem',
    text: `${name} repeats at ${signal}, but the scope takes only ${formatQuantity(rate, 'Sa/s')}. It skips over the wave, so the trace shows a false shape. A faster time base shows it.`,
    ...(depth
      ? { fix: { label: 'Use more memory', changes: { memoryDepth: String(depth) } } }
      : limits.acquireModes.includes('peak')
        ? { fix: { label: 'Use Peak', changes: { acquireMode: 'peak' } } }
        : {}),
  };
}

const SLOPE_WORDS = { rising: 'rises through', falling: 'falls through', either: 'crosses' };

function centred(key: string, min: number, max: number, scale: number): Record<string, ParamValue> {
  const position = -(min + max) / 2 / scale;
  // Beyond the knob's range, a larger scale is needed as well.
  const factor = Math.max(1, Math.abs(position) / 4);
  let larger = scale;
  while (larger < scale * factor) larger *= 10;
  const place = Number((-(min + max) / 2 / larger).toFixed(1));
  return { [`${key}Position`]: place, [`${key}VoltsPerDiv`]: larger };
}
