import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';

// The devices come from scripts/with-sound-server.sh.
test.skip(!process.env.ROOM_MODULE, 'needs the virtual sound devices');

test('plays the test sound on the chosen speakers and shows its level', async ({ launch }) => {
  const { page } = await launch();
  await page.keyboard.press('Control+,');
  const speakers = page.getByRole('combobox', { name: 'Speakers or headphones' });
  await expect(speakers).toContainText('System default (RoomSpeakers)');
  await speakers.selectOption({ label: 'SecondSpeakers' });
  await page.getByRole('button', { name: 'Play test sound' }).click();
  await expect(page.getByText('Running at 44.1 kHz')).toBeVisible();
  await expect
    .poll(() => page.getByRole('meter', { name: 'Output level' }).getAttribute('aria-valuetext'))
    .toMatch(/^−\d/);
});

// The status bar appears with a circuit.
const newCircuit = (page: Page) => page.getByRole('button', { name: 'New circuit' }).click();

test('opens the microphone only after it is allowed', async ({ launch }) => {
  const { page } = await launch();
  await newCircuit(page);
  await expect(page.getByText('Microphone on')).toBeHidden();
  await page.keyboard.press('Control+,');
  await page.getByRole('switch', { name: 'Use my microphone' }).click();
  await expect(page.getByText('Microphone on')).toBeVisible();
  await page.getByRole('button', { name: 'Play test sound' }).click();
  await expect(page.getByText(/together they can howl/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Microphone on')).toBeHidden();
});

test('keeps volume and mute for the next start', async ({ launch }) => {
  const first = await launch();
  await newCircuit(first.page);
  await first.command('mute');
  await first.page.keyboard.press('Control+,');
  await first.page.getByRole('slider', { name: 'Volume' }).fill('-32');
  await expect(first.page.getByText('Muted')).toBeVisible();
  await first.electron.close();
  const second = await launch();
  await newCircuit(second.page);
  await expect(second.page.getByText('Muted')).toBeVisible();
  await second.page.keyboard.press('Control+,');
  await expect(second.page.getByRole('slider', { name: 'Volume' })).toHaveValue('-32');
});
