import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { expect, test } from './app.ts';

// Changes the installed copy, so it only runs where .github/workflows/update.yml has set this up.
const executable = process.env.LIVEBENCH_EXECUTABLE ?? '';
const target = process.env.LIVEBENCH_UPDATES_TO ?? '';
test.skip(!target, 'needs an installed copy that is older than the newest release');

const windows = process.platform === 'win32';

test('an installed copy updates itself', async ({ launch }) => {
  test.setTimeout(20 * 60_000);
  const { electron, page } = await launch();
  const version = () => electron.evaluate(({ app }) => app.getVersion());
  expect(await version()).not.toBe(target);
  expect(await installedVersionIs(target)).toBe(false);

  // It looks for a new version and downloads it without being asked.
  const restart = page.getByRole('button', { name: 'Restart to update' });
  // GitHub can take minutes to list a new release, and the app itself looks again after hours.
  await expect(async () => {
    if (!(await restart.first().isVisible())) {
      await page.evaluate(() => window.desktop.updates.check());
    }
    await expect(restart.first()).toBeVisible({ timeout: 45_000 });
  }).toPass({ timeout: 8 * 60_000 });
  await page.screenshot({ path: 'test-results/update-ready.png' });

  // Fedora's package manager reads its lists from mirrors first, which can take minutes.
  const closed = electron.waitForEvent('close', { timeout: 8 * 60_000 });
  await restart.click();
  await closed;
  await expect.poll(() => installedVersionIs(target), { timeout: 2 * 60_000 }).toBe(true);
  await expect.poll(isRunning, { timeout: 60_000 }).toBe(true);
  stopAll();
  await expect.poll(isRunning).toBe(false);

  const updated = await launch();
  expect(await updated.electron.evaluate(({ app }) => app.getVersion())).toBe(target);
});

/** Looks at the files, because the installer is still busy for a moment after the app has ended. */
async function installedVersionIs(version: string): Promise<boolean> {
  try {
    const app = await readFile(join(dirname(executable), 'resources/app.asar'));
    return new RegExp(`"version":\\s*"${version.replaceAll('.', '\\.')}"`).test(
      app.toString('latin1'),
    );
  } catch {
    return false;
  }
}

function isRunning(): boolean {
  if (windows) {
    // The capitals of the name can differ from those in the path.
    const name = basename(executable).toLowerCase();
    const list = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${name}`]).toString();
    return list.toLowerCase().includes(name);
  }
  try {
    execFileSync('pgrep', ['-f', `^${executable}`]);
    return true;
  } catch {
    return false;
  }
}

function stopAll(): void {
  if (windows) execFileSync('taskkill', ['/IM', basename(executable), '/T', '/F']);
  else execFileSync('pkill', ['-9', '-f', `^${executable}`]);
}
