import type { Readable } from '@livebench/ui';
import type { Setting, SettingsStore } from './settings.ts';

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type Corner = (typeof CORNERS)[number];

/** A card that stays where it is on the screen while the bench moves under it. */
export interface Pin {
  /** The id of a `PinContribution`, or `toolPin` of an instrument. */
  id: string;
  corner: Corner;
  /** In pixels. Missing until the user has resized it. */
  width?: number;
  /** For an instrument: its whole front panel to operate, and not just its display to read. */
  whole?: boolean;
}

/** The pin that shows the display of an instrument on the bench. */
export const toolPin = (partId: string): string => `part:${partId}`;
export const pinnedPart = (id: string): string | null =>
  id.startsWith('part:') ? id.slice('part:'.length) : null;

/** Displays of circuits that are not open stay in the list, so it must not grow for ever. */
const MOST = 60;

const isPin = (value: unknown): value is Pin =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Pin).id === 'string' &&
  CORNERS.includes((value as Pin).corner);

const pinsSetting: Setting<readonly Pin[]> = {
  key: 'workspace.pins',
  default: [],
  accepts: (value): value is Pin[] => Array.isArray(value) && value.every(isPin),
};

/**
 * What the user has pinned over the bench. Cards in one corner are stacked in the order of this
 * list, starting at the corner's upper or lower edge.
 */
export class Pins {
  readonly list: Readable<readonly Pin[]>;
  readonly #settings: SettingsStore;
  readonly #corners: ReadonlyMap<string, Corner>;

  /** `corners` is where the pins of modules go the first time. */
  constructor(settings: SettingsStore, corners: ReadonlyMap<string, Corner> = new Map()) {
    this.#settings = settings;
    this.#corners = corners;
    this.list = settings.watch(pinsSetting);
  }

  isPinned(id: string): Readable<boolean> {
    return {
      subscribe: this.list.subscribe,
      get: () => this.list.get().some((pin) => pin.id === id),
    };
  }

  readonly toggle = (id: string): void => {
    const pins = this.list.get();
    if (pins.some((pin) => pin.id === id)) this.close(id);
    else this.#save([...pins, { id, corner: this.#corners.get(id) ?? 'top-right' }]);
  };

  close(id: string): void {
    this.#save(this.list.get().filter((pin) => pin.id !== id));
  }

  change(id: string, changes: Partial<Omit<Pin, 'id'>>): void {
    this.#save(this.list.get().map((pin) => (pin.id === id ? { ...pin, ...changes } : pin)));
  }

  /** Puts a card in a corner, before another card there or behind all of them. */
  move(id: string, corner: Corner, before: string | null = null): void {
    const pins = this.list.get();
    const moved = pins.find((pin) => pin.id === id);
    if (!moved || before === id) return;
    const others = pins.filter((pin) => pin.id !== id);
    const at = others.findIndex((pin) => pin.id === before);
    others.splice(at < 0 ? others.length : at, 0, { ...moved, corner });
    this.#save(others);
  }

  #save(pins: readonly Pin[]): void {
    this.#settings.set(pinsSetting, pins.slice(-MOST));
  }
}
