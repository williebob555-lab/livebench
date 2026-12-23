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

test('a data sheet leaves room for the bench, and gives back its width', async ({ launch }) => {
  const { electron, page } = await launch();
  await electron.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900),
  );
  await page.getByRole('button', { name: 'New circuit' }).click();
  const width = async (tab: string) => {
    const group = page.locator('.dv-groupview', { has: page.getByRole('tab', { name: tab }) });
    return Math.round((await group.boundingBox())?.width ?? 0);
  };
  await expect.poll(() => width('Bench')).toBeGreaterThan(700);
  const before = await width('Inspector');

  await page.locator('.ws-canvas').click();
  await page.keyboard.press('i');
  await expect.poll(() => width('Data sheet')).toBe(500);
  expect(await width('Inspector')).toBe(500);
  expect(await width('Bench')).toBeGreaterThan(550);

  await page.getByRole('tab', { name: 'Data sheet' }).getByRole('button').click();
  await expect.poll(() => width('Inspector')).toBe(before);
});

test('a data sheet in its own column takes its width from the bench only', async ({ launch }) => {
  const { electron, page } = await launch();
  await electron.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.setContentSize(1900, 900),
  );
  await page.getByRole('button', { name: 'New circuit' }).click();
  const width = async (tab: string) => {
    const group = page.locator('.dv-groupview', { has: page.getByRole('tab', { name: tab }) });
    return Math.round((await group.boundingBox())?.width ?? 0);
  };
  await expect.poll(() => width('Bench')).toBeGreaterThan(1100);
  const widths = async () => [await width('Parts'), await width('Bench'), await width('Inspector')];
  const before = await widths();

  await page.locator('.ws-canvas').click();
  await page.keyboard.press('i');
  await expect.poll(() => width('Data sheet')).toBeGreaterThan(480);
  expect(await width('Inspector')).toBe(before[2]);

  await page.getByRole('tab', { name: 'Data sheet' }).getByRole('button').click();
  await expect.poll(widths).toEqual(before);
});
