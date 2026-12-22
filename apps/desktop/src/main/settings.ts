import { JsonFile } from './json-file.ts';

type Values = Record<string, unknown>;

const isValues = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Preferences, stored as one flat JSON object. Meaning and defaults belong to the renderer. */
export class Settings {
  readonly #file: JsonFile<Values>;
  #values: Values = {};

  constructor(path: string) {
    this.#file = new JsonFile(path, isValues);
  }

  async load(): Promise<void> {
    this.#values = (await this.#file.read()) ?? {};
  }

  all(): Values {
    return { ...this.#values };
  }

  get(key: string): unknown {
    return this.#values[key];
  }

  set(key: string, value: unknown): void {
    this.#values = { ...this.#values, [key]: value };
    this.#file.write(this.#values).catch((error) => console.error('Settings not saved', error));
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }
}
