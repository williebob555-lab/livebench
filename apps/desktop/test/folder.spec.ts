import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createDocument, serializeDocument } from '@livebench/document';
import { expect, test } from './app.ts';

const circuit = (title: string) => serializeDocument(createDocument(title));

test('works from a synced folder and keeps both versions of a conflict', async ({
  launch,
  folder,
}) => {
  const electronics = join(folder, 'Electronics');
  await mkdir(electronics);
  const { page, chooseFile } = await launch();
  await chooseFile(electronics);
  await page.getByRole('button', { name: 'Choose a folder…' }).click();
  await expect(page.getByText('Circuits that you save there appear here.')).toBeVisible();

  // The sync service brings a circuit.
  const circuits = join(electronics, 'LiveBench/Circuits');
  const path = join(circuits, 'Preamp.livebench');
  await writeFile(path, circuit('Preamp'));
  await page.getByRole('button', { name: /Preamp/ }).click();
  await expect(page.getByRole('heading', { name: 'Preamp' })).toBeVisible();

  // A newer version arrives while nothing was changed here.
  await writeFile(path, circuit('Preamp'));
  await expect(page.getByText('Updated to the newest version')).toBeVisible();

  // Another one arrives while there are changes here.
  await page.locator('.ws-canvas canvas').dblclick();
  await page.keyboard.type('resistor');
  await page.keyboard.press('Enter');
  await expect(page.getByText('not saved')).toBeVisible();
  const theirs = circuit('Preamp');
  await writeFile(path, theirs);
  await expect(page.getByText('was also changed on another device')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Another device had changed this circuit too')).toBeVisible();
  const names = await readdir(circuits);
  expect(names).toHaveLength(2);
  const other = names.find((name) => name.includes('other version')) ?? '';
  expect(await readFile(join(circuits, other), 'utf8')).toBe(theirs);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+w');
  await expect(page.getByText('Two devices changed this circuit')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'folder.png') });
  await page
    .getByRole('listitem')
    .filter({ hasText: /^Version 2/ })
    .getByRole('button', { name: 'Keep this one' })
    .click();
  await expect(page.getByText('Two devices changed this circuit')).toBeHidden();
  expect(await readFile(path, 'utf8')).toBe(theirs);
  expect(await readdir(join(electronics, 'LiveBench/Older versions'))).toHaveLength(1);
});

test('uses the same folder at the next start', async ({ launch, folder }) => {
  const first = await launch();
  await first.chooseFile(folder);
  await first.page.getByRole('button', { name: 'Choose a folder…' }).click();
  await expect(first.page.getByText('Circuits that you save there appear here.')).toBeVisible();
  await first.electron.close();
  await writeFile(join(folder, 'LiveBench/Circuits/Amp.livebench'), circuit('Amp'));
  const { page } = await launch();
  await page.getByRole('button', { name: /Amp/ }).click();
  await expect(page.getByRole('heading', { name: 'Amp' })).toBeVisible();
});
