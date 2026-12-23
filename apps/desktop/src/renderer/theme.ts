import type { SettingsStore } from '@livebench/module';
import { type MaterialKind, type Materials, materialKinds, Observable } from '@livebench/ui';
import type { DesktopApi } from '../shared/api.ts';
import { materialSettings, themeSetting } from './settings.ts';

/** Resolves the preferences for the look of the app and applies them to the page and the window's title bar. */
export class ThemeController {
  readonly effective = new Observable<'dark' | 'light'>('dark');
  readonly materials: Observable<Materials>;
  readonly #settings: SettingsStore;
  readonly #desktop: DesktopApi;
  readonly #systemDark = matchMedia('(prefers-color-scheme: dark)');

  constructor(settings: SettingsStore, desktop: DesktopApi) {
    this.#settings = settings;
    this.#desktop = desktop;
    this.materials = new Observable(this.#chosen());
  }

  start(): void {
    this.#settings.watch(themeSetting).subscribe(() => this.#apply());
    for (const kind of materialKinds) {
      this.#settings.watch(materialSettings[kind]).subscribe(() => this.#apply());
    }
    this.#systemDark.addEventListener('change', () => this.#apply());
    this.#apply();
  }

  #chosen(): Materials {
    const entries = materialKinds.map((kind) => [kind, this.#settings.get(materialSettings[kind])]);
    return Object.fromEntries(entries) as Record<MaterialKind, string> as Materials;
  }

  #apply(): void {
    const choice = this.#settings.get(themeSetting);
    const system = this.#systemDark.matches ? 'dark' : 'light';
    const theme = choice === 'system' ? system : choice;
    const materials = this.#chosen();
    Object.assign(document.documentElement.dataset, materials, { theme });
    const style = getComputedStyle(document.documentElement);
    this.#desktop.setTheme(choice, {
      background: toHex(style.getPropertyValue('--panel')),
      ink: toHex(style.getPropertyValue('--ink')),
    });
    // Last, so that whoever listens already reads the new colours.
    this.materials.set(materials);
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
