import { expect, test } from './app.ts';

test('a pinned display stays while the bench moves', async ({ launch }) => {
  const first = await launch();
  await first.page.getByRole('button', { name: 'New circuit' }).click();
  await first.page.locator('.ws-canvas canvas').dblclick({ position: { x: 300, y: 80 } });
  await first.page.keyboard.type('korad');
  await first.page.keyboard.press('Enter');
  const supply = first.page.locator('.ws-face');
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
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.locator('.ws-canvas canvas').dblclick({ position: { x: 300, y: 80 } });
  await page.keyboard.type('korad');
  await page.keyboard.press('Enter');
  await command('Show the selection');
  const volts = page.locator('.lb-korad-display svg').first();
  const knob = page.getByRole('spinbutton', { name: 'Voltage, fine' });
  await knob.press('ArrowUp');
  await expect(volts).toHaveAttribute('aria-label', '05.10');
  await knob.click();
  await knob.press('ArrowUp');
  await expect(volts).toHaveAttribute('aria-label', '05.11');
  // After a while it shows its normal state again, without the zero in front.
  await expect(volts).toHaveAttribute('aria-label', '5.11');
});
