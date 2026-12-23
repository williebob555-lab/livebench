import type { AudioLink, SettingsStore } from '@livebench/module';
import type { AudioStatus } from '@livebench/protocol';
import { OutputDevice } from '../output-device.ts';
import type { Happening } from './moments.ts';
import { render, type Version } from './recipes.ts';
import { benchChoices, benchSoundsOn, benchVolume, choiceOf } from './settings.ts';
import { randomFrom, SAMPLE_RATE } from './synth.ts';

/** Each sound exists this many times, a little different, so that repeating it does not tire. */
const VARIANTS = 6;
/** The same sound again within this time is one event. */
const SHORTEST_GAP = 0.05;
/** Repeated sooner than this, it gets softer. */
const REPEAT_WITHIN = 1.2;
const SOFTER_DB = 2.5;
const SOFTEST_DB = 10;
/** An open sound device costs power and can keep the computer awake. */
const CLOSE_AFTER = 20_000;

/** Plays the sounds of the bench on the same device as circuits, but apart from them. */
export class BenchPlayer {
  readonly #settings: SettingsStore;
  readonly #audio: AudioLink;
  readonly #output: OutputDevice;
  readonly #variants = new Map<string, AudioBuffer[]>();
  readonly #recent = new Map<string, { at: number; repeats: number; variant: number }>();
  #idle: ReturnType<typeof setTimeout> | undefined;

  constructor(settings: SettingsStore, audio: AudioLink) {
    this.#settings = settings;
    this.#audio = audio;
    this.#output = new OutputDevice(audio, 'interactive');
  }

  /** Several things at once are heard shortly after one another. */
  happen(happenings: Happening[]): void {
    if (happenings.length === 0 || !this.#settings.get(benchSoundsOn)) return;
    if (this.#audio.settings.get().muted || microphoneHears(this.#audio.status.get())) return;
    const choices = this.#settings.get(benchChoices);
    for (const [index, happening] of happenings.entries()) {
      const version = choiceOf(choices, happening.moment);
      if (version !== 'off') this.#play(happening, version, index * 0.075, true);
    }
  }

  /** Plays a sound because the user wants to hear it, whatever is switched off. */
  audition(happening: Happening, version: Version, delay = 0): void {
    this.#play(happening, version, delay, false);
  }

  async #play(happening: Happening, version: Version, delay: number, restrained: boolean) {
    const { moment, detail = {} } = happening;
    const key = [moment, version, detail.weight, detail.way].join(' ');
    const now = performance.now() / 1000;
    const recent = this.#recent.get(key) ?? { at: -1e9, repeats: 0, variant: 0 };
    const since = now - recent.at;
    if (restrained && since < SHORTEST_GAP) return;
    const repeats = restrained && since < REPEAT_WITHIN ? recent.repeats + 1 : 0;
    // Any other variant than the last one.
    const step = 1 + Math.floor(Math.random() * (VARIANTS - 1));
    const variant = (recent.variant + step) % VARIANTS;
    this.#recent.set(key, { at: now, repeats, variant });

    const context = await this.#output.open();
    const buffer = this.#sounds(context, key, happening, version)[variant];
    // A late sound belongs to nothing any more.
    if (!buffer || performance.now() / 1000 - now > 0.4) return;
    const level = this.#settings.get(benchVolume) - Math.min(SOFTEST_DB, repeats * SOFTER_DB);
    const gain = new GainNode(context, { gain: 10 ** (level / 20) });
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(gain).connect(context.destination);
    source.start(context.currentTime + delay);
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => this.#output.close(), CLOSE_AFTER);
  }

  #sounds(context: AudioContext, key: string, { moment, detail }: Happening, version: Version) {
    let variants = this.#variants.get(key);
    if (!variants) {
      variants = Array.from({ length: VARIANTS }, (_, seed) => {
        const samples = render(moment, version, randomFrom(seed + 1), detail);
        const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
        buffer.getChannelData(0).set(samples);
        return buffer;
      });
      this.#variants.set(key, variants);
    }
    return variants;
  }
}

/** Sounds of the bench must not get into the circuit through the air. */
export function microphoneHears(status: AudioStatus | null): boolean {
  if (status?.input.state !== 'running') return false;
  const output = status.output.device ?? status.devices.outputs.find(({ isDefault }) => isDefault);
  return output?.kind !== 'headphones' && output?.kind !== 'headset';
}
