import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

const CIRCUIT = 'Set the current.livebench';

/** A chosen folder with one passed challenge and a circuit of the user's own. */
async function setUp(folder: string): Promise<string> {
  const root = join(folder, 'LiveBench');
  await mkdir(join(root, 'Circuits'), { recursive: true });
  await mkdir(join(root, 'Campaign/Progress'), { recursive: true });
  await mkdir(join(folder, 'data'), { recursive: true });
  await writeFile(
    join(folder, 'data/settings.json'),
    JSON.stringify({ 'folder.path': root, 'device.name': 'this-computer' }),
  );
  await writeLog(root, 'this-computer', [
    { id: 'a', at: 1, kind: 'passed', skill: 'close-the-loop', reward: 15 },
  ]);
  await writeFile(join(root, 'Circuits/My amp.livebench'), '{}');
  return root;
}

const writeLog = (root: string, device: string, events: object[]) =>
  writeFile(
    join(root, `Campaign/Progress/${device}.json`),
    JSON.stringify({ format: 'livebench-campaign', version: 1, events }),
  );

const parts = async (path: string) =>
  Object.keys(JSON.parse(await readFile(path, 'utf8')).parts).length;

const circuitsIn = async (path: string) =>
  (await readdir(path).catch(() => [])).filter((name) => name.endsWith('.livebench'));

async function openChallenge(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(page.getByRole('heading', { name: 'Goals' })).toBeVisible();
}

/** Changes the open challenge: a resistor in the lower part of the view, `across` from the left. */
async function addResistor(page: Page, across = 0.5): Promise<void> {
  const box = await page.locator('.ws-canvas canvas').boundingBox();
  if (!box) throw new Error('There is no bench');
  await page.mouse.dblclick(box.x + box.width * across, box.y + box.height * 0.8);
  await expect(page.locator('.ws-popup input')).toBeFocused();
  await page.keyboard.type('resistor');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ws-popup')).toHaveCount(0);
}

test('a challenge that was begun can be continued or restarted', async ({ launch, folder }) => {
  const root = await setUp(folder);
  const file = join(root, 'Campaign', CIRCUIT);
  const { page } = await launch();
  await openChallenge(page);
  const given = await parts(file);
  await addResistor(page);

  const details = page.locator('.skill');
  await page.locator('.challenge').getByRole('button', { name: 'Skill tree' }).click();
  await details.getByRole('button', { name: 'Continue' }).click();
  await page.keyboard.press('Control+s');
  await expect.poll(() => parts(file)).toBe(given + 1);

  // One more change, not saved yet: it belongs to the earlier circuit too.
  await addResistor(page, 0.25);
  await page.locator('.challenge').getByRole('button', { name: 'Skill tree' }).click();
  await details.getByRole('button', { name: 'Restart' }).click();
  await expect(page.getByText('You have a new bench for this challenge')).toBeVisible();
  expect(await parts(file)).toBe(given);
  expect(await parts(join(root, 'Older versions', CIRCUIT))).toBe(given + 2);
  await expect(page.getByText('starts afresh')).toHaveCount(0);

  await page.getByRole('button', { name: 'Open the earlier one' }).click();
  await expect(page.locator('.challenge').getByRole('heading', { name: 'Goals' })).toBeVisible();
  await expect(page.getByText('could not be opened')).toHaveCount(0);
});

test('a passed challenge can be solved again from the start', async ({ launch, folder }) => {
  await setUp(folder);
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Close the loop, passed' }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  const panel = page.locator('.challenge');
  const conclusions = panel.getByRole('heading', { name: 'What you have shown' });
  await expect(conclusions).toBeVisible();
  await expect(panel.getByLabel('Not tested')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Restart this challenge' }).click();
  await expect(conclusions).toHaveCount(0);
  await expect(panel.getByLabel('Not tested')).not.toHaveCount(0);
});

test('progress can be reset, also with a challenge open', async ({ launch, folder }) => {
  const root = await setUp(folder);
  const first = await launch();
  await openChallenge(first.page);
  await addResistor(first.page);
  await first.command('Reset campaign progress');
  const dialog = first.page.getByRole('dialog');
  await expect(dialog).toContainText('1 skill');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(first.page.getByText('1 of 39 skills')).toBeVisible();
  expect(await circuitsIn(join(root, 'Campaign'))).toEqual([CIRCUIT]);

  await first.page.getByRole('button', { name: 'Reset progress…' }).click();
  await dialog.getByRole('button', { name: 'Reset progress' }).click();
  await expect(first.page.getByText('0 of 39 skills')).toBeVisible();
  await expect(first.page.getByRole('button', { name: 'Start screen' })).toBeVisible();
  expect(await circuitsIn(join(root, 'Campaign'))).toEqual([]);
  expect(await circuitsIn(join(root, 'Older versions'))).toEqual([CIRCUIT]);
  expect(await circuitsIn(join(root, 'Circuits'))).toEqual(['My amp.livebench']);
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();

  const { page } = await launch();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('0 of 39 skills')).toBeVisible();
  // What was begun after the reset stays.
  await expect(page.locator('.skill').getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(await circuitsIn(join(root, 'Campaign'))).toEqual(['Close the loop.livebench']);
});

test('a reset on another device holds here, also for what it had not seen', async ({
  launch,
  folder,
}) => {
  const root = await setUp(folder);
  const { page } = await launch();
  await openChallenge(page);
  await addResistor(page);
  await writeLog(root, 'other-computer', [{ id: 'r', at: 0, run: 1, kind: 'reset' }]);
  await expect(page.getByText('Your campaign was reset on another device')).toBeVisible();
  await expect.poll(() => circuitsIn(join(root, 'Older versions'))).toEqual([CIRCUIT]);
  expect(await circuitsIn(join(root, 'Campaign'))).toEqual([]);

  // A circuit from before the reset that syncs late must not come back as the present one.
  const late = { id: 'x', title: 'x', campaign: { skill: 'close-the-loop' }, parts: {} };
  await writeFile(join(root, 'Campaign/Close the loop.livebench'), JSON.stringify(late));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('0 of 39 skills')).toBeVisible();
  await page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  expect(await parts(join(root, 'Campaign/Close the loop.livebench'))).toBeGreaterThan(0);
});
