import { expect, test } from './app.ts';

test('a lesson explains a wrong answer, goes on after the right one and is kept', async ({
  launch,
}) => {
  const first = await launch();
  await first.command('Lesson: Splitting a voltage');
  await first.page.getByRole('button', { name: 'Each gets half, 5 V' }).click();
  await expect(first.page.getByRole('status')).toContainText('More leaves than arrives');
  await first.page.getByRole('button', { name: 'Let it go' }).click();
  await expect(first.page.getByRole('button', { name: 'Continue' })).toBeHidden();
  await first.page.getByRole('button', { name: /^The 3 kΩ gets more/ }).click();
  await first.page.getByRole('button', { name: 'Continue' }).click();

  const answer = first.page.getByRole('textbox', { name: 'Your answer in mA' });
  await answer.fill('5');
  await answer.press('Enter');
  await expect(first.page.getByRole('status')).toContainText('if the lower resistor had all 10');
  await answer.fill('2');
  await answer.press('Enter');
  await expect(first.page.getByRole('status')).toContainText('Right');
  // Settings are written shortly after they change.
  await first.page.waitForTimeout(500);
  await first.electron.close();

  const second = await launch();
  await second.page.getByRole('button', { name: /^All \d+ lessons/ }).click();
  await second.page.getByRole('button', { name: /^Splitting a voltage.*Step 3 of 8/ }).click();
  await expect(second.page.getByRole('heading', { level: 2 })).toHaveText(
    'Then find the voltage between them',
  );
});

test('a lesson opened from a circuit leads back to it', async ({ launch }) => {
  const { page, command } = await launch();
  await page.getByRole('button', { name: 'New circuit' }).click();
  await command('Lesson: Volts, amps and ohms');
  await expect(page.getByRole('heading', { name: 'Voltage is a height' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the bench' }).click();
  await expect(page.getByRole('region', { name: 'Time' })).toBeVisible();
});

test('a lesson on the skill tree opens there, leads back and keeps its steps', async ({
  launch,
}) => {
  const { page, command } = await launch();
  await command('Skill tree');
  await page.getByRole('button', { name: 'Lesson: Splitting a voltage, 8 steps' }).focus();
  await page.keyboard.press('Enter');
  const details = page.locator('.skill');
  await expect(details.getByRole('button', { name: 'Split the voltage' })).toBeVisible();
  await details.getByRole('button', { name: 'Open the lesson' }).click();
  await page.getByRole('button', { name: /^The 3 kΩ gets more/ }).click();
  await page.getByRole('button', { name: 'Back to Campaign' }).click();
  await expect(
    page.getByRole('button', { name: 'Lesson: Splitting a voltage, step 2 of 8' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // A challenge leads to its lessons, and they to it.
  await details.getByRole('button', { name: 'Split the voltage' }).click();
  await expect(details.getByRole('heading', { name: 'Split the voltage' })).toBeVisible();
  await details.getByRole('button', { name: 'Splitting a voltage' }).click();
  await expect(details.getByRole('button', { name: 'Continue the lesson' })).toBeVisible();
});

test('every lesson opens and shows its picture', async ({ launch }) => {
  const { page } = await launch();
  await page.getByRole('button', { name: /^All \d+ lessons/ }).click();
  const titles = await page.locator('.lesson-card > strong').allTextContents();
  for (const title of titles) {
    await page.getByRole('button', { name: new RegExp(`^${title}`) }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.locator('.lesson-stage .figure')).toBeVisible();
    await page.getByRole('button', { name: 'All lessons' }).click();
  }
});
