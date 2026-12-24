import { formatQuantity } from '@livebench/ui/quantity';
import { isPure, nameOf, type Quantity } from './quantity.ts';

/** How a result is shown: '4.7 kΩ', '123552', or '1.91489 m' where the unit is not known. */
export function formatResult(quantity: Quantity): string {
  const { value, unit } = quantity;
  // Whole numbers in full, as on any calculator.
  if (isPure(quantity)) return formatQuantity(value, '', Number.isInteger(value) ? 15 : 7);
  const name = unit && nameOf(unit);
  if (name) return formatQuantity(value, name, 6);
  // Numbers without a unit usually have no prefix, but this one stands for a value.
  return formatQuantity(value, 'V', 6).replace(/\s?V$/, '');
}

/** The same for the clipboard, in characters that every other program understands. */
export const copyText = (quantity: Quantity): string => plainText(formatResult(quantity));

export const plainText = (text: string): string =>
  text.replaceAll('\u202f', ' ').replaceAll('\u2212', '-');

/** '1/2', or '1 3/4' for more than a whole. Null for what is no fraction. */
export function formatFraction({ exact }: Quantity): string | null {
  if (!exact || exact.under === 1n) return null;
  const size = exact.over < 0n ? -exact.over : exact.over;
  const [whole, rest] = [size / exact.under, size % exact.under];
  return `${exact.over < 0n ? '−' : ''}${whole > 0n ? `${whole} ` : ''}${rest}/${exact.under}`;
}
