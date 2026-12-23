const RATE = 48_000;
const HEADER = 44;

/**
 * A mono recording of a sine tone at half of full level, 16 bits at 48 kHz. With `pauses` it is
 * silent in every other second.
 */
export function tone(frequency: number, seconds: number, pauses = false): Buffer {
  const frames = RATE * seconds;
  const file = Buffer.alloc(HEADER + frames * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const silent = pauses && Math.floor(i / RATE) % 2 === 1;
    const sample = silent ? 0 : 0.5 * Math.sin((2 * Math.PI * frequency * i) / RATE);
    file.writeInt16LE(Math.round(32_767 * sample), HEADER + i * 2);
  }
  return file;
}
