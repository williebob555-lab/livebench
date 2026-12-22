/** Spacing of ruler marks: 1, 2 or 5 times a power of ten, at least `minimum` apart. */
export function tickSpacing(minimum: number): number {
  const decade = 10 ** Math.floor(Math.log10(minimum));
  const factor =
    [1, 2, 5, 10].find((candidate) => candidate * decade >= minimum * (1 - 1e-9)) ?? 10;
  return factor * decade;
}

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
  return `${(time / 10 ** exponent).toFixed(Math.min(decimals, 12))}\u202f${unit}`;
}

const UNITS: [string, number][] = [
  ['s', 0],
  ['ms', -3],
  ['µs', -6],
  ['ns', -9],
];
