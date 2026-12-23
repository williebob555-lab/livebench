import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app.ts';
import { tone } from './wav.ts';

// The devices come from scripts/with-sound-server.sh.
test.skip(!process.env.ROOM_MODULE, 'needs the virtual sound devices');
// The tests listen to the same speakers.
test.describe.configure({ mode: 'serial' });

test('a recording is heard through a circuit, and stops with time', async ({ launch, folder }) => {
  const recording = join(folder, 'A4.wav');
  await writeFile(recording, tone(440, 2));
  const path = join(folder, 'Player.livebench');
  await writeFile(path, circuit({ type: 'audio-file', params: { file: recording } }));
  const { page } = await launch([path]);
  await listenOnSecondSpeakers(page);

  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => heard(), { timeout: 15_000 }).toBeCloseTo(440, -1);
  // The player shows how far the recording has come.
  await expect(page.getByText(/^0:0[01]\.[1-9] \/ 0:02\.0$/)).toBeVisible();

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => heard()).toBe(0);
});

test('the microphone is heard through a circuit', async ({ launch, folder }) => {
  const voice = join(folder, 'voice.wav');
  await writeFile(voice, tone(330, 30));
  const path = join(folder, 'Microphone.livebench');
  await writeFile(path, circuit({ type: 'audio-input', params: { full_scale: 1 } }));
  const { page } = await launch([path]);
  await listenOnSecondSpeakers(page);
  await page.getByRole('switch', { name: 'Use my microphone' }).click();

  // The virtual microphone hears what is played in its room.
  const speaking = spawn('paplay', ['--device=room', voice]);
  try {
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect.poll(() => heard(), { timeout: 15_000 }).toBeCloseTo(330, -1);
  } finally {
    await stop(speaking);
  }
});

