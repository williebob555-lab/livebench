import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './app.ts';
import { tone } from './wav.ts';

test('operates the audio devices on the bench', async ({ launch, folder }) => {
  const recording = join(folder, 'Riff.wav');
  await writeFile(recording, tone(440, 1));
  const circuit = join(folder, 'Devices.livebench');
  await writeFile(circuit, devices());
  const { page, chooseFile } = await launch([circuit]);

  await expect(page.getByRole('switch', { name: 'Use my microphone' })).not.toBeChecked();

  const player = page.getByRole('article', { name: 'FILE1' });
  await expect(player.getByText('Choose a recording')).toBeVisible();
  await chooseFile(recording);
  await player.getByRole('button', { name: 'Choose' }).click();
  await expect(player.getByText('Riff.wav')).toBeVisible();
  await expect(player.getByText('0:00.0 / 0:01.0')).toBeVisible();

  const speaker = page.getByRole('article', { name: 'OUT1' });
  await speaker.getByRole('button', { name: 'Mute OUT1' }).click();
  await expect(speaker.getByRole('button', { name: 'Unmute OUT1' })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(speaker.getByRole('button', { name: 'Mute OUT1', exact: true })).toBeVisible();
});

function devices(): string {
  const part = (id: string, type: string, x: number) => [
    id,
    { id, type, name: id, at: { x, y: 0 }, rotation: 0, mirrored: false, params: {} },
  ];
  return JSON.stringify({
    format: 'livebench',
    version: 1,
    id: 'devices',
    title: 'Devices',
    parts: Object.fromEntries([
      part('MIC1', 'audio-input', 0),
      part('FILE1', 'audio-file', 40),
      part('OUT1', 'audio-output', 20),
    ]),
    junctions: {},
    wires: {},
    notes: {},
  });
}
