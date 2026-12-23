import type { NumberParam } from './types.ts';

const E24 = [
  1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8,
  7.5, 8.2, 9.1,
];

/** The values in one decade that are sold. E12 is every other value of E24. */
export function standardValues(series: NonNullable<NumberParam['series']>): number[] {
  if (series === 'E24') return E24;
  if (series === 'E12') return E24.filter((_, index) => index % 2 === 0);
  return Array.from({ length: 96 }, (_, index) => Number((10 ** (index / 96)).toFixed(2)));
}

/** The nearest value that is sold, by ratio. */
export function nearestStandard(value: number, steps: number[]): number {
  const power = 10 ** Math.floor(Math.log10(value));
  let best = 10 * power;
  for (const step of steps) {
    if (Math.abs(Math.log(value / (step * power))) < Math.abs(Math.log(value / best))) {
      best = step * power;
    }
  }
  return Number(best.toPrecision(3));
}