test('a howl is stopped until the user turns the sound back on', async ({ launch, folder }) => {
  const cough = join(folder, 'cough.wav');
  // Coughs again and again, because the microphone of a slow machine may miss the first ones.
  await writeFile(cough, tone(500, 16, true));
  const path = join(folder, 'Howl.livebench');
  // The circuit is a hundred times too sensitive, and the microphone hears these speakers.
  await writeFile(
    path,
    circuit({ type: 'audio-input', params: { full_scale: 1 } }, { full_scale: 0.01 }),
  );
  const { page } = await launch([path]);
  await page.getByRole('switch', { name: 'Use my microphone' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  // Quiet, so that the loop has to make it loud. The volume is on PulseAudio's scale to 65536.
  const coughing = spawn('paplay', ['--device=room', '--volume=9600', cough]);
  const speaker = page.getByRole('article', { name: 'OUT1' });
  const notice = speaker.getByRole('alert');
  try {
    await expect(notice).toContainText('Stopped a howl', { timeout: 15_000 });
  } finally {
    await stop(coughing);
  }
  // All of the notice has to fit above the sockets.
  const resume = await notice.getByRole('button').boundingBox();
  const socket = await speaker.getByText('Signal', { exact: true }).boundingBox();
  expect((resume?.y ?? 0) + (resume?.height ?? 0)).toBeLessThan(socket?.y ?? 0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await notice.getByRole('button', { name: 'Turn sound back on' }).click();
  await expect(notice).toBeHidden();
});

test('the bench is heard on the chosen speakers, unless it is off or the microphone is on', async ({
  launch,
  folder,
}) => {
  const path = join(folder, 'Bench.livebench');
  await writeFile(path, overload());
  const { page } = await launch([path]);
  await listenOnSecondSpeakers(page);
  const box = await page.locator('.ws-canvas canvas').boundingBox();
  let column = 0;
  const placeResistor = async () => {
    column += 150;
    await page.mouse.dblclick((box?.x ?? 0) + column, (box?.y ?? 0) + (box?.height ?? 0) - 90);
    await page.keyboard.type('resistor');
    await page.keyboard.press('Enter');
  };
  expect(await loudest(placeResistor)).toBeGreaterThan(0.01);

  // Four times what the part can take, until it burns out.
  const run = page.getByRole('button', { name: 'Run', exact: true });
  const burning = await loudest(async () => {
    await run.click();
    await expect(page.getByText(/burn/i).first()).toBeVisible();
  });
  expect(burning).toBeGreaterThan(0.01);

  await page.keyboard.press('Control+,');
  const sounds = page.getByRole('switch', { name: 'Sounds of the bench' });
  await sounds.click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  expect(await loudest(placeResistor)).toBe(0);

  await page.keyboard.press('Control+,');
  await sounds.click();
  await page.getByRole('switch', { name: 'Use my microphone' }).click();
  await expect(page.getByText(/Silent while the microphone is on/)).toBeVisible();
  // Listening to one on purpose still works.
  const listen = page.getByRole('button', { name: 'Listen to: A capacitor bursts' });
  expect(await loudest(() => listen.click())).toBeGreaterThan(0.01);
});

test('music follows the user, and makes room for a circuit', async ({ launch, folder }) => {
  const music = join(folder, 'data/bench/Music');
  await mkdir(music, { recursive: true });
  await writeFile(join(music, 'Menu.wav'), tone(300, 60));
  await writeFile(join(music, 'Workspace 1.wav'), tone(500, 60));
  await writeFile(join(music, 'Workspace 2.wav'), tone(700, 60));
  await writeFile(join(music, 'Demo.wav'), tone(100, 1));
  const recording = join(folder, 'A5.wav');
  await writeFile(recording, tone(880, 5));
  const path = join(folder, 'Player.livebench');
  await writeFile(path, circuit({ type: 'audio-file', params: { file: recording } }));

  const { page, chooseFile, command } = await launch();
  await listenOnSecondSpeakers(page);
  await expect.poll(() => heard(), { timeout: 15_000 }).toBeCloseTo(300, -1);

  await chooseFile(path);
  await page.keyboard.press('Control+o');
  await expect(page.getByRole('article', { name: 'OUT1' })).toBeVisible();
  const inWorkspace = async () => {
    const pitch = Math.round((await heard()) / 10) * 10;
    return [500, 700].includes(pitch) ? pitch : 0;
  };
  await expect.poll(inWorkspace, { timeout: 15_000 }).toBeGreaterThan(0);
  const first = await inWorkspace();
  await command('Next track');
  await expect.poll(inWorkspace, { timeout: 15_000 }).toBe(1200 - first);

  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => heard(), { timeout: 15_000 }).toBeCloseTo(880, -1);
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  // The circuit is quiet at once, and the music has not returned yet.
  await expect.poll(() => heard(), { timeout: 3000 }).toBe(0);
  await expect.poll(inWorkspace, { timeout: 15_000 }).toBe(1200 - first);

  await page.keyboard.press('Control+,');
  await expect(page.getByText(`Playing Workspace ${first === 500 ? 2 : 1}`)).toBeVisible();
  await expect(page.getByText(/does not say where: Demo.wav/)).toBeVisible();
  await page.getByRole('switch', { name: 'Music' }).click();
  await expect.poll(() => heard(), { timeout: 15_000 }).toBe(0);
});

test('the ready-made amplifier and crossover play what their speaker boxes show', async ({
  launch,
}) => {
  const { page, command } = await launch();
  await listenOnSecondSpeakers(page);
  const open = async (description: RegExp) => {
    await page.getByRole('button', { name: /^All \d+ circuits$/ }).click();
    await page.getByRole('button', { name: description }).click();
    await page.getByRole('button', { name: 'Run', exact: true }).click();
  };
  // Both circuits also have loudspeaker drivers, which must not take the place of the boxes.
  await open(/Two power transistors take turns/);
  await expect(page.getByText(/^3(\.\d+)?\sV\speak$/)).toBeVisible();
  await command('Close circuit');

  // The note glides up in five seconds, over and over, from the woofer to the tweeter.
  await open(/between a woofer and a tweeter/);
  await expect.poll(async () => Math.max(...(await sideLevels(0.2)).flat())).toBeGreaterThan(0.01);
  const levels = await sideLevels(6);
  expect(levels.some(([left, right]) => left > 0.01 && left > 5 * right)).toBe(true);
  expect(levels.some(([left, right]) => right > 0.01 && right > 5 * left)).toBe(true);
});

/** Records the second speakers, and gives the highest level on the left and right in each 0.1 s. */
async function sideLevels(seconds: number): Promise<[number, number][]> {
  const recorder = spawn('parec', [
    '--device=second.monitor',
    '--format=s16le',
    '--channels=2',
    '--rate=48000',
    '--latency-msec=20',
  ]);
  const frame = 4;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of recorder.stdout) {
    chunks.push(chunk);
    bytes += chunk.length;
    if (bytes >= seconds * 48_000 * frame) break;
  }
  await stop(recorder);
  const sound = Buffer.concat(chunks);
  const window = 4800 * frame;
  return Array.from({ length: Math.floor(sound.length / window) }, (_, index) => {
    const peak = (side: number) => {
      let highest = 0;
      for (let i = index * window; i < (index + 1) * window; i += frame) {
        highest = Math.max(highest, Math.abs(sound.readInt16LE(i + side * 2)) / 32_768);
      }
      return highest;
    };
    return [peak(0), peak(1)];
  });
}

/** The highest level on the second speakers while something is done and shortly after, 1 being full. */
async function loudest(action: () => Promise<void>): Promise<number> {
  const recorder = spawn('parec', [
    '--device=second.monitor',
    '--format=s16le',
    '--channels=1',
    '--latency-msec=20',
  ]);
  const chunks: Buffer[] = [];
  recorder.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
  await once(recorder.stdout, 'data');
  await new Promise((resolve) => setTimeout(resolve, 300));
  chunks.length = 0;
  await action();
  await new Promise((resolve) => setTimeout(resolve, 600));
  await stop(recorder);
  const sound = Buffer.concat(chunks);
  let peak = 0;
  for (let i = 0; i + 1 < sound.length; i += 2)
    peak = Math.max(peak, Math.abs(sound.readInt16LE(i)));
  return peak / 32_768;
}

async function listenOnSecondSpeakers(page: Page): Promise<void> {
  await page.keyboard.press('Control+,');
  await page
    .getByRole('combobox', { name: 'Speakers or headphones' })
    .selectOption({ label: 'SecondSpeakers' });
  await page.getByRole('button', { name: 'Close', exact: true }).click();
}

/** The pitch that comes out of the second speakers, in Hz. 0 if they are silent. */
async function heard(): Promise<number> {
  const rate = 48_000;
  const recorder = spawn('parec', [
    '--device=second.monitor',
    '--format=s16le',
    '--channels=1',
    `--rate=${rate}`,
    '--latency-msec=20',
  ]);
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of recorder.stdout) {
    chunks.push(chunk);
    bytes += chunk.length;
    if (bytes >= rate) break;
  }
  await stop(recorder);
  const sound = Buffer.concat(chunks);
  // The first moments can be older than this call.
  const samples = Array.from({ length: rate / 4 }, (_, i) => sound.readInt16LE(rate / 2 + i * 2));
  if (Math.max(...samples) < 30) return 0;
  const rising = samples.flatMap((sample, i) =>
    i > 0 && (samples[i - 1] ?? 0) < 0 && sample >= 0 ? [i] : [],
  );
  const [first = 0] = rising;
  const last = rising.at(-1) ?? 0;
  return last > first ? ((rising.length - 1) * rate) / (last - first) : 0;
}

