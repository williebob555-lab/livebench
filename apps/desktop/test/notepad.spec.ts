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
