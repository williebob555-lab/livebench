import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

const lowPass = join(import.meta.dirname, 'circuits/Low-pass filter.livebench');

/** The time shown, in seconds. */
async function time(page: Page): Promise<number> {
  const text = await page.getByLabel('Time in the circuit').innerText();
  const [, value = 'NaN', prefix = ''] = /^(−?[\d.,\s]+)\s*([a-zµ]?)s$/.exec(text) ?? [];
  const scale = { '': 1, m: 1e-3, µ: 1e-6, n: 1e-9 }[prefix] ?? Number.NaN;
  return Number(value.replaceAll(/[\s,]/g, '')) * scale;
}

test('time runs, stops, steps and runs backwards', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect.poll(() => time(page)).toBe(0);

  await button('Run').click();
  // Machines without a graphics card draw so slowly that time falls far behind.
  await expect.poll(() => time(page)).toBeGreaterThan(0.1);
  await button('Pause').click();
  await expect(button('Run')).toBeVisible();
  const stopped = await time(page);
  await page.waitForTimeout(200);
  expect(await time(page)).toBe(stopped);

  await page.getByRole('combobox', { name: 'Step' }).selectOption({ label: '10 ms' });
  await button('Step forward').click();
  await expect.poll(() => time(page)).toBeCloseTo(stopped + 0.01, 3);
  await button('Step back').click();
  await expect.poll(() => time(page)).toBeCloseTo(stopped, 3);

  await button('Run backwards').click();
  await expect.poll(() => time(page)).toBeLessThan(stopped * 0.7);
  // It stops by itself where time began.
  await expect.poll(() => time(page)).toBe(0);
  await expect(button('Run')).toBeVisible();
});

test('starts over at zero, running or not', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => time(page)).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Start over' }).click();
  // It goes on running, from the beginning.
  await expect.poll(() => time(page)).toBeLessThan(0.9);
  await expect.poll(() => time(page)).toBeGreaterThan(0.1);
  await page.keyboard.press('Space');
  await page.keyboard.press('Home');
  await expect.poll(() => time(page)).toBe(0);
  await page.waitForTimeout(200);
  expect(await time(page)).toBe(0);
});

test('the timeline zooms finely, can be dragged and takes typed times', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => time(page)).toBeGreaterThan(1);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: 'Show all recorded time' }).click();

  const timeline = page.getByRole('slider', { name: 'Timeline' });
  const box = await timeline.boundingBox();
  if (!box) throw new Error('The timeline is not visible');
  const point = (share: number) => page.mouse.move(box.x + share * box.width, box.y + 20);
  await point(0.5);
  await page.mouse.down();
  const middle = await time(page);
  await point(0.25);
  await expect.poll(() => time(page)).toBeLessThan(middle);
  await page.mouse.up();
  const chosen = await time(page);

  // Zoomed in on that moment, the same distance is a much smaller step in time.
  for (let i = 0; i < 30; i += 1) await page.mouse.wheel(0, -100);
  await expect(page.getByRole('combobox', { name: 'Step' })).toContainText(/One mark: \d+\s[mµ]s/);
  await page.mouse.down();
  await point(0.5);
  await page.mouse.up();
  const moved = (await time(page)) - chosen;
  expect(moved).toBeGreaterThan(0);
  expect(moved).toBeLessThan(0.05);

  await page.getByLabel('Time in the circuit').click();
  await page.getByRole('textbox', { name: 'Go to a time' }).fill('250 ms');
  await page.keyboard.press('Enter');
  await expect.poll(() => time(page)).toBeCloseTo(0.25, 6);
});

test('takes parts with real tolerances from the drawer', async ({ launch }) => {
  const { electron, page, command } = await launch([lowPass]);
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  await command('tolerance');
  await expect(page.getByText('Parts now stray from their printed values')).toBeVisible();
  await page.keyboard.press('Control+,');
  await page.getByRole('button', { name: 'Take others' }).click();
  await expect(page.getByText('These are other parts now')).toBeVisible();
  await page.getByRole('switch', { name: 'Parts as they come from the drawer' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => time(page)).toBeGreaterThan(0.1);
  expect(problems).toEqual([]);
  await electron.close();
});

test('time controls keep their names in a narrow window', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  await page.setViewportSize({ width: 1024, height: 740 });
  await expect(page.getByRole('combobox', { name: 'Step' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Speed' })).toBeVisible();
});
