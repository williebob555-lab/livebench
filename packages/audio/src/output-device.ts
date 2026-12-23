import type { AudioLink } from '@livebench/module';

/** Chromium has this, but TypeScript does not know it yet. */
interface RoutedContext extends AudioContext {
  setSinkId(id: string): Promise<void>;
}

/** What the window plays by itself, on the speakers that the user chose for all of LiveBench. */
export class OutputDevice {
  readonly #audio: AudioLink;
  readonly #latency: AudioContextLatencyCategory;
  #context: RoutedContext | null = null;
  #device = '';

  constructor(audio: AudioLink, latency: AudioContextLatencyCategory) {
    this.#audio = audio;
    this.#latency = latency;
  }

  async open(): Promise<AudioContext> {
    this.#context ??= new AudioContext({ latencyHint: this.#latency }) as RoutedContext;
    const context = this.#context;
    await this.follow();
    if (context.state !== 'running') await context.resume();
    return context;
  }

  /** An open device costs power and can keep the computer awake. */
  close(): void {
    this.#context?.suspend();
  }

  /** Moves to the speakers that are chosen now. The browser knows them by other ids. */
  async follow(): Promise<void> {
    const context = this.#context;
    const wanted = this.#audio.settings.get().output.name ?? '';
    if (!context || wanted === this.#device) return;
    this.#device = wanted;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const match = devices.find(
      ({ kind, label }) => kind === 'audiooutput' && wanted !== '' && isSameDevice(label, wanted),
    );
    // Without a match, or if the device is gone, the system's default has to do.
    await context.setSinkId(match?.deviceId ?? '').catch(() => context.setSinkId(''));
  }
}

/** Chromium adds the ids of USB devices to their names. */
const isSameDevice = (label: string, name: string): boolean =>
  label === name || label.startsWith(`${name} (`);
