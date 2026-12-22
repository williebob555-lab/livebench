import {
  type AudioCommands,
  type AudioLevels,
  type AudioSettings,
  type AudioStatus,
  type CoreArgs,
  DEFAULT_AUDIO_SETTINGS,
  SAFETY_LIMITS,
  SILENT_DB,
} from '@livebench/protocol';
import { Observable, type Readable } from '@livebench/ui';
import type { CoreClient } from './core-client.ts';
import type { Setting, SettingsStore } from './settings.ts';

/** Devices, volume and protection. They belong to the computer, not to a circuit. */
export const audioSetting: Setting<AudioSettings> = {
  key: 'audio',
  default: DEFAULT_AUDIO_SETTINGS,
  accepts: isAudioSettings,
};

type AudioAction = Exclude<keyof AudioCommands, 'audio.status' | 'audio.levels' | 'audio.clip'>;

const STATUS_INTERVAL = 400;
const LEVEL_INTERVAL = 33;

/** The window's view of the sound devices. Every part of the app that shows sound reads this. */
export class AudioLink {
  /** Null until the core has answered, and while it restarts. */
  readonly status = new Observable<AudioStatus | null>(null);
  /**
   * Levels about 30 times a second, fetched only while somebody listens. Reading the core's meters
   * resets them, so nothing else may request 'audio.levels'.
   */
  readonly levels: Readable<AudioLevels | null>;

  readonly #core: CoreClient;
  readonly #settings: SettingsStore;
  readonly #levels = new Observable<AudioLevels | null>(null);
  #levelListeners = 0;
  #levelTimer: ReturnType<typeof setTimeout> | undefined;
  #monitors = 0;

  constructor(core: CoreClient, settings: SettingsStore) {
    this.#core = core;
    this.#settings = settings;
    this.levels = {
      get: this.#levels.get,
      subscribe: (listener) => {
        const stop = this.#levels.subscribe(listener);
        this.#levelListeners++;
        if (this.#levelListeners === 1) this.#pollLevels();
        return () => {
          stop();
          this.#levelListeners--;
          if (this.#levelListeners > 0) return;
          clearTimeout(this.#levelTimer);
          this.#levels.set(null);
        };
      },
    };
  }

  get settings(): Readable<AudioSettings> {
    return this.#settings.watch(audioSetting);
  }

  change(patch: Partial<AudioSettings>): void {
    this.#settings.set(audioSetting, { ...this.settings.get(), ...patch });
  }

  start(): void {
    this.settings.subscribe(() => this.#configure());
    this.#core.status.subscribe(() => this.#onCore());
    this.#onCore();
    setInterval(() => this.refresh(), STATUS_INTERVAL);
  }

  /** Fetches the status now, to show the effect of an action without delay. */
  readonly refresh = async (): Promise<void> => {
    if (this.#core.status.get() !== 'ready') return;
    try {
      const next = await this.#core.request('audio.status', {});
      if (next.revision !== this.status.get()?.revision) this.status.set(next);
    } catch {
      this.status.set(null);
    }
  };

  readonly playTestSound = (): Promise<void> => this.#send('audio.testSound', {});
  readonly resume = (): Promise<void> => this.#send('audio.resume', {});
  readonly findDevices = (): Promise<void> => this.#send('audio.refresh', {});

  /** Keeps the microphone open to show its level. Call the returned function to let go. */
  monitorInput(): () => void {
    this.#monitors++;
    if (this.#monitors === 1) this.#send('audio.monitorInput', { on: true });
    return () => {
      this.#monitors--;
      if (this.#monitors === 0) this.#send('audio.monitorInput', { on: false });
    };
  }

  /** A restarted core knows nothing, so it is told everything again. */
  #onCore(): void {
    if (this.#core.status.get() !== 'ready') {
      this.status.set(null);
      this.#levels.set(null);
      return;
    }
    this.#configure();
    if (this.#monitors > 0) this.#send('audio.monitorInput', { on: true });
    this.refresh();
  }

  #configure(): void {
    this.#send('audio.configure', this.settings.get());
  }

  async #send<C extends AudioAction>(command: C, args: CoreArgs<C>): Promise<void> {
    // If the core stops now, the shell says so, and `#onCore` repeats what still matters.
    await this.#core.request(command, args).catch(() => undefined);
    await this.refresh();
  }

  async #pollLevels(): Promise<void> {
    const started = performance.now();
    // A window that is minimised has nothing to animate.
    if (this.#core.status.get() === 'ready' && !document.hidden) {
      const levels = await this.#core.request('audio.levels', {}).catch(() => null);
      if (this.#levelListeners > 0) this.#levels.set(levels);
    }
    if (this.#levelListeners === 0) return;
    clearTimeout(this.#levelTimer);
    const elapsed = performance.now() - started;
    this.#levelTimer = setTimeout(() => this.#pollLevels(), Math.max(0, LEVEL_INTERVAL - elapsed));
  }
}

function isAudioSettings(value: unknown): value is AudioSettings {
  const settings = value as AudioSettings | null;
  const isChoice = (choice: unknown) => typeof choice === 'object' && choice !== null;
  return (
    typeof settings === 'object' &&
    settings !== null &&
    isChoice(settings.output) &&
    isChoice(settings.input) &&
    settings.volumeDb >= SILENT_DB &&
    settings.volumeDb <= 0 &&
    typeof settings.muted === 'boolean' &&
    Object.hasOwn(SAFETY_LIMITS, settings.safety) &&
    ['low', 'balanced', 'safe'].includes(settings.latency) &&
    typeof settings.inputAllowed === 'boolean' &&
    Number.isFinite(settings.inputGainDb)
  );
}
