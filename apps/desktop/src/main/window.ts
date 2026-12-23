import { join } from 'node:path';
import { PRODUCT_NAME } from '@livebench/protocol';
import { BrowserWindow, nativeTheme, screen } from 'electron';
import type { ThemeChoice, TitleBarColors } from '../shared/api.ts';
import type { Settings } from './settings.ts';

const TITLE_BAR_HEIGHT = 40;

interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

const isWindowState = (value: unknown): value is WindowState => {
  const state = value as WindowState | null;
  return [state?.x, state?.y, state?.width, state?.height].every(Number.isFinite);
};

const isTitleBarColors = (value: unknown): value is TitleBarColors => {
  const colors = value as TitleBarColors | null;
  return [colors?.background, colors?.ink].every((color) => /^#[0-9a-f]{6}$/.test(String(color)));
};

export const isThemeChoice = (value: unknown): value is ThemeChoice =>
  value === 'system' || value === 'dark' || value === 'light';

export function createMainWindow(settings: Settings): BrowserWindow {
  const theme = settings.get('appearance.theme');
  nativeTheme.themeSource = isThemeChoice(theme) ? theme : 'dark';
  const dark = nativeTheme.shouldUseDarkColors;

  // Those the window had last, so that nothing flashes before the first paint.
  const last = settings.get('window.colors');
  const colors = isTitleBarColors(last)
    ? last
    : dark
      ? { background: '#1d3c42', ink: '#eef7f3' }
      : { background: '#d3e3de', ink: '#10262a' };

  const saved = settings.get('window.state');
  const state = isWindowState(saved) && isOnScreen(saved) ? saved : null;
  const window = new BrowserWindow({
    ...(state
      ? { x: state.x, y: state.y, width: state.width, height: state.height }
      : { width: 1440, height: 900 }),
    minWidth: 860,
    minHeight: 560,
    show: false,
    title: PRODUCT_NAME,
    backgroundColor: colors.background,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: colors.background,
      symbolColor: colors.ink,
      height: TITLE_BAR_HEIGHT,
    },
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Instruments must keep up when the window is behind another one.
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  if (state?.maximized) window.maximize();
  window.once('ready-to-show', () => window.show());

  window.on('close', () => {
    settings.set('window.state', {
      ...window.getNormalBounds(),
      maximized: window.isMaximized(),
    } satisfies WindowState);
  });

  const developmentUrl = process.env.ELECTRON_RENDERER_URL;
  if (developmentUrl) window.loadURL(developmentUrl);
  else window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  return window;
}

export function applyTheme(window: BrowserWindow, theme: ThemeChoice, bar: TitleBarColors): void {
  nativeTheme.themeSource = theme;
  if (process.platform === 'darwin') return;
  window.setTitleBarOverlay({
    color: bar.background,
    symbolColor: bar.ink,
    height: TITLE_BAR_HEIGHT,
  });
}

/** False when the monitor that held the window is gone. */
function isOnScreen(state: WindowState): boolean {
  return screen.getAllDisplays().some(({ workArea }) => {
    const overlapX =
      Math.min(state.x + state.width, workArea.x + workArea.width) - Math.max(state.x, workArea.x);
    const overlapY =
      Math.min(state.y + state.height, workArea.y + workArea.height) -
      Math.max(state.y, workArea.y);
    return overlapX > 120 && overlapY > 80;
  });
}
