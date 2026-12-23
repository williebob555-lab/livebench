import { type ScopeLimits, WAVE_POINTS } from '@livebench/catalog';
import type { ScopeScreen } from '@livebench/protocol';
import { fullHeight } from './drawing.ts';
import { CHANNELS, type ScopeParams, sampleRate, screenWidth } from './params.ts';

/** More rows than this are slow to open in a spreadsheet. */
const MOST_ROWS = 50_000;

/** One row for each sample on the screen, as far as that is practical. */
export const tablePoints = (p: ScopeParams, limits: ScopeLimits): number =>
  Math.max(100, Math.min(MOST_ROWS, Math.round(screenWidth(p) * sampleRate(p, limits))));

/** For the name of a file, in the time of this computer. */
export const timeStamp = (now = new Date()): string => {
  const two = (value: number) => String(value).padStart(2, '0');
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  return `${day} ${[now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('.')}`;
};

/** The finished sweep as CSV: seconds from the trigger, then volts. Null if there is none. */
export function writeTable(screen: ScopeScreen, p: ScopeParams): string | null {
  const sweep = screen.sweeps.find(({ complete }) => complete);
  if (!sweep) return null;
  const names = [
    ...CHANNELS.map((key) => (p.channels[key].on ? `${key.toUpperCase()} (V)` : null)),
    p.math === 'off' || p.math === 'fft' ? null : `Math (${p.math === 'multiply' ? 'V²' : 'V'})`,
  ];
  const columns = sweep.channels.flatMap((values, i) => {
    const name = names[i];
    return values && name ? [{ name, values }] : [];
  });
  const count = (columns[0]?.values.length ?? 0) / 2;
  if (count === 0) return null;
  const step = (sweep.to - sweep.from) / count;
  const zero = sweep.trigger ?? sweep.from;
  const rows = Array.from({ length: count }, (_, i) => {
    const time = sweep.from + (i + 0.5) * step - zero;
    const volts = columns.map(({ values }) => {
      const value = ((values[2 * i] ?? Number.NaN) + (values[2 * i + 1] ?? Number.NaN)) / 2;
      return Number.isNaN(value) ? '' : String(Number(value.toPrecision(6)));
    });
    return [Number(time.toPrecision(9)), ...volts].join(',');
  });
  // The mark tells spreadsheets that the text is UTF-8.
  return `\uFEFF${['Time (s)', ...columns.map(({ name }) => name)].join(',')}\n${rows.join('\n')}\n`;
}

/** The shape in a table, stretched over one cycle, or why there is none. */
export function readTable(
  text: string,
): { points: number[]; duration: number | null } | { problem: string } {
  // A semicolon between the columns goes with a comma in the numbers.
  const european = /\d;/.test(text);
  const toNumber = (cell: string) => {
    const plain = european ? cell.replace(',', '.') : cell;
    return plain.trim() === '' ? Number.NaN : Number(plain);
  };
  const rows = text.split(/\r?\n/).flatMap((line) => {
    const [first = Number.NaN, second = Number.NaN] = line
      .split(european ? ';' : /[,\t]/)
      .map(toNumber);
    return Number.isFinite(first) ? [{ first, second }] : [];
  });
  const pairs = rows.filter(({ second }) => Number.isFinite(second));
  const times = pairs.map(({ first }) => first);
  const timed = pairs.length > 1 && times.every((t, i) => t > (times[i - 1] ?? -Infinity));
  const values = timed ? pairs.map(({ second }) => second) : rows.map(({ first }) => first);
  if (values.length < 2) return { problem: 'It needs at least two lines with a number.' };
  const count = values.length;
  const points = Array.from({ length: WAVE_POINTS }, (_, i) => {
    const at = (i / WAVE_POINTS) * count;
    const left = Math.floor(at);
    // Many samples for one point are averaged, so that none of them is picked by chance.
    const end = Math.floor(((i + 1) / WAVE_POINTS) * count);
    if (end - left > 1) {
      return values.slice(left, end).reduce((sum, value) => sum + value, 0) / (end - left);
    }
    const here = values[left] ?? 0;
    const next = values[(left + 1) % count] ?? here;
    return here + (next - here) * (at - left);
  });
  if (Math.max(...points) - Math.min(...points) < 1e-12) {
    return { problem: 'All its values are the same.' };
  }
  const span = (times.at(-1) ?? 0) - (times[0] ?? 0);
  const duration = timed ? (span * count) / (count - 1) : null;
  return { points: fullHeight(points), duration };
}
