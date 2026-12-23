import { type Readable, useObservable } from '@livebench/ui';
import { useBench } from './context.ts';
import type { Setting, SettingsStore } from './settings.ts';

/** Something the user can do with a key or with the mouse. */
export interface ControlAction {
  id: string;
  title: string;
  description: string;
  /** The heading it is listed under. */
  group: string;
  kind: 'key' | 'mouse';
  /**
   * Where a mouse action works. The same one can do something else in another place, so only
   * actions with the same area compete for it.
   */
  area?: string;
  defaults: string[];
}

/** Keys and gestures by action. Only what the user changed is stored. */
type Bindings = Readonly<Record<string, string[]>>;

const bindingsSetting: Setting<Bindings> = {
  key: 'controls.bindings',
  default: {},
  accepts: (value): value is Bindings =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every(
      (keys) => Array.isArray(keys) && keys.every((key) => typeof key === 'string'),
    ),
};

/** Which key or mouse gesture does what. All of it can be changed by the user. */
export class Controls {
  readonly #settings: SettingsStore;
  readonly #actions: ReadonlyMap<string, ControlAction>;
  /** Changes with every binding. */
  readonly bindings: Readable<Bindings>;
  /** Whether Space is held down, as in 'Space+LeftDrag'. */
  spaceHeld = false;

  constructor(settings: SettingsStore, actions: ControlAction[]) {
    this.#settings = settings;
    this.#actions = new Map(actions.map((action) => [action.id, action]));
    this.bindings = settings.watch(bindingsSetting);
  }

  all(): ControlAction[] {
    return [...this.#actions.values()];
  }

  /** What triggers an action, written like 'Mod+Shift+Z' or 'Shift+MiddleDrag'. */
  of(id: string): readonly string[] {
    return this.bindings.get()[id] ?? this.#actions.get(id)?.defaults ?? [];
  }

  /** The first key of a command, as people read it, or undefined if it has none. */
  shortcut(id: string): string | undefined {
    const [first] = this.of(id);
    return first && formatShortcut(first);
  }

  /**
   * Whether an event belongs to a gesture. For a drag or click, ask with the event of the press.
   * A gesture that is only a modifier fits every event during which it is held.
   */
  isGesture(id: string, event: MouseEvent): boolean {
    return this.of(id).some((binding) => fitsGesture(binding, event, this.spaceHeld));
  }

  /** Whether holding Space and using the mouse does something. */
  usesSpace(): boolean {
    return this.all().some(({ id }) => this.of(id).some((binding) => /\bSpace\+/.test(binding)));
  }

  isChanged(id: string): boolean {
    return id in this.bindings.get();
  }

  /** The other action that already uses this key or gesture. */
  usedBy(binding: string, except: string): ControlAction | undefined {
    return this.#rivals(except).find(({ id }) => this.of(id).some(sameAs(binding)));
  }

  /** Adds a key or gesture to an action, and takes it away from whichever had it. */
  add(id: string, binding: string): void {
    const changes: Record<string, string[]> = {
      [id]: [...this.of(id).filter((old) => !sameAs(binding)(old)), binding],
    };
    for (const other of this.#rivals(id)) {
      if (!this.of(other.id).some(sameAs(binding))) continue;
      changes[other.id] = this.of(other.id).filter((old) => !sameAs(binding)(old));
    }
    this.#store({ ...this.bindings.get(), ...changes });
  }

  remove(id: string, binding: string): void {
    this.#store({ ...this.bindings.get(), [id]: this.of(id).filter((old) => old !== binding) });
  }

  /** Back to how it came. Other actions that use the same keys by now lose them. */
  reset(id: string): void {
    const defaults = this.#actions.get(id)?.defaults ?? [];
    for (const binding of defaults) this.add(id, binding);
    const { [id]: _, ...others } = this.bindings.get();
    this.#store(others);
  }

  resetAll(): void {
    this.#store({});
  }

  /** The other actions that work in the same place. */
  #rivals(id: string): ControlAction[] {
    const area = this.#actions.get(id)?.area;
    return this.all().filter((action) => action.id !== id && action.area === area);
  }

