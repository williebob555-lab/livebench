import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './app.ts';

test('starts on the start screen, connected to the native core', async ({ launch }) => {
  const { page } = await launch();
  await expect(page.getByRole('heading', { name: 'Your bench is clear.' })).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.getByText(/Version \d+\.\d+\.\d+, running/)).toBeVisible();
});

test('saves a circuit, lists it as recent and opens it again', async ({ launch, folder }) => {
  const path = join(folder, 'Preamp.livebench');
  const { page, chooseFile } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await expect(page.getByRole('heading', { name: 'Untitled circuit' })).toBeVisible();
  await chooseFile(path);
  await page.keyboard.press('Control+s');
  await expect.poll(() => readFile(path, 'utf8').catch(() => '')).toContain('"livebench"');
  await page.keyboard.press('Control+w');
  await page.getByRole('button', { name: /Preamp/ }).click();
  await expect(page.getByRole('heading', { name: 'Preamp' })).toBeVisible();
});

test('opens a file given on the command line', async ({ launch, folder }) => {
  const path = join(folder, 'From desktop.livebench');
  await writeFile(path, circuit());
  const { page } = await launch([path]);
  await expect(page.getByRole('heading', { name: 'From desktop' })).toBeVisible();
});

test('explains why a damaged file does not open', async ({ launch, folder }) => {
  const path = join(folder, 'Broken.livebench');
  await writeFile(path, '{');
  const { page } = await launch([path]);
  await expect(page.getByText('This file is damaged or is not a circuit file.')).toBeVisible();
});

test('offers unsaved work again after a crash', async ({ launch, folder }) => {
  const crashed = await launch();
  await crashed.page.evaluate(
    (text) =>
      window.desktop.files.keepRecovery({
        documentId: 'lost',
        title: 'Lost amplifier',
        path: null,
        text,
        savedAt: Date.now(),
      }),
    circuit('lost'),
  );
  await crashed.crash();
  expect(await readdir(join(folder, 'data/recovery'))).toHaveLength(1);
  const { page } = await launch();
  await page.getByRole('button', { name: /Lost amplifier/ }).click();
  await expect(page.getByText('not saved')).toBeVisible();

  // Closing now has to ask first.
  await page.keyboard.press('Control+w');
  await expect(page.getByRole('dialog', { name: /Save changes/ })).toBeVisible();
  await page.getByRole('button', { name: 'Do not save' }).click();
  await expect(page.getByRole('heading', { name: 'Your bench is clear.' })).toBeVisible();
  await expect.poll(() => readdir(join(folder, 'data/recovery'))).toEqual([]);
});

test('finds actions by related words and remembers the theme', async ({ launch }) => {
  const first = await launch();
  await first.command('preferences');
  await first.page.getByRole('radio', { name: 'Light' }).click();
  await expect(first.page.locator('html')).toHaveAttribute('data-theme', 'light');
  await first.electron.close();
  const second = await launch();
  await expect(second.page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('changes what the workbench is made of, as a theme or one by one', async ({ launch }) => {
  const { page, crash } = await launch();
  const html = page.locator('html');
  const look = (attribute: string, value: string) =>
    expect(html).toHaveAttribute(`data-${attribute}`, value);
  await page.keyboard.press('Control+,');
  await page.getByRole('radio', { name: 'Amplifier' }).check({ force: true });
  await look('frame', 'vinyl');
  await look('mat', 'red');
  await page.getByRole('group', { name: 'Mat' }).getByText('Black').click();
  await look('frame', 'vinyl');
  await look('mat', 'black');
  await expect(page.getByText('This is your own mix.')).toBeVisible();
  // Settings are written shortly after they change.
  await page.waitForTimeout(500);
  await crash();

  const again = await launch();
  await expect(again.page.locator('html')).toHaveAttribute('data-mat', 'black');
});

test('restarts the core when it stops', async ({ launch }) => {
  const { electron, page } = await launch();
  await page.keyboard.press('Control+,');
  await expect(page.getByText(/running \(/)).toBeVisible();
  await electron.evaluate(({ app }) => {
    const core = app.getAppMetrics().find((process) => process.name === 'LiveBench core');
    if (core) process.kill(core.pid, 'SIGKILL');
  });
  await expect(page.getByText('The simulation was restarted')).toBeVisible();
  await expect(page.getByText(/running \(/)).toBeVisible();
});

test('leaves nothing running after it is closed', async ({ launch }) => {
  const { electron } = await launch();
  const ids = await electron.evaluate(({ app }) => app.getAppMetrics().map(({ pid }) => pid));
  expect(ids.length).toBeGreaterThan(2);
  await electron.close();
  const isRunning = (pid: number) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  // An update cannot replace files that are still in use.
  await expect.poll(() => ids.filter(isRunning)).toEqual([]);
});

test('gives the page no access to Node', async ({ launch }) => {
  const { page } = await launch();
  expect(await page.evaluate(() => [typeof globalThis.process, typeof globalThis.require])).toEqual(
    ['undefined', 'undefined'],
  );
});

const circuit = (id = 'test') =>
  JSON.stringify({
    format: 'livebench',
    version: 1,
    id,
    title: 'Test',
    parts: {},
    junctions: {},
    wires: {},
    notes: {},
  });

test('panels keep their size from one circuit to the next', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const width = async (tab: string) => {
    const group = page.locator('.dv-groupview', { has: page.getByRole('tab', { name: tab }) });
    return (await group.boundingBox())?.width ?? 0;
  };
  await expect.poll(() => width('Parts')).toBeGreaterThan(0);
  const [parts, inspector] = [await width('Parts'), await width('Inspector')];
  for (const tab of ['Challenge', 'Inspector', 'Challenge', 'Inspector']) {
    // Makes the layout worth saving again.
    await page.getByRole('tab', { name: tab }).click();
    await page.waitForTimeout(300);
    await page.keyboard.press('Control+n');
    await page.waitForTimeout(300);
  }
  expect(Math.abs((await width('Parts')) - parts)).toBeLessThan(1);
  expect(Math.abs((await width('Inspector')) - inspector)).toBeLessThan(1);
});

test('side panels that were saved too narrow are widened', async ({ launch, folder }) => {
  const path = join(folder, 'data', 'settings.json');
  const layout = async () => JSON.parse(await readFile(path, 'utf8'))['layout.panels'];
  const first = await launch();
  await first.page.getByRole('button', { name: 'New circuit' }).click();
  await first.page.getByRole('tab', { name: 'Challenge' }).click();
  await expect.poll(() => layout().catch(() => null)).toBeTruthy();
  await first.crash();

  const settings = JSON.parse(await readFile(path, 'utf8'));
  const columns = settings['layout.panels'].grid.root.data;
  columns.at(0).size = 190;
  columns.at(-1).size = 255;
  await writeFile(path, JSON.stringify(settings));

  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const width = async (tab: string) => {
    const group = page.locator('.dv-groupview', { has: page.getByRole('tab', { name: tab }) });
    return Math.round((await group.boundingBox())?.width ?? 0);
  };
  await expect.poll(() => width('Parts')).toBeGreaterThanOrEqual(240);
  await expect.poll(() => width('Inspector')).toBeGreaterThanOrEqual(300);
});

test('Space runs the circuit after a click on a tab', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.getByRole('tab', { name: 'Challenge' }).click();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

test('one press of Escape closes the settings', async ({ launch }) => {
  const { page } = await launch();
  await page.keyboard.press('Control+,');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings).toBeVisible();
  // Long enough for a tooltip.
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
});
