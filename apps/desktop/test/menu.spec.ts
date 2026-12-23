import { expect, test } from './app.ts';

test('runs another circuit beside the menu each time, and only its switches work', async ({
  launch,
}) => {
  const first = await launch();
  const menu = first.page.getByRole('complementary', { name: 'A running circuit' });
  const title = await menu.locator('strong').textContent();
  const [control] = await first.page.locator('.ws-showpiece-controls [aria-pressed]').all();
  if (!control) throw new Error('No switch is shown');
  const before = await control.getAttribute('aria-pressed');
  await control.click();
  await expect(control).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
  // Settings are written shortly after they change.
  await first.page.waitForTimeout(500);
  await first.electron.close();

  const second = await launch();
  const next = second.page.getByRole('complementary', { name: 'A running circuit' });
  await expect(next.locator('strong')).not.toHaveText(title ?? '');
});

test('leaves nothing of the menu circuit behind on the bench', async ({ launch }) => {
  const { page } = await launch();
  await expect(page.locator('.ws-showpiece-controls [aria-pressed]').first()).toBeVisible();
  await page.getByRole('button', { name: 'New circuit' }).click();
  const time = page.getByRole('region', { name: 'Time' });
  await expect(time.getByRole('button', { name: 'Run', exact: true })).toBeDisabled();
  await page.keyboard.press('Control+w');
  await expect(page.locator('.ws-showpiece-controls [aria-pressed]').first()).toBeVisible();
});
