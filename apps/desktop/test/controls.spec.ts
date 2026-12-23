import { join } from 'node:path';
import { expect, test } from './app.ts';

test('keys can be changed, with a warning if one is taken', async ({ launch }) => {
  const { electron, page } = await launch();
  await page.keyboard.press('Control+/');
  const dialog = page.getByRole('dialog', { name: 'Keys and mouse' });
  await dialog.getByRole('searchbox').fill('new circuit');
  const row = dialog.getByRole('listitem', { name: 'New circuit', exact: true });
  await row.getByRole('button', { name: 'Add a key' }).click();
  await page.keyboard.press('Control+o');
  await expect(row.getByRole('alert')).toContainText('already used for "Open…"');
  if (process.env.SHOTS) {
    await dialog.getByRole('searchbox').fill('circuit');
    await page.screenshot({ path: join(process.env.SHOTS, 'controls.png') });
  }
  await row.getByRole('button', { name: 'Use it here' }).click();
  await row.getByRole('button', { name: 'Remove Ctrl N' }).click();
  await dialog.getByRole('button', { name: 'Close' }).click();

  // The menu shows the new key, and it works, also after a restart.
  await page.getByRole('menuitem', { name: 'File' }).click();
  await expect(page.getByRole('menuitem', { name: /New circuit/ })).toContainText('Ctrl O');
  await page.keyboard.press('Escape');
  await electron.close();
  const second = await launch();
  await second.page.keyboard.press('Control+o');
  await expect(second.page.getByRole('heading', { name: 'Untitled circuit' })).toBeVisible();
  await second.page.keyboard.press('Control+/');
  await second.page.getByRole('button', { name: 'Reset all' }).click();
  await expect(second.page.getByRole('listitem', { name: 'Open…' })).toContainText('Ctrl O');
});
