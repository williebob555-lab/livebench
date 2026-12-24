import { parseQuantity } from '@livebench/ui';
import type { Work } from './types.ts';

/** Reads a typed answer in the base unit. A bare number is in the unit beside the box. */
export function readAnswer(text: string, { unit }: Work): number | null {
  const bare = text.trim().replace(',', '.');
  if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(bare)) return Number(bare) * unit.size;
  return parseQuantity(text, unit.base);
}

/** A value such as '0.002 A' as it is typed beside the unit mA: '2'. Null if it is something else. */
export function inUnit(text: string, work: Work): string | null {
  const value = readAnswer(text, work);
  return value === null ? null : `${Number((value / work.unit.size).toPrecision(6))}`;
}

/** Room for rounding, such as 7.8 mA for 7.78 mA. */
const isNear = (value: number, goal: number): boolean =>
  Math.abs(value - goal) <= 0.015 * Math.abs(goal);

/** What an answer deserves to be told. */
export function judge(value: number, { answer, because, mistakes, hint }: Work) {
  if (isNear(value, answer)) return { isRight: true, because };
  const known = mistakes.find((mistake) => isNear(value, mistake.value));
  return { isRight: false, because: known?.because ?? hint };
}
