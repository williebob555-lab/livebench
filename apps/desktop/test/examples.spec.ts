import { expect, test } from './app.ts';

test('a ready-made circuit opens as a copy of its own and runs', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: /^All \d+ circuits$/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready-made circuits' })).toBeVisible();
  await page.getByRole('button', { name: /^Two lights take turns/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready-made circuits' })).toBeHidden();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Time in the circuit')).toHaveText(/^[1-9].*\ss$/);
});
