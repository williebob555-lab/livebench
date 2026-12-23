import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** Pixels per grid unit at 100 %. */
const UNIT = 24;

/** Opens an empty circuit and works on its bench in grid units, measured from the middle. */
async function openBench(page: Page) {
  await page.getByRole('button', { name: 'New circuit' }).click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('The bench has no size');
  const centre = { x: Math.floor(box.width / 2), y: Math.floor(box.height / 2) };
  const at = (x: number, y: number) =>
    [box.x + centre.x + x * UNIT, box.y + centre.y + y * UNIT] as const;
  return {
    async add(name: string, x: number, y: number) {
      await page.mouse.dblclick(...at(x, y));
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
    },
    async drag(from: [number, number], to: [number, number]) {
      await page.mouse.move(...at(...from));
      await page.mouse.down();
      await page.mouse.move(...at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2), { steps: 3 });
      await page.mouse.move(...at(...to), { steps: 3 });
      await page.mouse.up();
    },
    click: (x: number, y: number) => page.mouse.click(...at(x, y)),
  };
}

test('a circuit is built with the mouse and taken back with undo', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');

  await bench.add('resistor', -3, -3);
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('R1');
  await bench.add('2n3904', 5, -3);
  await expect(inspector.getByRole('combobox', { name: 'Type' })).toHaveValue('2N3904');

  // From the resistor's right end to the transistor's base.
  await bench.drag([-1, -3], [3, -3]);
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('2 parts on the bench');
  await expect(inspector).toContainText('R1: A is not connected');
  await expect(inspector).not.toContainText('R1: B is not connected');
  await expect(inspector).not.toContainText('Q1: Base is not connected');

  // Deleting the wire and undoing that brings the connection back.
  await bench.click(1, -3);
  await expect(inspector.getByRole('heading', { name: 'Wire' })).toBeVisible();
  await page.keyboard.press('Delete');
  await expect(inspector).toContainText('R1: B is not connected');
  await page.keyboard.press('Control+z');
  await expect(inspector).not.toContainText('R1: B is not connected');
});

test('a wire dropped in the open offers a part, which it runs into', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('resistor', -4, -3);
  await bench.drag([-2, -3], [2, -3]);
  await page.keyboard.type('capacitor');
  await page.keyboard.press('Enter');
  await expect(inspector.getByRole('textbox', { name: 'Name' })).toHaveValue('C1');
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('C1: B is not connected');
  await expect(inspector).not.toContainText('C1: A is not connected');
});

test('text fields keep their own editing keys', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  await bench.add('resistor', 0, -3);
  const search = page.getByPlaceholder('Find a part');
  await search.fill('diode');
  await search.press('Control+a');
  await search.press('Delete');
  await expect(search).toHaveValue('');
  await expect(page.locator('.ws-inspector')).toContainText('Resistor');
});

test('parts plugged into one column of a breadboard are connected', async ({ launch }) => {
  const { page } = await launch();
  const bench = await openBench(page);
  const inspector = page.locator('.ws-inspector');
  await bench.add('breadboard', 0, 0);
  await bench.add('resistor', 0, 4);
  await bench.add('led', 4, 5);
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('3 parts on the bench');
  await expect(inspector).not.toContainText('not connected');

  // Standing upright in one column, the strip joins both of its ends.
  await bench.click(0, 4);
  await page.keyboard.press('r');
  await page.keyboard.press('Escape');
  await expect(inspector).toContainText('R1 has two pins in one strip');
});

test('tabs along the parts list lead to each kind of part', async ({ launch }) => {
  const { page } = await launch();
  await openBench(page);
  const tab = page.getByRole('navigation', { name: 'Kinds of parts' }).getByRole('button', {
    name: 'Audio',
  });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('button', { name: 'Guitar pickup' })).toBeInViewport();
});
