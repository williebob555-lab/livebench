/** Spacing of ruler marks: 1, 2 or 5 times a power of ten, at least `minimum` apart. */
export function tickSpacing(minimum: number): number {
  const decade = 10 ** Math.floor(Math.log10(minimum));
  const factor =
    [1, 2, 5, 10].find((candidate) => candidate * decade >= minimum * (1 - 1e-9)) ?? 10;
  return factor * decade;
}

/** Room for a label, in pixels. */
const LABEL_GAP = 60;

export interface RulerScale {
  /** Seconds between two marks with a label. */
  major: number;
  /** Small marks from one label to the next. */
  divisions: number;
  /** Seconds between two marks. */
  minor: number;
}

/** The marks of a ruler that shows `span` seconds on `width` pixels. */
export function rulerScale(span: number, width: number): RulerScale {
  const major = tickSpacing((span * LABEL_GAP) / Math.max(1, width));
  // Marks fall on round numbers: a fifth of 1 or 5, but a quarter of 2.
  const leading = Math.round(major / 10 ** Math.floor(Math.log10(major) + 1e-9));
  const divisions = leading === 2 ? 4 : 5;
  return { major, divisions, minor: major / divisions };
}

export interface MarkLabel {
  text: string;
  /** A full time, as opposed to how far it is from the full time before it. */
  full: boolean;
}

/** Where the digits that all marks share change: every ten labels or more. */
export const baseSpacing = (major: number): number => 10 ** Math.ceil(Math.log10(major) + 1 - 1e-9);

/**
 * What to write at a mark. Close up and late in time, full times would be long and nearly the
 * same, so marks between two round moments say how far they are from the earlier one.
 */
export function markLabel(moment: number, major: number, latest: number): MarkLabel {
  if (latest < 1000 * major) return { text: formatTime(moment, major), full: true };
  const spacing = baseSpacing(major);
  const base = Math.floor(moment / spacing + 1e-3) * spacing;
  const beyond = moment - base;
  return beyond < major / 2
    ? { text: formatTime(base, spacing), full: true }
    : { text: `+${formatTime(beyond, major)}`, full: false };
}

/** The finest difference worth reading on a ruler with these marks: a hundredth of one. */
export const readingResolution = (minor: number): number =>
  Math.max(1e-12, 10 ** Math.floor(Math.log10(minor / 100) + 1e-9));

/**
 * Writes a time with just enough digits to tell apart moments `resolution` seconds apart, in one
 * unit chosen by the size of the time, for example '12.304 ms'.
 */
export function formatTime(time: number, resolution: number): string {
  const size = Math.max(Math.abs(time), resolution);
  const [unit, exponent] = UNITS.find(([, exponent]) => size >= 10 ** exponent * 0.9995) ?? [
    'ps',
    -12,
  ];
  const decimals = Math.max(0, Math.ceil(exponent - Math.log10(resolution) - 1e-9));
  const [whole, fraction] = (time / 10 ** exponent).toFixed(Math.min(decimals, 12)).split('.');
  // Many digits can be counted at a glance in threes: 6.103 546 s.
  const digits =
    fraction && fraction.length > 4 ? fraction.replace(/(\d{3})(?=\d)/g, '$1\u202f') : fraction;
  const grouped = digits ? `.${digits}` : '';
  return `${whole}${grouped}\u202f${unit}`;
}

const UNITS: [string, number][] = [
  ['s', 0],
  ['ms', -3],
  ['µs', -6],
  ['ns', -9],
];
