/** The scope's knobs move through 1, 2, 5, 10, 20, 50 and so on. */
export function step125(value: number, steps: number, min: number, max: number): number {
  const exponent = Math.floor(Math.log10(value) + 1e-9);
  const mantissa = value / 10 ** exponent;
  const index = exponent * 3 + (mantissa < 1.5 ? 0 : mantissa < 3.5 ? 1 : mantissa < 7.5 ? 2 : 3);
  return Math.min(max, Math.max(min, at125(index + steps)));
}

/** The smallest 1-2-5 value that is at least `value`. */
export function ceil125(value: number, min: number, max: number): number {
  if (!(value > min)) return min;
  let index = Math.floor(Math.log10(value)) * 3;
  while (at125(index) < value * (1 - 1e-9)) index += 1;
  return Math.min(max, at125(index));
}

function at125(index: number): number {
  const decade = Math.floor(index / 3);
  return Number(`${[1, 2, 5][index - decade * 3]}e${decade}`);
}
