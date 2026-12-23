import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

/** Every step waits for the one before, because a busy computer can take long for each. */
async function place(page: Page, name: string) {
  await page.getByRole('button', { name: 'New circuit' }).click();
  const canvas = page.locator('.ws-canvas canvas');
  await expect(canvas).toBeVisible();
  await canvas.dblclick({ position: { x: 300, y: 80 } });
  const search = page.locator('[aria-controls="ws-add-list"]');
  await expect(search).toBeFocused();
  await search.fill(name);
  await search.press('Enter');
  const face = page.locator('.ws-face');
  await expect(face).toBeVisible();
  return face;
}

test('a pinned display stays while the bench moves', async ({ launch }) => {
  const first = await launch();
  const supply = await place(first.page, 'korad');
  await first.command('Show the selection');
  await supply.hover({ position: { x: 20, y: 8 } });
  await supply.getByRole('button', { name: 'Pin the display' }).click();

  const card = first.page.locator('.ws-pin');
  await expect(card).toHaveAttribute('data-corner', 'top-right');
  const before = { card: await card.boundingBox(), supply: await supply.boundingBox() };
  await first.command('Zoom out');
  await expect.poll(() => supply.boundingBox()).not.toEqual(before.supply);
  expect(await card.boundingBox()).toEqual(before.card);

  await card.getByRole('button', { name: /^Move / }).focus();
  await first.page.keyboard.press('ArrowLeft');
  await expect(card).toHaveAttribute('data-corner', 'top-left');
  await card.getByRole('button', { name: 'Unpin' }).click();
  await expect(card).toHaveCount(0);
});

test('a press on a knob of the Korad moves on to the next digit', async ({ launch }) => {
  const { page, command } = await launch();
  await place(page, 'korad');
  await command('Show the selection');
  const volts = page.locator('.lb-korad-display svg').first();
  const knob = page.getByRole('spinbutton', { name: 'Voltage, fine' });
  await knob.press('ArrowUp');
  // On a busy computer it may have gone back to its normal state already.
  await expect(volts).toHaveAttribute('aria-label', /^0?5\.10$/);
  await knob.click();
  await knob.press('ArrowUp');
  await expect(volts).toHaveAttribute('aria-label', /^0?5\.11$/);
  // After a while it shows its normal state again, without the zero in front.
  await expect(volts).toHaveAttribute('aria-label', '5.11');
});

test('the multimeter looks for a connection with a current of its own', async ({ launch }) => {
  const { page, command } = await launch();
  const meter = await place(page, 'multimeter');
  await command('Show the selection');
  const display = meter.locator('.lb-meter-lcd');
  await meter.getByRole('radio', { name: 'Ω' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(display).toContainText('OL');
  await meter.getByRole('radio', { name: '•)))' }).click();
  await expect(display).toContainText('NOT CONNECTED');
});
