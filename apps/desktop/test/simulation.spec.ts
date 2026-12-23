import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

const lowPass = join(import.meta.dirname, 'circuits/Low-pass filter.livebench');

const litLed = join(import.meta.dirname, 'circuits/Lit LED.livebench');

/** The time shown, in seconds. */
async function time(page: Page): Promise<number> {
  const text = await page.getByLabel('Time in the circuit').innerText();
  const [, value = 'NaN', prefix = ''] = /^(−?[\d.,\s]+)\s*([a-zµ]?)s$/.exec(text) ?? [];
  const scale = { '': 1, m: 1e-3, µ: 1e-6, n: 1e-9 }[prefix] ?? Number.NaN;
  return Number(value.replaceAll(/[\s,]/g, '')) * scale;
}

/**
 * Records 0.3 s in steps. A machine without a graphics card needs far longer than that to let the
 * same time run by.
 */
async function record(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'Step' }).selectOption({ label: '100 ms' });
  for (const end of [0.1, 0.2, 0.3]) {
    await page.getByRole('button', { name: 'Step forward' }).click();
    await expect.poll(() => time(page)).toBeCloseTo(end, 3);
  }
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

test('Space runs the circuit after a click on a tab', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  // The key does nothing until the circuit is loaded.
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
  await page.getByRole('tab', { name: 'Inspector' }).click();
  await page.keyboard.press('Space');
  await expect.poll(() => time(page)).toBeGreaterThan(0);
});

test('starts over at zero, running or not', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  await record(page);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  await page.getByRole('button', { name: 'Start over' }).click();
  // It goes on running, from the beginning.
  await expect.poll(() => time(page), { intervals: [20] }).toBeLessThan(0.3);
  await expect.poll(() => time(page)).toBeGreaterThan(0);
  await page.keyboard.press('Space');
  await page.keyboard.press('Control+Home');
  await expect.poll(() => time(page)).toBe(0);
  await page.waitForTimeout(200);
  expect(await time(page)).toBe(0);
});

test('the timeline zooms finely, can be dragged and takes typed times', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  // Without gliding, the timeline is where it belongs as soon as something is pressed.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await record(page);
  await page.getByRole('combobox', { name: 'Step' }).selectOption({ index: 0 });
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
  for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -300);
  await expect(page.getByRole('combobox', { name: 'Step' })).toContainText(/One mark: \d+\s[mµ]s/);
  await page.mouse.down();
  await point(0.5);
  await page.mouse.up();
  // The core answers a moment after the pointer has moved.
  await expect.poll(() => time(page)).toBeGreaterThan(chosen);
  expect(await time(page)).toBeLessThan(chosen + 0.01);

  await page.getByLabel('Time in the circuit').click();
  await page.getByRole('textbox', { name: 'Go to a time' }).fill('150 ms');
  await page.keyboard.press('Enter');
  await expect.poll(() => time(page)).toBeCloseTo(0.15, 6);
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

test('an LED stays lit while the value of another part changes', async ({ launch }) => {
  const { page } = await launch([litLed]);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => time(page)).toBeGreaterThan(0.1);

  const canvas = page.locator('.ws-canvas canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The bench has no size');
  // R2 is the rightmost part. Where it is depends on the cards over the bench.
  const name = page.getByRole('textbox', { name: 'Name' });
  await expect(async () => {
    for (let x = 0.9; x > 0.65; x -= 0.02) {
      await canvas.click({ position: { x: box.width * x, y: box.height * 0.53 } });
      if ((await name.count()) > 0) break;
    }
    await expect(name).toHaveValue('R2', { timeout: 500 });
  }).toPass();

  // Notes how red the LED is in every picture that the bench draws.
  await canvas.evaluate((bench: HTMLCanvasElement) => {
    const copy = document.createElement('canvas');
    copy.width = copy.height = 16;
    const context = copy.getContext('2d', { willReadFrequently: true });
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => {
      requestAnimationFrame(look);
      const [x, y, size] = [bench.width * 0.51, bench.height * 0.53, bench.width * 0.04];
      context?.clearRect(0, 0, 16, 16);
      context?.drawImage(bench, x - size / 2, y - size / 2, size, size, 0, 0, 16, 16);
      const pixels = Array.from(context?.getImageData(0, 0, 16, 16).data ?? []);
      const red = pixels.reduce((sum, value, i) => (i % 4 === 0 ? sum + value : sum), 0) / 256;
      // The browser drops the picture once it is on the screen, until the bench draws another.
      if (red > 0) seen.push(red);
    };
    look();
  });
  const resistance = page.getByRole('textbox', { name: 'Resistance' });
  for (let ohms = 1100; ohms <= 2000; ohms += 100) {
    await resistance.fill(String(ohms));
    await resistance.press('Enter');
    await page.waitForTimeout(100);
  }
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.length).toBeGreaterThan(20);
  expect(Math.min(...seen)).toBeGreaterThan(0.9 * Math.max(...seen));
});

test('the timeline still answers after time has rested', async ({ launch }) => {
  const { page } = await launch([lowPass]);
  await record(page);
  const timeline = page.getByRole('slider', { name: 'Timeline' });
  // Moving the pointer away also draws, so it stays where it is.
  await timeline.hover();
  const picture = () =>
    timeline.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  // By then, no new frames arrive any more.
  await page.waitForTimeout(4000);
  const before = await picture();
  await page.mouse.wheel(0, -400);
  await expect.poll(picture).not.toBe(before);
});
