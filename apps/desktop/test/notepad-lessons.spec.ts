import { join } from 'node:path';
import { expect, test } from './app.ts';

test('the notepad opens beside a lesson, and its results answer questions', async ({ launch }) => {
  const { page, command } = await launch();
  const shot = async (name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`) });
  };
  const button = page.getByRole('button', { name: 'Notepad', exact: true });
  const notes = page.getByRole('textbox', { name: 'Notes and calculations' });
  const place = await button.boundingBox();

  // On the start screen, where it stays open for the lesson.
  await button.click();
  await expect(notes).toBeFocused();
  await shot('start');
  await command('Lesson: Splitting a voltage');
  await expect(notes).toBeVisible();
  expect(await button.boundingBox()).toEqual(place);
  await page.getByRole('button', { name: /^The 3 kΩ gets more/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const answer = page.getByRole('textbox', { name: 'Your answer in mA' });

  // Nothing is covered.
  const beside = await page.getByRole('complementary', { name: 'Notepad' }).boundingBox();
  const lesson = await page.locator('.lesson-body').boundingBox();
  if (!beside || !lesson) throw new Error('There is no lesson beside the notepad.');
  expect(lesson.x + lesson.width).toBeLessThanOrEqual(beside.x);

  // Dragged there. The learner still gives the answer.
  await notes.fill('10V / (2kohm + 3kohm)\n9V\n1.5V / 1kohm');
  const result = page.getByRole('button', { name: /^Copy 2.mA$/ });
  await answer.scrollIntoViewIfNeeded();
  const from = await result.boundingBox();
  const to = await answer.boundingBox();
  if (!from || !to) throw new Error('There is nothing to drag.');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
  await expect(page.getByText('to your answer')).toBeVisible();
  await shot('drag');
  await page.mouse.up();
  await expect(answer).toHaveValue('2');
  await expect(page.getByRole('status')).toBeHidden();

  // Clicked there. A value of another kind stays out.
  await page.getByRole('button', { name: /^Copy 9.V$/ }).click();
  await answer.click();
  await expect(answer).toHaveValue('2');
  await page.getByRole('button', { name: /^Copy 1\.5.mA$/ }).click();
  await answer.click();
  await expect(answer).toHaveValue('1.5');
  // An ordinary click puts nothing there again.
  await answer.fill('2');
  await answer.click();
  await expect(answer).toHaveValue('2');
  await answer.press('Enter');
  await expect(page.getByRole('status')).toContainText('Right');
  await page.getByRole('button', { name: 'Continue' }).click();
  await shot('next');

  await button.click();
  await expect(notes).toBeHidden();
  await page.keyboard.press('Control+e');
  await expect(notes).toBeFocused();
});
