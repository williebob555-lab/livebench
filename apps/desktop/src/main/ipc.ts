import { readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { FILE_EXTENSION, PRODUCT_NAME, REPOSITORY_URL } from '@livebench/protocol';
import { app, type BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type {
  ChooseRequest,
  ExportRequest,
  ExternalLink,
  RecoverableWork,
  RecoveryCopy,
  SaveRequest,
  TitleBarColors,
} from '../shared/api.ts';
import type { BenchFolder } from './bench-folder.ts';
import { type CircuitFiles, isCircuitPath, withCircuitExtension } from './circuit-files.ts';
import type { CoreHost } from './core-host.ts';
import type { DeviceLogFiles } from './device-logs.ts';
import type { FolderKeeper } from './folder-keeper.ts';
import type { MusicLibrary } from './music.ts';
import type { Settings } from './settings.ts';
import type { Updates } from './updates.ts';
import { applyTheme, isThemeChoice } from './window.ts';

interface Services {
  window: BrowserWindow;
  settings: Settings;
  files: CircuitFiles;
  updates: Updates;
  core: CoreHost;
  logs: DeviceLogFiles;
  music: MusicLibrary;
  folder: BenchFolder;
  keeper: FolderKeeper;
  /** The file that the app was started with, once. */
  takeOpenRequest(): string | null;
}

const LINKS: Record<ExternalLink, string> = {
  releases: `${REPOSITORY_URL}/releases`,
  issues: `${REPOSITORY_URL}/issues`,
};

const FILTERS = [{ name: `${PRODUCT_NAME} circuit`, extensions: [FILE_EXTENSION] }];

/** More than any table of a waveform needs. */
const LARGEST_TEXT = 20e6;

const asFileName = (name: string, otherwise: string) =>
  name.replace(/[\\/:*?"<>|]/g, ' ').trim() || otherwise;

/** The main process side of src/shared/api.ts. */
export function registerApi(services: Services): void {
  const { window, settings, files, updates, core, logs, folder, keeper, music } = services;
  const contents = window.webContents;

  ipcMain.on('app:initial-settings', (event) => {
    event.returnValue = settings.all();
  });
  ipcMain.on('app:set-setting', (_event, key: string, value: unknown) => settings.set(key, value));
  ipcMain.on('app:set-theme', (_event, theme: unknown, bar: TitleBarColors) => {
    if (!isThemeChoice(theme)) return;
    applyTheme(window, theme, bar);
    settings.set('window.colors', bar);
  });
  ipcMain.on('app:open-external', (_event, link: ExternalLink) => {
    if (Object.hasOwn(LINKS, link)) shell.openExternal(LINKS[link]);
  });

  ipcMain.handle('files:open', async () => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Open circuit',
      filters: FILTERS,
      properties: ['openFile'],
    });
    return filePaths[0] ? files.open(filePaths[0]) : null;
  });
  ipcMain.handle('files:choose', async (_event, request: ChooseRequest) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: request.title,
      filters: [{ name: request.fileType, extensions: request.extensions }],
      properties: ['openFile'],
    });
    return filePaths[0] ?? null;
  });
  ipcMain.handle('files:read-text', async (_event, request: ChooseRequest) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: request.title,
      filters: [{ name: request.fileType, extensions: request.extensions }],
      properties: ['openFile'],
    });
    const path = filePaths[0];
    if (!path) return null;
    const { size } = await stat(path);
    if (size > LARGEST_TEXT) throw new Error('This file is too large.');
    return { name: basename(path), text: await readFile(path, 'utf8') };
  });
  ipcMain.handle('files:export', async (_event, request: ExportRequest) => {
    const { extension, fileType } = request;
    const { filePath, canceled } = await dialog.showSaveDialog(window, {
      title: request.title,
      filters: [{ name: fileType, extensions: [extension] }],
      defaultPath: join(
        app.getPath('documents'),
        `${asFileName(request.suggestedName, 'LiveBench')}.${extension}`,
      ),
    });
    if (canceled || !filePath) return null;
    // Linux dialogs do not add the extension.
    const complete = extname(filePath) ? filePath : `${filePath}.${extension}`;
    // The dialog has only asked about a file with exactly the name that was entered.
    await writeFile(complete, request.content, { flag: complete === filePath ? 'w' : 'wx' });
    return complete;
  });
  ipcMain.handle('files:open-path', async (_event, path: string) =>
    files.open(await keeper.present(path)),
  );
  ipcMain.handle(
    'files:open-or-create',
    async (_event, relative: string, text: string, restart: boolean) => {
      await keeper.mustBeThere();
      const path = resolve(folder.root, relative);
      if (!folder.contains(path) || !isCircuitPath(path)) {
        throw new Error('This is not a circuit in the LiveBench folder.');
      }
      const earlier = restart ? await folder.setAside(path) : null;
      try {
        return await files.open(path);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        await files.save(path, text);
        return { ...(await files.open(path)), created: true, ...(earlier && { earlier }) };
      }
    },
  );
  ipcMain.handle('files:save', async (_event, request: SaveRequest) => {
    let path = request.path;
    let replace = false;
    if (!path) {
      const name = asFileName(request.suggestedName, 'Circuit');
      const { filePath, canceled } = await dialog.showSaveDialog(window, {
        title: 'Save circuit',
        filters: FILTERS,
        defaultPath: join(folder.circuits ?? homedir(), withCircuitExtension(name)),
      });
      if (canceled || !filePath) return null;
      path = withCircuitExtension(filePath);
      // The dialog has only asked about a file with exactly the name that was entered.
      replace = path === filePath;
    } else path = await keeper.present(path);
    return files.save(path, request.text, replace);
  });
  ipcMain.handle('files:recent', async () => {
    await keeper.check();
    return files.recent();
  });
  ipcMain.handle('files:forget-recent', (_event, path: string) => files.forget(path));
  ipcMain.handle('files:keep-recovery', (_event, copy: RecoveryCopy) => files.keepRecovery(copy));
  ipcMain.handle('files:discard-recovery', (_event, id: string) => files.discardRecovery(id));
  ipcMain.handle('files:accept', (_event, path: string) => files.accept(path));
  ipcMain.handle('files:recoverable', async () => {
    await keeper.check();
    return files.recoverable();
  });
  ipcMain.handle('files:claim-recovery', (_event, work: RecoverableWork) =>
    files.claimRecovery(work),
  );
  ipcMain.handle('files:drop-recovery', (_event, key: string) => files.dropRecovery(key));
  ipcMain.on('files:ready', () => {
    const path = services.takeOpenRequest();
    if (path) contents.send('files:open-request', path);
  });

  ipcMain.handle('folder:state', () => keeper.state());
  ipcMain.handle('folder:use-found', async () => {
    await keeper.useFound();
    return keeper.state();
  });
  ipcMain.handle('folder:choose', async () => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: `Choose where to keep the ${PRODUCT_NAME} folder`,
      buttonLabel: 'Use this folder',
      properties: ['openDirectory', 'createDirectory'],
      ...(folder.circuits ? { defaultPath: folder.root } : {}),
    });
    const [picked] = filePaths;
    if (!picked) return null;
    await keeper.use(picked);
    return keeper.state();
  });
  // Folders are moved in another window.
  window.on('focus', () => keeper.check());
  ipcMain.handle('folder:set-aside', (_event, path: string) => folder.setAside(path));
  ipcMain.handle('folder:retire-challenges', async (_event, run: number) => {
    await keeper.mustBeThere();
    await folder.retireChallenges(run);
  });
  ipcMain.handle('folder:rename', (_event, from: string, to: string) => folder.rename(from, to));
  ipcMain.on('folder:reveal', () => shell.openPath(folder.root));

  ipcMain.handle('updates:state', () => updates.state);
  updates.onState((state) => {
    // Not installed, for example because the password was refused: ask about unsaved work again.
    if (state.kind === 'failed') mayClose = false;
    if (!contents.isDestroyed()) contents.send('updates:state', state);
  });
  ipcMain.on('updates:check', () => updates.check());
  ipcMain.on('updates:download', () => updates.download());
  ipcMain.on('updates:install', () => {
    mayClose = true;
    updates.install();
  });

  ipcMain.handle('logs:read', async (_event, kind: string) =>
    (await keeper.check()) ? logs.read(kind) : null,
  );
  ipcMain.handle('logs:write', async (_event, kind: string, text: string) => {
    await keeper.mustBeThere();
    return logs.write(kind, text);
  });

  ipcMain.handle('music:list', () => music.list());
  ipcMain.on('music:reveal', async () => {
    const path = await music.prepare().catch(() => folder.root);
    shell.openPath(path);
  });

  ipcMain.on('core:connect', () => core.connect(contents));

  // The window asks about unsaved work before it closes. If its page has crashed or hangs, there
  // is nobody to ask, and the recovery copy keeps the work.
  let mayClose = false;
  let responsive = true;
  window.on('unresponsive', () => {
    responsive = false;
  });
  window.on('responsive', () => {
    responsive = true;
  });
  contents.on('render-process-gone', (_event, details) => {
    console.error('The window stopped', details.reason);
    if (!mayClose) contents.reload();
  });
  window.on('close', (event) => {
    if (mayClose || !responsive || contents.isCrashed()) return;
    event.preventDefault();
    contents.send('window:close-request');
  });
  ipcMain.on('window:close', () => {
    mayClose = true;
    window.close();
  });
  ipcMain.on('window:toggle-full-screen', () => window.setFullScreen(!window.isFullScreen()));
  ipcMain.on('window:zoom', (_event, change: 'in' | 'out' | 'reset') => {
    const step = { in: 0.5, out: -0.5, reset: -contents.zoomLevel }[change];
    contents.zoomLevel = Math.min(4, Math.max(-3, contents.zoomLevel + step));
  });
  ipcMain.on('window:toggle-dev-tools', () => contents.toggleDevTools());
}
