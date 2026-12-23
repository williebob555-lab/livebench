import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { skills } from '../../../packages/campaign/src/content/index.ts';
import { test } from './app.ts';

test('listen', async ({ launch, folder }) => {
  test.setTimeout(600000);
  const dir = join(folder, 'data/bench/Campaign/Progress');
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'laptop.json'),
    JSON.stringify({
      format: 'livebench-campaign',
      version: 1,
      events: skills.map((s, n) => ({
        id: 'e' + n,
        at: n + 1,
        kind: 'passed',
        skill: s.id,
        reward: 5,
      })),
    }),
  );
  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  for (const id of (
    process.env.IDS ?? 'let-the-music-through,save-the-tweeter,share-the-work,one-octave-down'
  ).split(',')) {
    const s = skills.find((x) => x.id === id)!;
    const b = page.getByRole('button', { name: `${s.title}, passed`, exact: true });
    await b.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /Open your circuit/ }).click();
    await page.getByRole('heading', { name: s.title, exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Connect my speakers' }).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `/tmp/shots/listen-${id}.png` });
    await page.getByRole('button', { name: 'Skill tree' }).last().click();
    await page.waitForTimeout(400);
  }
});
