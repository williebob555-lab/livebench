import { join } from 'node:path';
import { APP_ID, PRODUCT_NAME } from '@livebench/protocol';
import { app, Menu, session } from 'electron';
import { CircuitFiles, isCircuitPath } from './circuit-files.ts';
import { CoreHost } from './core-host.ts';
import { DeviceLogFiles, deviceName } from './device-logs.ts';
import { registerApi } from './ipc.ts';
import { Settings } from './settings.ts';
import { Updates } from './updates.ts';
import { createMainWindow } from './window.ts';

app.setName(PRODUCT_NAME);
app.setAppUserModelId(APP_ID);
// Lets KDE match the running window to its launcher, and so to its icon.
if (process.platform === 'linux') app.setDesktopName('livebench.desktop');
// Tests use a folder of their own, so they never touch real settings.
if (process.env.LIVEBENCH_DATA_DIR) app.setPath('userData', process.env.LIVEBENCH_DATA_DIR);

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
  const files = new CircuitFiles(dataFolder, (path) => app.addRecentDocument(path));
  const updates = new Updates(settings);
  const core = new CoreHost();
  const device = deviceName(settings.get('device.name'));
  settings.set('device.name', device);
  const benchFolder = join(dataFolder, 'bench');
  const logs = new DeviceLogFiles(benchFolder, device, () => {
    if (!window.isDestroyed()) window.webContents.send('logs:change');
  });

  let openOnReady = circuitArgument(process.argv);
  const window = createMainWindow(settings);
  registerApi({
    window,
    settings,
    files,
    updates,
    core,
    logs,
    benchFolder: () => benchFolder,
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
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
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
