import { join } from 'node:path';
import { expect, test } from './app.ts';

test('the notepad calculates, and its results go into parts', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  await canvas.dblclick({ position: { x: 120, y: 260 } });
  await page.keyboard.type('resistor');
  await page.keyboard.press('Enter');
  const inspector = page.locator('.ws-inspector');
  const resistance = inspector.getByRole('textbox', { name: 'Resistance' });
  await expect(resistance).toBeVisible();

  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await expect(notes).toBeFocused();
  await expect(page.getByRole('button', { name: /^Copy 159\.155.Hz$/ })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, 'notepad.png') });

  // With the mouse into the inspector.
  await notes.fill('Vin = 9V\nVin / 2mA');
  await page.getByRole('button', { name: /^Copy 4\.5.kΩ$/ }).click();
  await resistance.click();
  await page.keyboard.press('Control+v');
  await page.keyboard.press('Enter');
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);

  // With the keyboard onto the selected part on the bench. The part stays selected meanwhile.
  await notes.fill('3 * 820ohm');
  await notes.press('Control+Enter');
  await expect(page.getByRole('button', { name: /^Copy 2\.46.kΩ$/ })).toHaveAttribute(
    'data-copied',
    'true',
  );
  await page.keyboard.press('Control+e');
  await expect(notes).toBeHidden();
  await canvas.focus();
  await page.keyboard.press('Control+v');
  await expect(resistance).toHaveValue(/^2\.46.kΩ$/);
  await page.keyboard.press('Control+z');
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);

  // A value of another kind changes nothing and says why.
  await page.evaluate(() => navigator.clipboard.writeText('100 nF'));
  await page.keyboard.press('Control+v');
  await expect(page.getByText('100 nF does not fit R1')).toBeVisible();
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);

  // Parts that were copied after the value are what is pasted.
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(page.locator('.ws-mode')).toContainText('Click to put it down.');
});

test('the notepad keeps its page and its place', async ({ launch }) => {
  const { electron, page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.getByRole('button', { name: 'Notepad', exact: true }).click();
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await notes.fill('Order more 10k resistors');
  const handle = page.locator('.dv-floating-titlebar, .dv-void-container').last();
  const from = await handle.boundingBox();
  if (!from) throw new Error('The notepad has no handle');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 150, from.y + 90, { steps: 5 });
  await page.mouse.up();
  const place = await notes.boundingBox();

  // Dialogs open above it, so it cannot cover their buttons.
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  const covered = await page.locator('.notepad textarea').evaluate((field) => {
    const { left, top, width, height } = field.getBoundingClientRect();
    return !field.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  expect(covered).toBe(true);
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Notepad', exact: true }).click();
  await expect(notes).toBeHidden();
  await page.getByRole('button', { name: 'Notepad', exact: true }).click();
  await expect(notes).toHaveValue('Order more 10k resistors');
  const again = await notes.boundingBox();
  expect(Math.abs((again?.x ?? 0) - (place?.x ?? 0))).toBeLessThan(3);
  expect(Math.abs((again?.y ?? 0) - (place?.y ?? 0))).toBeLessThan(3);

  await electron.close();
  const second = await launch();
  await second.page.getByRole('button', { name: 'New circuit' }).click();
  await expect(second.page.getByRole('textbox', { name: 'Notes and calculations' })).toHaveValue(
    'Order more 10k resistors',
  );
});

test('the notepad solves equations and starts a line where it is clicked', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await notes.fill('5=I(10)');
  await expect(page.getByRole('button', { name: /^Copy 500.mA$/ })).toHaveText(/I =\s*500.mA/);

  // Below the last line, a click begins a new one, and only one.
  const box = await notes.boundingBox();
  if (!box) throw new Error('The notepad is not visible');
  await page.mouse.click(box.x + 60, box.y + box.height - 10);
  await page.keyboard.type('V=IR');
  await expect(notes).toHaveValue('5=I(10)\nV=IR');
  await page.mouse.click(box.x + box.width + 30, box.y + box.height - 10);
  await page.mouse.click(box.x + 60, box.y + box.height - 10);
  await page.keyboard.type('1/3 + 1/6');
  await expect(notes).toHaveValue('5=I(10)\nV=IR\n1/3 + 1/6');
  await expect(page.getByRole('button', { name: 'Copy 0.5' })).toHaveText(/1\/2 =\s*0\.5/);

  // I is known from above, so V and R are open.
  await page.getByRole('button', { name: 'Solve for R' }).click();
  await expect(notes).toHaveValue('5=I(10)\nV=IR for R\n1/3 + 1/6');
  await expect(page.getByRole('button', { name: 'Copy R = V / I' })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(notes).toHaveValue('5=I(10)\nV=IR\n1/3 + 1/6');
});

test('a result is dragged onto a part, or put on its label with a click', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  // Below where the notepad opens, also on a small screen.
  await canvas.dblclick({ position: { x: 120, y: 450 } });
  await page.keyboard.type('resistor');
  await page.keyboard.press('Enter');
  const resistance = page.locator('.ws-inspector').getByRole('textbox', { name: 'Resistance' });
  await expect(resistance).toBeVisible();
  const before = await resistance.inputValue();
  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await notes.fill('9V = I * 470Ω\n9V / 2mA\n3 * 820ohm');
  const bench = await canvas.boundingBox();
  if (!bench) throw new Error('The bench is not visible');

  // The name stands above the part. It is looked for with a value in the hand.
  const ghost = page.locator('.lb-value-ghost');
  const take = async (name: RegExp) => {
    const from = await page.getByRole('button', { name }).boundingBox();
    if (!from) throw new Error(`There is no result ${name}`);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
  };
  const part = { x: bench.x + 120, y: bench.y + 450 };
  await take(/^Copy 4\.5.kΩ$/);
  await page.mouse.move(part.x, part.y, { steps: 4 });
  await expect(ghost).toContainText('to R1');
  await page.screenshot({ path: join(process.env.SHOTS ?? '/tmp', 'drag.png') });
  let label = 0;
  for (let up = 80; up > 16 && !label; up -= 4) {
    await page.mouse.move(part.x, part.y - up);
    if ((await ghost.textContent())?.includes('R1')) label = up - 4;
  }
  expect(label).toBeGreaterThan(20);

  // Escape gives it up.
  await page.keyboard.press('Escape');
  await expect(ghost).toBeHidden();
  await page.mouse.up();
  await expect(resistance).toHaveValue(before);

  await take(/^Copy 4\.5.kΩ$/);
  await page.mouse.move(part.x, part.y - label, { steps: 4 });
  await page.mouse.up();
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);
  // Letting go is not a click, so nothing waits for the next one.
  await expect(page.locator('.ws-mode')).toBeHidden();

  // A current is not a resistance.
  await take(/^Copy 19\.1489.mA$/);
  await page.mouse.move(part.x, part.y, { steps: 4 });
  await expect(ghost).toContainText('not for R1');
  await page.mouse.up();
  await expect(page.getByText('19.1489 mA does not fit R1')).toBeVisible();
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);

  // Click to copy, click to paste. The next click on the label is an ordinary one again.
  await page.getByRole('button', { name: /^Copy 2\.46.kΩ$/ }).click();
  await expect(page.locator('.ws-mode')).toContainText('Click the label of a part');
  await page.mouse.click(part.x, part.y - label);
  await expect(resistance).toHaveValue(/^2\.46.kΩ$/);
  await expect(page.locator('.ws-mode')).toBeHidden();
  await canvas.focus();
  await page.keyboard.press('Control+z');
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);
  await page.mouse.click(part.x, part.y - label);
  await page.mouse.click(part.x, part.y);
  await expect(resistance).toHaveValue(/^4\.5.kΩ$/);

  // A click on the empty bench ends the waiting.
  await page.getByRole('button', { name: /^Copy 2\.46.kΩ$/ }).click();
  await page.mouse.click(part.x + 150, part.y);
  await expect(page.locator('.ws-mode')).toBeHidden();
});

