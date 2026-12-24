import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** Where it is on the bench of "Set the current". */
const LED: [number, number] = [0.75, 0.52];

const FOLDER = 'data/bench/Campaign';

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) });
};

/**
 * Finds a part with the pointer, whose card says what is under it, and selects it. The search begins
 * where the part is on most screens, as a share of the bench, because looking is slow.
 */
async function select(
  page: Page,
  name: string,
  [x, y]: [number, number],
  { isShown = true } = {},
): Promise<void> {
  const box = await page.locator('.ws-canvas canvas').boundingBox();
  if (!box) throw new Error('There is no bench');
  const card = page.locator('.ws-hover strong');
  const field = page.locator('.ws-inspector').getByRole('textbox', { name: 'Name', exact: true });
  const steps = Array.from({ length: 13 }, (_, step) => step - 6);
  const places = steps
    .flatMap((down) => steps.map((right) => ({ right, down })))
    .sort((a, b) => Math.hypot(a.right, a.down) - Math.hypot(b.right, b.down));
  for (const { right, down } of places) {
    const at = [box.x + box.width * x + right * 14, box.y + box.height * y + down * 14] as const;
    await page.mouse.move(...at);
    // The card follows the pointer a frame later, and on a slow machine even more so.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const title = (await card.isVisible()) ? await card.textContent() : '';
    if (!title?.startsWith(`${name},`) && !title?.startsWith(`${name} `)) continue;
    await page.mouse.click(...at);
    if (isShown) await expect(field).toHaveValue(name);
    return;
  }
  throw new Error(`There is no ${name} on the bench`);
}

test('the notepad calculates with the voltage that is really across the LED', async ({
  launch,
  folder,
}) => {
  // It starts the app twice.
  test.slow();
  const progress = join(folder, FOLDER, 'Progress');
  await mkdir(progress, { recursive: true });
  const events = [{ id: 'a', at: 0, kind: 'passed', skill: 'close-the-loop', reward: 15 }];
  await writeFile(
    join(progress, 'laptop.json'),
    JSON.stringify({ format: 'livebench-campaign', version: 1, events }),
  );
  const first = await launch();
  await first.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await first.page.getByRole('button', { name: 'Go to the bench' }).click();
  await expect(first.page.getByRole('heading', { name: 'Goals' })).toBeVisible();
  await first.electron.close();
  const path = join(folder, FOLDER, 'Set the current.livebench');
  const circuit = JSON.parse(await readFile(path, 'utf8'));
  circuit.parts.r = {
    id: 'r',
    type: 'resistor',
    name: 'R1',
    at: { x: 8, y: -4 },
    rotation: 0,
    mirrored: false,
    params: { resistance: 2200 },
  };
  const wire = (id: string, from: string[], to: string[]) => {
    const [a, b] = [from, to].map(([part, terminal]) => ({ part, terminal }));
    circuit.wires[id] = { id, from: a, to: b, via: [] };
  };
  wire('w1', ['battery', 'plus'], ['r', 'a']);
  wire('w2', ['r', 'b'], ['led', 'anode']);
  await writeFile(path, JSON.stringify(circuit));

  const { page } = await launch();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('.skill').getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.getByText('Inspector', { exact: true }).click();
  await select(page, 'LED', LED);

  // The value is picked from the part, and the challenge is back in view after that.
  const goals = page.getByRole('heading', { name: 'Goals' });
  await page.getByText('Challenge', { exact: true }).click();
  await expect(goals).toBeVisible();
  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await notes.fill('');
  await page.keyboard.type('R = (9V - ');
  await select(page, 'LED', LED);
  await expect(page.getByText('Click a value to use it in the notepad.')).toBeVisible();
  await shot(page, 'picking');
  const across = page.locator('.ws-facts').getByRole('button').first();
  await across.click();
  await expect(notes).toHaveValue('R = (9V - LED.V');
  await expect(notes).toBeFocused();
  await shot(page, 'picked');
  await expect(goals).toBeVisible();
  await page.keyboard.type(') / 10mA');
  await expect(notes).toHaveValue('R = (9V - LED.V) / 10mA');
  const result = page.getByRole('button', { name: /^Copy 7\d\d.Ω$/ });
  await expect(result).toBeVisible();
  const before = await result.textContent();

  // Without a calculation that waits for a value, a click on a part leaves the challenge in view.
  await select(page, 'LED', LED, { isShown: false });
  await expect(goals).toBeVisible();

  // By pointing at the reading, on a line of its own.
  await page.getByText('Inspector', { exact: true }).click();
  await notes.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await across.click();
  await expect(notes).toHaveValue('R = (9V - LED.V) / 10mA\nLED.V');
  await expect(page.getByRole('button', { name: /^Copy 1\.\d+.V$/ })).toBeVisible();
  await page.keyboard.type(' = 5V');
  await expect(page.getByText('not equal')).toBeVisible();
  await notes.fill('R = (9V - LED.V) / 10mA');

  // With another current, the LED has another voltage, and the result follows.
  // On a small screen, the notepad lies over the resistor.
  await page.keyboard.press('Control+e');
  await expect(notes).toBeHidden();
  await select(page, 'R1', [0.47, 0.36]);
  await page.keyboard.press('Control+e');
  await expect(notes).toBeFocused();
  const resistance = page.locator('.ws-inspector').getByRole('textbox', { name: 'Resistance' });
  await resistance.fill('330');
  await resistance.press('Enter');
  await expect.poll(() => result.textContent()).not.toBe(before);
  await shot(page, 'live');

  // In the setting of a part it is the number of this moment, and the part does not chase it.
  await resistance.fill('(9V - LED.V) / 10mA');
  await resistance.press('Enter');
  await expect(page.getByText('LED.V is measured and changes')).toBeVisible();
  await expect(resistance).toHaveValue(/^7\d\d(\.\d)?.Ω$/);
  await expect(page.getByText('Follows')).toBeHidden();
  await shot(page, 'number-of-this-moment');

  // Kept as a number, it no longer moves.
  await page.getByRole('button', { name: 'Keep the number of LED.V' }).click();
  await expect(notes).toHaveValue(/^R = \(9V - 1\.\d+ V\) \/ 10mA$/);
  await page.keyboard.press('Control+z');
  await expect(notes).toHaveValue('R = (9V - LED.V) / 10mA');
});

