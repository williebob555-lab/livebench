import { catalog, effectiveParams, type NumberParam } from '@livebench/catalog';
import {
  CalculationError,
  evaluateFormula,
  handleOf,
  isPure,
  nameOf,
  type Quantity,
  quantityOf,
  referencesIn,
  sameUnit,
} from '@livebench/formula';
import type { CircuitDocument, Part, PartId } from './types.ts';

/**
 * A setting of a part can follow the settings of others, such as twice R1. It never follows a
 * measurement: a resistor that sets the current through an LED, and is set by its voltage, would
 * chase itself, and a real part does not change its value either. So a link only has to be worked
 * out when the circuit is edited. The simulation just gets numbers, and replays them exactly.
 */

/** The letters that stand for the one value that a part is sold by. */
const LETTERS: Record<string, string> = { resistance: 'R', capacitance: 'C', inductance: 'L' };

const numbersOf = (part: Part): NumberParam[] =>
  catalog.get(part.type)?.params.filter((param) => param.kind === 'number') ?? [];

/** The settings of a part that a formula can use, as 'R1.R' or 'V1.voltage'. */
export const settingsOf = (part: Part): { name: string; param: NumberParam }[] =>
  numbersOf(part).map((param) => ({ name: settingName(part, param.id), param }));

const settingName = (part: Part, param: string): string =>
  `${handleOf(part.name)}.${LETTERS[param] ?? param}`;

/** The part that a reference is about. An exact name goes before one that is only written alike. */
export function partCalled(document: CircuitDocument, handle: string): Part | undefined {
  const parts = Object.values(document.parts);
  return (
    parts.find((part) => part.name === handle) ??
    parts.find((part) => handleOf(part.name) === handle)
  );
}

/** What a reference such as 'R1.R' or 'R1.resistance' says, if it is about a setting. */
export function readSetting(document: CircuitDocument, reference: string) {
  const [handle = '', name = '', ...rest] = reference.split('.');
  const part = partCalled(document, handle);
  const param = part && numbersOf(part).find(({ id }) => id === name || LETTERS[id] === name);
  if (!part || !param || rest.length > 0) return undefined;
  return { part, param, quantity: quantityOf(numberOf(part, param), param.unit) };
}

const numberOf = (part: Part, param: NumberParam): number => {
  const definition = catalog.get(part.type);
  return Number((definition && effectiveParams(definition, part)[param.id]) ?? param.default);
};

const STORED = /\{([^{}]+)\/([^{}/]+)\}/g;

export const renamedLinks = (
  links: Record<string, string>,
  rename: (part: PartId) => PartId,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(links).map(([param, link]) => [
      param,
      link.replace(STORED, (_, part: string, setting: string) => `{${rename(part)}/${setting}}`),
    ]),
  );

/** The formula of a setting as the user writes it, or undefined if it has none. */
export function formulaOf(
  document: CircuitDocument,
  id: PartId,
  param: string,
): string | undefined {
  return document.parts[id]?.links?.[param]?.replace(STORED, (_, of: string, setting: string) => {
    const part = document.parts[of];
    return part ? settingName(part, setting) : '?';
  });
}

/** In the setting of a part, 'R1' can only mean its resistance: 'R1.R'. */
const spelledOut = (document: CircuitDocument, formula: string): string =>
  formula.replace(/(?<![\p{L}\d_.])[\p{L}_]+\d[\p{L}\d_]*(?![\p{L}\d_.])/gu, (name) => {
    const part = partCalled(document, name);
    const main = part && settingsOf(part).find(({ param }) => param.id in LETTERS);
    return main?.name ?? name;
  });

/**
 * Reads a formula that only uses settings, such as '2 * R1.R', for a setting of a part. Throws a
 * CalculationError that says why it cannot be used.
 */
export function readLink(
  document: CircuitDocument,
  id: PartId,
  param: string,
  formula: string,
): { link: string; value: number } {
  const source = spelledOut(document, formula);
  let link = '';
  let done = 0;
  for (const { name, from, to } of referencesIn(source)) {
    const setting = readSetting(document, name);
    if (!setting) throw new CalculationError(`There is no setting ${name} in this circuit.`);
    link += `${source.slice(done, from)}{${setting.part.id}/${setting.param.id}}`;
    done = to;
  }
  link += source.slice(done);
  const part = document.parts[id];
  if (!part) throw new CalculationError('This part is gone.');
  const linked = { ...part, links: { ...part.links, [param]: link } };
  const value = new Links({ ...document, parts: { ...document.parts, [id]: linked } }).follow(
    linked,
    param,
  );
  return { link, value };
}

