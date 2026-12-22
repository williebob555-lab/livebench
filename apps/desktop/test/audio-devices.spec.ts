import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './app.ts';

test('operates the audio devices on the bench', async ({ launch, folder }) => {
  const recording = join(folder, 'Riff.wav');
  await writeFile(recording, wav(48_000));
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
      part('FILE1', 'audio-file', 20),
      part('OUT1', 'audio-output', 40),
    ]),
    junctions: {},
    wires: {},
    notes: {},
  });
}

/** A mono recording of a 440 Hz tone, 16 bits at 48 kHz. */
function wav(frames: number): Buffer {
  const file = Buffer.alloc(44 + frames * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + frames * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(48_000, 24);
  file.writeUInt32LE(96_000, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    file.writeInt16LE(Math.round(16_000 * Math.sin((2 * Math.PI * 440 * i) / 48_000)), 44 + i * 2);
  }
  return file;
}
