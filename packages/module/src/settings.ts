import { Observable, type Readable, useObservable } from '@livebench/ui';

/** A preference with its default. Declare it once and share the constant. */
export interface Setting<T> {
  /** Namespaced, for example 'audio.outputDevice'. */
  key: string;
  default: T;
  /** Guards against values written by another version. */
  accepts(value: unknown): value is T;
}

export const booleanSetting = (key: string, fallback: boolean): Setting<boolean> => ({
  key,
  default: fallback,
  accepts: (value) => typeof value === 'boolean',
});

export const choiceSetting = <const T extends string>(
  key: string,
  choices: readonly T[],
  fallback: NoInfer<T>,
): Setting<T> => ({
  key,
  default: fallback,
  accepts: (value): value is T => choices.includes(value as T),
});

/** User preferences, kept across restarts. */
export class SettingsStore {
  readonly #values = new Map<string, Observable<unknown>>();
  readonly #persist: (key: string, value: unknown) => void;

  constructor(initial: Record<string, unknown>, persist: (key: string, value: unknown) => void) {
    for (const [key, value] of Object.entries(initial)) {
      this.#values.set(key, new Observable(value));
    }
    this.#persist = persist;
  }

  watch<T>(setting: Setting<T>): Readable<T> {
    const source = this.#source(setting);
    return {
      subscribe: source.subscribe,
      get: () => {
        const value = source.get();
        return setting.accepts(value) ? value : setting.default;
      },
    };
  }

  get<T>(setting: Setting<T>): T {
    return this.watch(setting).get();
  }

  set<T>(setting: Setting<T>, value: T): void {
    this.#source(setting).set(value);
    this.#persist(setting.key, value);
  }

  #source(setting: Setting<unknown>): Observable<unknown> {
    let source = this.#values.get(setting.key);
    if (!source) {
      source = new Observable<unknown>(setting.default);
      this.#values.set(setting.key, source);
    }
    return source;
  }
}

export function useSetting<T>(
  settings: SettingsStore,
  setting: Setting<T>,
): [T, (value: T) => void] {
  return [useObservable(settings.watch(setting)), (value) => settings.set(setting, value)];
}
