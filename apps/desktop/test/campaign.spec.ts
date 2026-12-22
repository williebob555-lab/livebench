import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './app.ts';

const FOLDER = 'data/bench/Campaign';

const log = (...skills: string[]) =>
  JSON.stringify({
    format: 'livebench-campaign',
    version: 1,
    events: skills.map((skill, at) => ({ id: skill, at, kind: 'passed', skill, reward: 15 })),
  });

test('a solved challenge pays, unlocks the next one and is remembered', async ({
  launch,
  folder,
}) => {
  const first = await launch();
  await first.page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(first.page.getByRole('button', { name: 'Set the current, locked' })).toBeVisible();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();

  // Nothing is connected yet, so the lamp stays dark.
  await first.page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(first.page.getByLabel('Not met')).toHaveCount(1);
  await first.electron.close();

  // Wire it up as the bench would save it.
  const path = join(folder, FOLDER, 'Close the loop.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['battery', 'plus'], ['switch', 'a']);
  wire('w2', ['switch', 'b'], ['lamp', 'a']);
  wire('w3', ['lamp', 'b'], ['battery', 'minus']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Go to the bench' }).click();
  // The bench runs the same circuit live.
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Time in the circuit')).toHaveText(/^[1-9].*\ss$/);
  await page.getByRole('button', { name: 'Test my circuit' }).click();
  await expect(page.getByRole('dialog', { name: 'Passed: Close the loop' })).toBeVisible();
  await page.getByRole('button', { name: 'See what opened' }).click();
  await expect(page.getByRole('button', { name: 'Set the current, open' })).toBeVisible();
  await expect(page.getByText('$15', { exact: true }).first()).toBeVisible();
  const [name = ''] = await readdir(join(folder, FOLDER, 'Progress'));
  expect(await readFile(join(folder, FOLDER, 'Progress', name), 'utf8')).toContain(
    'close-the-loop',
  );
});

test('progress made on another device appears by itself', async ({ launch, folder }) => {
  const progress = join(folder, FOLDER, 'Progress');
  const { page } = await launch();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await mkdir(progress, { recursive: true });
  await writeFile(
    join(progress, 'laptop.json'),
    log('close-the-loop', 'set-the-current', 'split-the-voltage', 'let-the-music-through'),
  );
  // All five paths are open at once.
  for (const name of [
    'One way only',
    'Take the edge off',
    'Small moves big',
    'Clip the tops',
    'Save the tweeter',
  ]) {
    await expect(page.getByRole('button', { name: `${name}, open` })).toBeVisible();
  }
  await page.getByRole('radio', { name: 'Shop' }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'Handheld meter' })
    .getByRole('button', { name: 'Buy' })
    .click();
  await expect(page.getByText('$0', { exact: true })).toBeVisible();
});