  #store(bindings: Bindings): void {
    this.#settings.set(bindingsSetting, bindings);
  }
}

/** The key of a command for tooltips and menus. Follows the user's changes. */
export function useShortcut(id: string): string | undefined {
  const { controls } = useBench();
  useObservable(controls.bindings);
  return controls.shortcut(id);
}

const sameAs = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();

export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

const NAMED_KEYS: Record<string, string> = {
  Space: ' ',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Plus: '+',
};
const KEY_NAMES = new Map(Object.entries(NAMED_KEYS).map(([name, key]) => [key, name]));

/** On many layouts symbols need Shift, so Shift only has to match for letters and named keys. */
const isSymbol = (key: string): boolean => key.length === 1 && !/[\p{L}\d ]/u.test(key);

/** Compares a shortcut such as 'Mod+Shift+Z' with a key press. Mod is Ctrl. */
export function matchesShortcut(shortcut: string, event: KeyPress): boolean {
  const parts = shortcut.split('+');
  const name = parts.at(-1) ?? '';
  const key = NAMED_KEYS[name] ?? name;
  if (event.metaKey || event.ctrlKey !== parts.includes('Mod')) return false;
  if (event.altKey !== parts.includes('Alt')) return false;
  if (!isSymbol(key) && event.shiftKey !== parts.includes('Shift')) return false;
  return event.key.toLowerCase() === key.toLowerCase();
}

const modifiersOf = (event: Omit<KeyPress, 'key'>, withShift = true): string[] => [
  ...(event.ctrlKey ? ['Mod'] : []),
  ...(event.altKey ? ['Alt'] : []),
  ...(event.shiftKey && withShift ? ['Shift'] : []),
];

/** The shortcut that a key press stands for, or null while only a modifier is held. */
export function shortcutOf(event: KeyPress): string | null {
  const { key } = event;
  if (event.metaKey || ['Control', 'Shift', 'Alt', 'AltGraph', 'Dead', 'Meta'].includes(key)) {
    return null;
  }
  const name = KEY_NAMES.get(key) ?? (key.length === 1 ? key.toUpperCase() : key);
  return [...modifiersOf(event, !isSymbol(key)), name].join('+');
}

const BUTTONS = ['Left', 'Middle', 'Right'];

/** What using the mouse like this is called. */
export function gestureOf(
  event: MouseEvent,
  action: 'Drag' | 'Click' | 'Wheel',
  spaceHeld = false,
): string | null {
  const button = BUTTONS[event.button];
  if (event.metaKey || (action !== 'Wheel' && !button)) return null;
  const name = action === 'Wheel' ? action : button + action;
  return [...modifiersOf(event), ...(spaceHeld ? ['Space'] : []), name].join('+');
}

export const isModifier = (binding: string): boolean => /^(Mod|Alt|Shift|\+)+$/.test(binding);

function fitsGesture(binding: string, event: MouseEvent, spaceHeld: boolean): boolean {
  if (isModifier(binding)) {
    const held = modifiersOf(event);
    return binding.split('+').every((modifier) => held.includes(modifier));
  }
  if (event.type === 'wheel') return gestureOf(event, 'Wheel', spaceHeld) === binding;
  return (['Drag', 'Click'] as const).some((a) => gestureOf(event, a, spaceHeld) === binding);
}

const READABLE: Record<string, string> = {
  Mod: 'Ctrl',
  Plus: '+',
  Left: '←',
  Right: '→',
  Up: '↑',
  Down: '↓',
  Escape: 'Esc',
  LeftDrag: 'left drag',
  MiddleDrag: 'middle drag',
  RightDrag: 'right drag',
  LeftClick: 'click',
  MiddleClick: 'middle click',
  RightClick: 'right click',
  Wheel: 'wheel',
};

export const formatShortcut = (shortcut: string): string =>
  shortcut
    .split('+')
    .map((part) => READABLE[part] ?? part)
    .join(' ');
