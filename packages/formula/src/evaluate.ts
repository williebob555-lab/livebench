import { evaluate, type Names, namesIn } from './expression.ts';
import { NotACalculation, parse } from './parse.ts';
import { CalculationError, type Quantity } from './quantity.ts';

/** The value of a formula on its own, such as '2 * R1.R'. Throws a CalculationError without one. */
export function evaluateFormula(source: string, names: Names): Quantity {
  let quantity: Quantity;
  try {
    const { expression } = parse(source, { known: names });
    const unknown = namesIn(expression).find((name) => !names.has(name));
    if (unknown !== undefined) throw new CalculationError(`${unknown} is not known here.`);
    quantity = evaluate(expression, names);
  } catch (error) {
    if (error instanceof NotACalculation) {
      throw new CalculationError('This is not a value or a formula.');
    }
    throw error;
  }
  if (!Number.isFinite(quantity.value)) {
    throw new CalculationError('The result is not a number, or it is too large.');
  }
  return quantity;
}
