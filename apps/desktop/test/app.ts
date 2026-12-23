import { type ChildProcess, execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  test as base,
  type ElectronApplication,
  _electron as electron,
  type Page,
} from '@playwright/test';

export interface RunningApp {
  electron: ElectronApplication;
  page: Page;
  /** Ends the app without giving it a chance to save or ask, as a crash would. */
  crash(): Promise<void>;
  /** The next file dialog answers with this path instead of appearing. */
  chooseFile(path: string): Promise<void>;
  command(name: string): Promise<void>;
}

interface Fixtures {
  /** A folder for this test alone. Settings and recovery copies are kept in `data` inside it. */
  folder: string;
  launch(args?: string[]): Promise<RunningApp>;
}

async function killProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  // On Windows this is a shell that Playwright has started the app from.
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // It reports a failure if one of the processes ends by itself in the meantime.
    }
  } else {
    child.kill('SIGKILL');
  }
  await exited;
}

/** An installed copy to test instead of the build in `out`. */
const installed = process.env.LIVEBENCH_EXECUTABLE;

export const test = base.extend<Fixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured argument
  folder: async ({}, use) => {
    const folder = await mkdtemp(join(tmpdir(), 'livebench-test-'));
    await use(folder);
    // Chromium's helper processes can still be writing for a moment after the app has ended.
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  },
  launch: async ({ folder }, use) => {
    const running: ChildProcess[] = [];
    await use(async (args = []) => {
      const app = await electron.launch({
        ...(installed ? { executablePath: installed } : {}),
        args: [
          ...(installed ? [] : [join(import.meta.dirname, '..')]),
          // Chromium's sandbox does not work for root, which containers run as.
          ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
          ...args,
        ],
        env: {
          ...(process.env as Record<string, string>),
          LIVEBENCH_DATA_DIR: join(folder, 'data'),
        },
      });
      const child = app.process();
      running.push(child);
      const page = await app.firstWindow();
      await page.waitForSelector('.shell');
      return {
        electron: app,
        page,
        crash: () => killProcess(child),
        chooseFile: (path) =>
          app.evaluate(({ dialog }, chosen) => {
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] });
            dialog.showSaveDialog = async () => ({ canceled: false, filePath: chosen });
          }, path),
        command: async (name) => {
          await page.keyboard.press('Control+k');
          await page.getByRole('combobox', { name: 'Find a tool or action' }).fill(name);
          await page.keyboard.press('Enter');
        },
      };
    });
    await Promise.all(running.map(killProcess));
  },
});

export { expect } from '@playwright/test';
