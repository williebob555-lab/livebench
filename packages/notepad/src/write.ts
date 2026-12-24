import type { Expression } from './expression.ts';
import { formatResult } from './format.ts';
import { ONE, times } from './fraction.ts';
import { isPure, precisely, pure, type Quantity } from './quantity.ts';

/** Writes a formula as in a book, in a form that the notepad can also read. */
export function write(expression: Expression): string {
  switch (expression.kind) {
    case 'number':
      return expression.isDecimal
        ? formatResult(expression.quantity)
        : writeNumber(expression.quantity);
    case 'pi':
      return 'π';
    case 'name':
      return expression.name;
    case 'sum':
      return expression.terms
        .map((term, index) => {
          const text = write(term);
          if (index === 0) return text;
          return text.startsWith('−') ? ` − ${text.slice(1)}` : ` + ${text}`;
        })
        .join('');
    case 'parallel':
      return `${factor(expression.a)} || ${factor(expression.b)}`;
    case 'call':
      return `${expression.function}(${write(expression.argument)})`;
    default:
      return writeProduct(expression);
  }
}

function writeNumber(quantity: Quantity): string {
  const { exact } = quantity;
  if (exact && isPure(quantity) && exact.under > 1n && exact.under < 1000n) {
    return `${exact.over < 0n ? '−' : ''}${String(exact.over).replace('-', '')}/${exact.under}`;
  }
  return formatResult(quantity);
}

function writeProduct(expression: Expression): string {
  const above: Expression[] = [];
  const below: Expression[] = [];
  let sign = '';
  const sort = (part: Expression, isBelow: boolean): void => {
    if (part.kind === 'product') {
      for (const inner of part.factors) sort(inner, isBelow);
      return;
    }
    if (part.kind === 'power' && part.exponent.kind === 'number') {
      const { exact } = part.exponent.quantity;
      if (exact && exact.over < 0n) {
        const positive = { over: -exact.over, under: exact.under };
        const quantity = precisely(positive);
        const isOne = positive.over === positive.under;
        if (isOne) sort(part.base, !isBelow);
        else {
          (isBelow ? above : below).push({ ...part, exponent: { kind: 'number', quantity } });
        }
        return;
      }
    }
    if (part.kind === 'number' && isPure(part.quantity)) {
      const { exact, value } = part.quantity;
      if (value < 0) {
        sign = sign ? '' : '−';
        const positive = exact ? times(exact, { over: -1n, under: 1n }) : null;
        sort({ ...part, quantity: positive ? precisely(positive) : pure(-value) }, isBelow);
        return;
      }
      if (exact && exact.over === ONE.over && exact.under === ONE.under) return;
      if (exact && exact.under > 1n && !part.isDecimal) {
        if (exact.over > 1n)
          sort({ kind: 'number', quantity: precisely({ ...exact, under: 1n }) }, isBelow);
        sort({ kind: 'number', quantity: precisely({ over: exact.under, under: 1n }) }, !isBelow);
        return;
      }
    }
    (isBelow ? below : above).push(part);
  };
  sort(expression, false);
  if (below.length === 0) return sign + (above.length > 0 ? row(above, sign !== '') : '1');
  const top = above.length === 0 ? '1' : above.length === 1 ? row(above, true) : row(above);
  const bottom = below.length === 1 ? row(below, true) : `(${row(below)})`;
  return `${sign}${top} / ${bottom}`;
}

/** Factors beside each other. A dot keeps a number apart from what could be its unit. */
function row(parts: Expression[], isAlone = false): string {
  const [only] = parts;
  if (parts.length === 1 && only) {
    const text = factor(only);
    const isBare = !isAlone && only.kind === 'sum';
    return isBare ? write(only) : text;
  }
  return parts.map(factor).reduce((left, right) => {
    if (/^π/.test(right) && /\d$/.test(left)) return left + right;
    return /^[\d.]+$/.test(left.split(/\s/).at(-1) ?? '') || /^\d/.test(right)
      ? `${left} · ${right}`
      : `${left} ${right}`;
  });
}

/** Something that stands in a product, in parentheses where it needs them. */
function factor(expression: Expression): string {
  if (expression.kind === 'power') return writePower(expression.base, expression.exponent);
  const text = write(expression);
  const needs =
    expression.kind === 'sum' ||
    expression.kind === 'product' ||
    expression.kind === 'parallel' ||
    (expression.kind === 'number' && /^−|\//.test(text));
  return needs ? `(${text})` : text;
}

function writePower(base: Expression, exponent: Expression): string {
  const text = write(exponent);
  if (exponent.kind === 'number' && exponent.quantity.value === 0.5) {
    const inside = write(base);
    return /^[\p{L}\d]+$/u.test(inside) ? `√${inside}` : `√(${inside})`;
  }
  const inner = write(base);
  const isPlain = /^[\d.]+$/.test(inner);
  const isLoose = base.kind === 'number' || base.kind === 'power';
  const simple = isPlain ? inner : isLoose ? `(${inner})` : factor(base);
  if (text === '1') return factor(base);
  if (text === '2') return `${simple}²`;
  if (text === '3') return `${simple}³`;
  return /^\d+$|^\p{L}$/u.test(text) ? `${simple}^${text}` : `${simple}^(${text})`;
}
