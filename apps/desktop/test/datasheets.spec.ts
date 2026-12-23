import { expect, test } from './app.ts';

test('a data sheet opens for the selected part and follows it', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await page.locator('.ws-canvas canvas').dblclick();
  await page.keyboard.type('2n3904');
  await page.keyboard.press('Enter');
  await page.keyboard.press('i');

  const sheet = page.locator('.ds-sheet');
  await expect(sheet.getByRole('heading', { name: '2N3904' })).toBeVisible();
  await expect(sheet).toContainText('Following Q1 on your bench');
  await expect(sheet.getByRole('row', { name: /Collector current, continuous/ })).toContainText(
    '200\u202fmA',
  );

  // Back to the list, and to a sheet by its name.
  await page.getByRole('button', { name: 'All data sheets' }).click();
  await page.getByRole('searchbox', { name: 'Find a data sheet' }).fill('3904');
  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('heading', { name: '2N3904' })).toBeVisible();
});
