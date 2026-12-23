/** The rings on a resistor, as anyone who has bought one has learned to read them. */
export const DIGIT_COLORS = [
  '#1b1b1d',
  '#7a4524',
  '#d3252b',
  '#ee7d1a',
  '#f2cf26',
  '#2f9a4b',
  '#2a5fd0',
  '#8a49b8',
  '#8d9298',
  '#f0f0ec',
] as const;
const GOLD = '#c8a04a';
const SILVER = '#c3c8cd';

export interface Bands {
  colors: string[];
  /** Two digits mean a beige carbon film resistor with 5 %, three a blue metal film one with 1 %. */
  digits: 2 | 3;
}

const digitColor = (digit: number): string => DIGIT_COLORS[digit] ?? DIGIT_COLORS[0];

const multiplierColor = (power: number): string =>
  power === -1 ? GOLD : power <= -2 ? SILVER : digitColor(power);

export function bandsOf(ohms: number): Bands {
  if (!(ohms >= 0.01)) return { colors: [digitColor(0)], digits: 2 };
  for (const digits of [2, 3] as const) {
    let power = Math.floor(Math.log10(ohms)) - (digits - 1);
    let figure = Math.round(ohms / 10 ** power);
    if (figure >= 10 ** digits) {
      figure = Math.round(figure / 10);
      power += 1;
    }
    const isExact = Math.abs(figure * 10 ** power - ohms) <= 1e-4 * ohms;
    if (!isExact && digits === 2) continue;
    const figures = String(figure).split('').map(Number);
    return {
      colors: [
        ...figures.map(digitColor),
        multiplierColor(power),
        digits === 2 ? GOLD : digitColor(1),
      ],
      digits,
    };
  }
  return { colors: [], digits: 2 };
}
