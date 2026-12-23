import {
  type BenchContext,
  type CommandContribution,
  type ControlAction,
  type Controls,
  type MenuName,
  matchesShortcut,
} from '@livebench/module';
import { editsText, isTyping, pressesButton } from './shortcuts.ts';

/** Every action in the app. Menus, shortcuts, buttons and search all come from here. */
export class CommandRegistry {
  readonly #commands = new Map<string, CommandContribution>();
  readonly #context: BenchContext;

  readonly #controls: Controls;

  constructor(context: BenchContext, commands: CommandContribution[], controls: Controls) {
    this.#controls = controls;
    this.#context = context;
    for (const command of commands) {
      if (this.#commands.has(command.id)) throw new Error(`Command '${command.id}' exists twice`);
      this.#commands.set(command.id, command);
    }
  }

  all(): CommandContribution[] {
    return [...this.#commands.values()];
  }

  get(id: string): CommandContribution {
    const command = this.#commands.get(id);
    if (!command) throw new Error(`There is no command '${id}'`);
    return command;
  }

  isEnabled(command: CommandContribution): boolean {
    return command.enabled?.(this.#context) ?? true;
  }

  run(id: string): void {
    const command = this.get(id);
    if (!this.isEnabled(command)) return;
    Promise.resolve(command.run(this.#context)).catch((error) => {
      console.error(`Command '${id}' failed`, error);
      this.#context.notify({
        tone: 'problem',
        title: `"${command.title}" did not work`,
        detail: error instanceof Error ? error.message : String(error),
      });
    });
  }

  /** Commands of a menu, split into the groups that separators divide. */
  menu(name: MenuName): CommandContribution[][] {
    const groups = new Map<number, CommandContribution[]>();
    for (const command of this.#commands.values()) {
      if (command.menu?.name !== name) continue;
      const group = groups.get(command.menu.group) ?? [];
      groups.set(command.menu.group, [...group, command]);
    }
    return [...groups].sort(([a], [b]) => a - b).map(([, commands]) => commands);
  }

  shortcut(command: CommandContribution): string | undefined {
    return this.#controls.shortcut(command.id);
  }

  listen(target: Window): void {
    /** Runs when Space is released, unless the mouse was used with it. */
    let onRelease: string | null = null;
    const release = () => {
      this.#controls.spaceHeld = false;
      onRelease = null;
    };
    /** A button that was clicked keeps the focus, but Space should still run the circuit then. */
    let pointing = false;
    let focusedByPointer = false;
    target.addEventListener(
      'pointerdown',
      () => {
        onRelease = null;
        pointing = true;
        focusedByPointer = true;
      },
      { capture: true },
    );
    for (const type of ['pointerup', 'pointercancel']) {
      target.addEventListener(type, () => (pointing = false), { capture: true });
    }
    target.addEventListener('focusin', () => (focusedByPointer = pointing));
    target.addEventListener('blur', release);
    target.addEventListener('keyup', (event) => {
      if (event.key !== ' ') return;
      const id = onRelease;
      release();
      if (id) this.run(id);
    });
    target.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) return;
      // A button that was reached with the keyboard is pressed with it too.
      if (!focusedByPointer && pressesButton(event)) return;
      const isSpace = event.key === ' ' && !isTyping(event.target);
      if (isSpace) this.#controls.spaceHeld = true;
      const command = this.all().find((candidate) =>
        this.#controls
          .of(candidate.id)
          .some(
            (shortcut) =>
              matchesShortcut(shortcut, event) &&
              (!isTyping(event.target) || (hasModifier(shortcut) && !editsText(shortcut))),
          ),
      );
      if (!command) return;
      event.preventDefault();
      // Holding a key repeats steps and moves. Saving, opening and closing happen once.
      if (event.repeat && command.menu?.name === 'File') return;
      if (!isSpace || !this.#controls.usesSpace()) this.run(command.id);
      else if (!event.repeat) onRelease = command.id;
    });
  }

  search(query: string): CommandContribution[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.all()
      .map((command) => ({ command, score: score(command, words) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ command }) => command);
  }
}

/** How a command appears among the controls that the user can change. */
export const commandControl = (command: CommandContribution): ControlAction => ({
  id: command.id,
  title: command.title,
  description: command.description,
  group: command.group ?? command.menu?.name ?? 'More',
  kind: 'key',
  defaults: typeof command.shortcut === 'string' ? [command.shortcut] : (command.shortcut ?? []),
});

const hasModifier = (shortcut: string): boolean => /(^|\+)(Mod|Alt)\+|^F\d+$/.test(shortcut);

/** Every word has to match somewhere. The exact title comes first, then others, then keywords. */
function score(command: CommandContribution, words: string[]): number {
  const title = command.title.toLowerCase();
  const keywords = (command.keywords ?? []).join(' ').toLowerCase();
  const description = command.description.toLowerCase();
  // A command that is called exactly that comes before those that say more.
  let total = title === words.join(' ') ? 10 : 1;
  for (const word of words) {
    if (title.startsWith(word)) total += 8;
    else if (title.includes(` ${word}`)) total += 6;
    else if (title.includes(word)) total += 4;
    else if (keywords.includes(word)) total += 3;
    else if (description.includes(word)) total += 1;
    else return 0;
  }
  return total;
}
