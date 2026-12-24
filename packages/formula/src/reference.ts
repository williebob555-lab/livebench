import { decimal } from './fraction.ts';
import { pure, type Quantity, readSuffix } from './quantity.ts';

/**
 * A value of a part, such as 'LED1.V' or 'Q1.base.V'. In a calculation it is a name like any other,
 * only that no line has to give it a value.
 */
const SOURCE = String.raw`[\p{L}_][\p{L}\d_]*(?:\.[\p{L}\d_]+){1,2}`;
export const REFERENCE = new RegExp(`^${SOURCE}`, 'u');

export const isReference = (name: string): boolean => name.includes('.');

export interface FoundReference {
  name: string;
  from: number;
  to: number;
}

export const referencesIn = (text: string): FoundReference[] =>
  [...text.matchAll(new RegExp(`(?<![\\p{L}\\d_.])${SOURCE}`, 'gu'))].map((found) => ({
    name: found[0],
    from: found.index,
    to: found.index + found[0].length,
  }));

/** How a part or terminal is called in a reference: 'Speaker left' is Speaker_left. */
export function handleOf(name: string): string {
  const handle = name.trim().replace(/[^\p{L}\d_]+/gu, '_');
  return /^\d/.test(handle) ? `_${handle}` : handle;
}

/** A value with one of the units of the catalog. Those that are not calculated with count as none. */
export function quantityOf(value: number, unit: string): Quantity {
  const known = unit === '' ? null : readSuffix(unit);
  const [digits = '0', power = '0'] = String(Math.abs(value)).split('e');
  const size = decimal(digits, Number(power));
  const exact = size && value < 0 ? { ...size, over: -size.over } : size;
  return { value, unit: known?.unit ?? pure(1).unit, exact };
}