test('the notepad cannot be dragged under the timeline or off the screen', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await expect(notes).toBeFocused();
  const area = await page.locator('.panels').boundingBox();
  const title = await page.locator('.dv-tab').filter({ hasText: 'Notepad' }).boundingBox();
  if (!area || !title) throw new Error('The notepad is not visible');
  await page.mouse.move(title.x + title.width + 30, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + 20, area.y + area.height + 80, { steps: 5 });
  await page.mouse.up();
  const box = await page.locator('.dv-resize-container').boundingBox();
  if (!box) throw new Error('The notepad is gone');
  expect(box.x).toBeGreaterThanOrEqual(area.x);
  expect(box.x).toBeLessThan(title.x);
  expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
});

test('a result that has too little room keeps its unit', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.keyboard.press('Control+e');
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  await notes.fill('9V = Icollector * 470Ω\n9V = I * 470Ω\n1/3 + 1/6\n10k || 4k7Ω\n9 = 7 x');
  for (const width of [130, 180, 230, 300]) {
    await page.locator('.notepad').evaluate((panel, to) => {
      panel.style.width = `${to}px`;
    }, width);
    if (process.env.SHOTS) {
      const path = join(process.env.SHOTS, `narrow-${width}.png`);
      await page.locator('.notepad').screenshot({ path });
    }
    const button = page.getByRole('button', { name: /^Copy 19\.1489.mA$/ }).last();
    const isWhole = await button.evaluate((element) => {
      const unit = element.querySelector('.notepad-amount > :last-child');
      const [inner, outer] = [unit?.getBoundingClientRect(), element.getBoundingClientRect()];
      return (
        inner !== undefined &&
        inner.width > 10 &&
        inner.left >= outer.left &&
        inner.right <= outer.right &&
        outer.right <= (element.closest('.notepad')?.getBoundingClientRect().right ?? 0)
      );
    });
    expect(isWhole, `at ${width} pixels`).toBe(true);
  }
});