/** Makes sure that a result can be the value of a setting. */
export function fitting(quantity: Quantity, param: NumberParam): number {
  const wanted = quantityOf(1, param.unit).unit;
  const { unit } = quantity;
  if (unit && wanted && !isPure(quantity) && !sameUnit(unit, wanted)) {
    const name = nameOf(unit);
    throw new CalculationError(
      `The result is ${name ? `in ${name}` : 'of another kind'}, and ${param.label} is ${
        param.unit ? `in ${param.unit}` : 'a plain number'
      }.`,
    );
  }
  const value = Number(quantity.value.toPrecision(12));
  if (value < param.min || value > param.max) {
    throw new CalculationError(`The result is out of range for ${param.label}.`);
  }
  return value;
}

/** A setting that this link needs is gone. */
class LostError extends CalculationError {}
class CircleError extends CalculationError {}

/** Follows links from setting to setting. */
class Links {
  readonly #document: CircuitDocument;
  readonly #following = new Set<string>();
  readonly #found = new Map<string, number>();

  constructor(document: CircuitDocument) {
    this.#document = document;
  }

  follow(part: Part, id: string): number {
    const key = `${part.id}/${id}`;
    const known = this.#found.get(key);
    if (known !== undefined) return known;
    if (this.#following.has(key)) {
      throw new CircleError('These parts would follow each other in a circle.');
    }
    const param = numbersOf(part).find((candidate) => candidate.id === id);
    if (!param) throw new LostError('This setting is gone.');
    this.#following.add(key);
    try {
      const link = part.links?.[id];
      const value =
        link === undefined ? numberOf(part, param) : fitting(this.#evaluate(link), param);
      this.#found.set(key, value);
      return value;
    } finally {
      this.#following.delete(key);
    }
  }

  /** A setting whose own formula has no result still has a value, and that is what others follow. */
  #valueNow(part: Part, param: NumberParam): number {
    try {
      return this.follow(part, param.id);
    } catch (error) {
      if (!(error instanceof CalculationError) || error instanceof CircleError) throw error;
      return numberOf(part, param);
    }
  }

  #evaluate(link: string): Quantity {
    const names = new Map<string, Quantity>();
    const source = link.replace(STORED, (_, id: string, setting: string) => {
      const part = this.#document.parts[id];
      const param = part && numbersOf(part).find((candidate) => candidate.id === setting);
      if (!part || !param) throw new LostError('A part that this follows is gone.');
      const name = `x${names.size}.v`;
      names.set(name, quantityOf(this.#valueNow(part, param), param.unit));
      return name;
    });
    return evaluateFormula(source, names);
  }
}

/** Why a linked setting does not have the value of its formula at the moment. */
export function linkProblem(
  document: CircuitDocument,
  id: PartId,
  param: string,
): string | undefined {
  const part = document.parts[id];
  if (part?.links?.[param] === undefined) return undefined;
  try {
    new Links(document).follow(part, param);
    return undefined;
  } catch (error) {
    if (error instanceof CalculationError) return error.message;
    throw error;
  }
}

/**
 * Brings linked settings up to date after an edit. One that was set by hand, or whose part of
 * reference was deleted, is a plain value from then on. One without a usable result keeps its value.
 */
export function settleLinks(draft: CircuitDocument, before: CircuitDocument): void {
  const linked = Object.values(draft.parts).filter((part) => part.links);
  for (const part of linked) {
    const old = before.parts[part.id];
    for (const [param, link] of Object.entries(part.links ?? {})) {
      const isSetByHand =
        old?.links?.[param] === link &&
        (old.params[param] !== part.params[param] || old.preset !== part.preset);
      if (isSetByHand) unlink(part, param);
    }
  }
  const links = new Links(draft);
  for (const part of linked) {
    for (const param of Object.keys(part.links ?? {})) {
      try {
        const value = links.follow(part, param);
        if (part.params[param] !== value) part.params[param] = value;
      } catch (error) {
        if (!(error instanceof CalculationError)) throw error;
        if (error instanceof LostError) unlink(part, param);
      }
    }
  }
}

export function unlink(part: Part, param: string): void {
  delete part.links?.[param];
  if (part.links && Object.keys(part.links).length === 0) delete part.links;
}
