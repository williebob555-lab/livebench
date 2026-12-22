import type { SettingsStore } from '@livebench/module';
import { Observable } from '@livebench/ui';
import type { DesktopApi } from '../shared/api.ts';
import { themeSetting } from './settings.ts';

/** Resolves the theme preference and applies it to the page and the window's title bar. */
export class ThemeController {
  readonly effective = new Observable<'dark' | 'light'>('dark');
  readonly #settings: SettingsStore;
  readonly #desktop: DesktopApi;
  readonly #systemDark = matchMedia('(prefers-color-scheme: dark)');

  constructor(settings: SettingsStore, desktop: DesktopApi) {
    this.#settings = settings;
    this.#desktop = desktop;
  }

  start(): void {
    this.#settings.watch(themeSetting).subscribe(() => this.#apply());
    this.#systemDark.addEventListener('change', () => this.#apply());
    this.#apply();
  }

  #apply(): void {
    const choice = this.#settings.get(themeSetting);
    const system = this.#systemDark.matches ? 'dark' : 'light';
    const theme = choice === 'system' ? system : choice;
    document.documentElement.dataset.theme = theme;
    const style = getComputedStyle(document.documentElement);
    this.#desktop.setTheme(choice, {
      background: toHex(style.getPropertyValue('--panel')),
      ink: toHex(style.getPropertyValue('--ink')),
    });
    // Last, so that whoever listens already reads the new colours.
    this.effective.set(theme);
  }
}

/** The window's own buttons are drawn by the system, which does not know oklch. */
function toHex(color: string): string {
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  if (!context) return '#000000';
  context.fillStyle = color.trim();
  context.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}