test('a setting follows another part', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  const places = { R1: { x: 120, y: 300 }, R2: { x: 120, y: 450 } };
  for (const position of Object.values(places)) {
    await canvas.dblclick({ position });
    await page.keyboard.type('resistor');
    await page.keyboard.press('Enter');
  }
  const inspector = page.locator('.ws-inspector');
  const resistance = inspector.getByRole('textbox', { name: 'Resistance' });
  const name = inspector.getByRole('textbox', { name: 'Name', exact: true });
  await expect(name).toHaveValue('R2');

  // Picked from the other part, while the formula waits for it.
  await resistance.fill('=2*');
  await canvas.click({ position: places.R1 });
  await expect(name).toHaveValue('R1');
  const formula = inspector.getByRole('textbox', { name: 'R2 resistance' });
  await expect(formula).toHaveValue('=2*');
  await inspector.getByRole('button', { name: 'Resistance', exact: true }).click();
  await expect(formula).toHaveValue('=2*R1.R');
  await expect(formula).toBeFocused();
  await shot(page, 'formula');
  await page.keyboard.press('Enter');
  await expect(name).toHaveValue('R2');
  await expect(inspector.getByText('Follows 2*R1.R')).toBeVisible();
  await canvas.click({ position: places.R1 });
  await expect(name).toHaveValue('R1');
  await resistance.fill('4k7');
  await resistance.press('Enter');
  await canvas.click({ position: places.R2 });
  await expect(name).toHaveValue('R2');
  await expect(resistance).toHaveValue(/^9\.4.kΩ$/);
  await shot(page, 'link');

  // The formula is there to change, and one that cannot work says why.
  await resistance.click();
  await expect(resistance).toHaveValue('= 2*R1.R');
  await resistance.fill('= R2 + 5');
  await expect(resistance).toHaveAttribute('aria-invalid', 'true');
  await resistance.press('Enter');
  await expect(page.getByText('follow each other in a circle')).toBeVisible();
  await expect(resistance).toHaveValue(/^9\.4.kΩ$/);
  await inspector.getByRole('button', { name: 'Unlink' }).click();
  await expect(inspector.getByText('Follows')).toBeHidden();
  await expect(resistance).toHaveValue(/^9\.4.kΩ$/);

  // Begun with the button, and given up.
  await inspector
    .getByRole('button', { name: 'Use the value of another part as resistance' })
    .click();
  await canvas.click({ position: places.R1 });
  await expect(formula).toHaveValue('= ');
  await page.keyboard.press('Escape');
  await expect(formula).toBeHidden();
  await expect(name).toHaveValue('R2');
  await expect(inspector.getByText('Follows')).toBeHidden();

  // From the small window at the part, which closes for that.
  await canvas.dblclick({ position: places.R2 });
  const popup = page.locator('.ws-popup').getByRole('textbox', { name: 'Resistance' });
  await popup.pressSequentially('=');
  await canvas.click({ position: places.R1 });
  await expect(popup).toBeHidden();
  await inspector.getByRole('button', { name: 'Resistance', exact: true }).click();
  await inspector.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(name).toHaveValue('R2');
  await expect(inspector.getByText('Follows R1.R')).toBeVisible();
  await inspector.getByRole('button', { name: 'Unlink' }).click();
  await resistance.fill('9k4');
  await resistance.press('Enter');

  // Dragged by its name onto the other part.
  const from = await inspector
    .getByRole('button', { name: 'Resistance', exact: true })
    .boundingBox();
  const bench = await canvas.boundingBox();
  if (!from || !bench) throw new Error('There is nothing to drag');
  await page.mouse.move(from.x + 10, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(bench.x + places.R1.x, bench.y + places.R1.y, { steps: 5 });
  await expect(page.locator('.lb-value-ghost')).toContainText('to R1');
  await page.mouse.up();
  await canvas.click({ position: places.R1 });
  await expect(name).toHaveValue('R1');
  await expect(inspector.getByText('Follows R2.R')).toBeVisible();
  await expect(resistance).toHaveValue(/^9\.4.kΩ$/);
});
