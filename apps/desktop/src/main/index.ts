import { join } from 'node:path';
import { sourceUrls } from '@livebench/datasheets/sheets';
import { APP_ID, PRODUCT_NAME } from '@livebench/protocol';
import { app, Menu, protocol, session, shell } from 'electron';
import { BenchFolder } from './bench-folder.ts';
import { CircuitFiles, isCircuitPath } from './circuit-files.ts';
import { CoreHost } from './core-host.ts';
import { DeviceLogFiles, deviceName } from './device-logs.ts';
import { FolderKeeper } from './folder-keeper.ts';
import { registerApi } from './ipc.ts';
import { driveRoots } from './moved-folder.ts';
import { MUSIC_SCHEME, MusicLibrary } from './music.ts';
import { Settings } from './settings.ts';
import { Updates } from './updates.ts';
import { createMainWindow } from './window.ts';

app.setName(PRODUCT_NAME);
app.setAppUserModelId(APP_ID);
// Lets KDE match the running window to its launcher, and so to its icon.
if (process.platform === 'linux') app.setDesktopName('livebench.desktop');
// Tests use a folder of their own, so they never touch real settings.
if (process.env.LIVEBENCH_DATA_DIR) app.setPath('userData', process.env.LIVEBENCH_DATA_DIR);

// Has to be known before the app is ready. Streams, because a WAV file can be very large.
protocol.registerSchemesAsPrivileged([
  { scheme: MUSIC_SCHEME, privileges: { standard: true, stream: true, corsEnabled: true } },
]);

const circuitArgument = (argv: string[]): string | null =>
  argv.slice(1).find((argument) => !argument.startsWith('-') && isCircuitPath(argument)) ?? null;

async function start(): Promise<void> {
  // The menu lives inside the window. Without this, Electron adds its own default menu bar.
  Menu.setApplicationMenu(null);

  // Otherwise Chromium downloads a dictionary from Google at the first start.
  session.defaultSession.setSpellCheckerEnabled(false);

  const dataFolder = app.getPath('userData');
  const settings = new Settings(join(dataFolder, 'settings.json'));
  await settings.load();
  const send = (channel: string, ...args: unknown[]) => {
    if (!window.isDestroyed()) window.webContents.send(channel, ...args);
  };
  const chosenFolder = settings.get('folder.path');
  const folder = new BenchFolder(
    typeof chosenFolder === 'string' ? chosenFolder : null,
    join(dataFolder, 'bench'),
    () => send('folder:change'),
  );
  const files = new CircuitFiles(dataFolder, {
    used: (path) => app.addRecentDocument(path),
    replaced: (path) => send('files:replaced', path),
    sharedFolder: () => folder.root,
    isChallenge: (path) => folder.isChallenge(path),
  });
  const updates = new Updates(settings);
  const core = new CoreHost();
  const device = deviceName(settings.get('device.name'));
  settings.set('device.name', device);
  const logs = new DeviceLogFiles(folder.root, device, () => send('logs:change'));

  const keeper = new FolderKeeper({
    folder,
    files,
    logs,
    device,
    places: async () => [
      ...(['documents', 'desktop', 'downloads', 'home'] as const).map((name) => app.getPath(name)),
      ...(await driveRoots()),
    ],
    onRoot: (root) => settings.set('folder.path', root),
    onChange: () => {
      send('folder:change');
      send('logs:change');
    },
  });

  const bundledMusic = app.isPackaged
    ? join(process.resourcesPath, 'music')
    : join(app.getAppPath(), 'music');
  const music = new MusicLibrary(bundledMusic, () => folder.root);
  protocol.handle(MUSIC_SCHEME, music.serve);

  let openOnReady = circuitArgument(process.argv);
  const window = createMainWindow(settings);
  registerApi({
    window,
    settings,
    files,
    updates,
    core,
    logs,
    music,
    folder,
    keeper,
    takeOpenRequest: () => {
      const path = openOnReady;
      openOnReady = null;
      return path;
    },
  });

  app.on('second-instance', (_event, argv) => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
    const path = circuitArgument(argv);
    if (path) window.webContents.send('files:open-request', path);
  });

  let settled = false;
  app.on('will-quit', (event) => {
    core.stop();
    if (settled) return;
    event.preventDefault();
    logs.close();
    folder.close();
    files.close();
    Promise.all([settings.settled(), logs.settled()]).finally(() => {
      settled = true;
      app.quit();
    });
  });

  updates.startAutomaticChecks();
}

if (app.requestSingleInstanceLock()) {
  app.on('window-all-closed', () => app.quit());
  app.on('web-contents-created', (_event, contents) => {
    // The window only ever shows the app itself.
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      // The only links to the web are the originals of the data sheets.
      if (sourceUrls.has(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
  });
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      console.error('The app could not start', error);
      app.exit(1);
    });
} else {
  // The running instance has received our arguments and opens the file.
  app.quit();
}