async function stop(process: ChildProcess): Promise<void> {
  if (process.exitCode !== null || process.signalCode !== null) return;
  const exited = once(process, 'exit');
  process.kill();
  await exited;
}

/** A sound source, a resistor as its load, and a speaker output across the resistor. */
function circuit(source: { type: string; params: object }, output: object = {}): string {
  const part = (id: string, type: string, x: number, y: number, more: object = {}) => ({
    id,
    type,
    name: id,
    at: { x, y },
    rotation: 0,
    mirrored: false,
    params: {},
    ...more,
  });
  const clipped = (signal: string) => ({
    [signal]: { at: { x: 18, y: 4 }, on: { part: 'R1', terminal: 'a' } },
    ref: { at: { x: 22, y: 4 }, on: { part: 'R1', terminal: 'b' } },
  });
  return JSON.stringify({
    format: 'livebench',
    version: 1,
    id: 'listening',
    title: 'Listening',
    parts: {
      IN1: part('IN1', source.type, 0, 0, { params: source.params, leads: clipped('out') }),
      R1: part('R1', 'resistor', 20, 4, { params: { resistance: 10_000 } }),
      GND1: part('GND1', 'ground', 22, 10),
      OUT1: part('OUT1', 'audio-output', 28, 0, { params: output, leads: clipped('in') }),
    },
    junctions: {},
    wires: {
      w1: {
        id: 'w1',
        from: { part: 'R1', terminal: 'b' },
        to: { part: 'GND1', terminal: 'gnd' },
        via: [],
      },
    },
    notes: {},
  });
}

/** A small resistor across a battery that is far too strong for it. */
function overload(): string {
  const document = JSON.parse(circuit({ type: 'battery', params: {} }));
  const end = (part: string, terminal: string) => ({ part, terminal });
  const wire = (id: string, from: object, to: object) => ({ id, from, to, via: [] });
  const { R1, GND1 } = document.parts;
  R1.params.resistance = 22;
  document.parts = {
    B1: { ...R1, id: 'B1', name: 'B1', type: 'battery', at: { x: 10, y: 4 }, params: {} },
    R1,
    GND1,
  };
  document.wires.w2 = wire('w2', end('B1', 'plus'), end('R1', 'a'));
  document.wires.w3 = wire('w3', end('B1', 'minus'), end('GND1', 'gnd'));
  return JSON.stringify(document);
}
