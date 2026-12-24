import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** A campaign with one passed challenge, in a chosen folder. */
async function setUp(folder: string): Promise<string> {
  const root = join(folder, 'Sync/LiveBench');
  // The app would find the folders of tests that run beside this one, if they shared a device.
  const device = basename(folder);
  const files = {
    [join(folder, 'data/settings.json')]: {
      'folder.path': root,
      'device.name': device,
    },
    [join(root, `Campaign/Progress/${device}.json`)]: {
      format: 'livebench-campaign',
      version: 1,
      events: [{ id: 'a', at: 1, kind: 'passed', skill: 'close-the-loop', reward: 15 }],
    },
  };
  await mkdir(join(root, 'Circuits'), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(content));
  }
  return root;
}

async function openChallenge(page: Page, isBegun = false): Promise<void> {
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page
    .locator('.skill')
    .getByRole('button', { name: isBegun ? 'Continue' : 'Go to the bench' })
    .click();
  await expect(page.getByRole('heading', { name: 'Goals' })).toBeVisible();
}

/** Changes the open challenge: a resistor in the middle of the view. */
async function addResistor(page: Page): Promise<void> {
  const box = await page.locator('.ws-canvas canvas').boundingBox();
  if (!box) throw new Error('There is no bench');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height * 0.8);
  await expect(page.locator('.ws-popup input')).toBeFocused();
  await page.keyboard.type('resistor');
  await page.keyboard.press('Enter');
  await expect(page.locator('.ws-popup')).toHaveCount(0);
}

const resistors = async (root: string) => {
  const text = await readFile(join(root, 'Campaign/Set the current.livebench'), 'utf8');
  return Object.values<{ type: string }>(JSON.parse(text).parts).filter(
    ({ type }) => type === 'resistor',
  ).length;
};

test('a campaign goes on when its folder is moved in the middle of a challenge', async ({
  launch,
  folder,
}) => {
  const old = await setUp(folder);
  const now = join(folder, 'Electronics/LiveBench');
  const first = await launch();
  await openChallenge(first.page);
  const before = await resistors(old);
  await addResistor(first.page);
  // Windows does not let anybody move a folder that is in use, but it can be copied and deleted.
  await mkdir(dirname(now));
  if (process.platform === 'win32') {
    await cp(old, now, { recursive: true });
    await rm(old, { recursive: true, maxRetries: 10, retryDelay: 100 });
  } else await rename(old, now);

  await first.page.keyboard.press('Control+s');
  await expect(first.page.getByText('has moved, and was found again')).toBeVisible();
  await expect.poll(() => resistors(now)).toBe(before + 1);
  await first.electron.close();
  expect(await readdir(join(folder, 'Sync'))).toEqual([]);

  // And from the next start on, as if it had always been there.
  const { page } = await launch();
  await expect(page.getByText('1 of 36 skills, $15 to spend')).toBeVisible();
  await openChallenge(page, true);
  await expect(page.getByText('not saved')).toHaveCount(0);
  await expect(page.getByText('starts afresh')).toHaveCount(0);
  expect(await resistors(now)).toBe(before + 1);
});

test('another folder can be chosen in the middle of a challenge', async ({ launch, folder }) => {
  const old = await setUp(folder);
  await mkdir(join(folder, 'Electronics'));
  const now = join(folder, 'Electronics/LiveBench');
  const { page, chooseFile, command } = await launch();
  await openChallenge(page);
  const before = await resistors(old);
  await chooseFile(join(folder, 'Electronics'));
  await command('Choose LiveBench folder');
  await expect.poll(() => resistors(now).catch(() => null)).toBe(before);
  await addResistor(page);
  await page.keyboard.press('Control+s');
  await expect.poll(() => resistors(now)).toBe(before + 1);
  expect(await resistors(old)).toBe(before);
});

test('says when the folder is gone, keeps what is done meanwhile and goes on when it is found', async ({
  launch,
  folder,
}) => {
  const old = await setUp(folder);
  // Out of sight for the search.
  const hidden = join(folder, '.hidden/LiveBench');
  await mkdir(dirname(hidden));
  await rename(old, hidden);
  const { page, chooseFile } = await launch();
  await expect(page.getByText(`${old} is not there.`, { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campaign' })).toHaveCount(0);
  expect(await readdir(join(folder, 'Sync'))).toEqual([]);

  await chooseFile(hidden);
  await page.getByRole('main').getByRole('button', { name: 'Find it…' }).click();
  await expect(page.getByText('1 of 36 skills, $15 to spend')).toBeVisible();
  await openChallenge(page);
});

test('a challenge whose circuit is missing starts afresh and says so', async ({
  launch,
  folder,
}) => {
  const root = await setUp(folder);
  const first = await launch();
  await openChallenge(first.page);
  await expect(first.page.getByText('starts afresh')).toHaveCount(0);
  await first.electron.close();
  await rm(join(root, 'Campaign/Set the current.livebench'));
  const { page } = await launch();
  await openChallenge(page, true);
  await expect(page.getByText('"Set the current" starts afresh')).toBeVisible();
});
