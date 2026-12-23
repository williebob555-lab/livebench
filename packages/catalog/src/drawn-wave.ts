/**
 * Waveforms that were drawn, for a generator. A circuit stores one as text, two characters for each
 * point, so that it stays readable by version control and is one value to undo.
 */

/** Points in one cycle, with straight lines between them. */
export const WAVE_POINTS = 128;

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const STEPS = DIGITS.length ** 2;

/** From values between -1 and 1. */
export function writeWave(points: ArrayLike<number>): string {
  let text = '';
  for (let i = 0; i < WAVE_POINTS; i += 1) {
    const step = toStep(points[i] ?? 0);
    text += `${DIGITS[Math.floor(step / DIGITS.length)]}${DIGITS[step % DIGITS.length]}`;
  }
  return text;
}

/** Values between -1 and 1. Text that is no waveform gives a sine. */
export function readWave(text: string): number[] {
  return Array.from({ length: WAVE_POINTS }, (_, i) => {
    const [high, low] = [
      DIGITS.indexOf(text[2 * i] ?? '?'),
      DIGITS.indexOf(text[2 * i + 1] ?? '?'),
    ];
    const known = text.length === 2 * WAVE_POINTS && high >= 0 && low >= 0;
    return known
      ? (2 * (high * DIGITS.length + low)) / (STEPS - 1) - 1
      : Math.sin((2 * Math.PI * i) / WAVE_POINTS);
  });
}

const toStep = (value: number) =>
  Math.round(((Math.min(1, Math.max(-1, value)) + 1) / 2) * (STEPS - 1));

const PER_PARAM = 4;

/** Names of the engine's parameters, each of which holds four points. */
export const WAVE_PARAMS = Array.from(
  { length: WAVE_POINTS / PER_PARAM },
  (_, i) => `wave_${String(i).padStart(2, '0')}`,
);

/** The waveform as the engine takes it. See `TABLE_POINTS` in `wave.rs`. */
export function waveParams(text: string): Record<string, number> {
  const steps = readWave(text).map(toStep);
  return Object.fromEntries(
    WAVE_PARAMS.map((name, i) => {
      const four = steps.slice(i * PER_PARAM, (i + 1) * PER_PARAM);
      return [name, four.reduceRight((sum, step) => sum * STEPS + step, 0)];
    }),
  );
}
