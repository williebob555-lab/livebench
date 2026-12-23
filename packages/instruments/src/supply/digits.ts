import { Observable, useObservable } from '@livebench/ui';
import { useEffect } from 'react';

// Each knob of the Korad turns one digit, and a press moves it on to the next lower one, then back
// to the highest. The digit blinks while it is being set. The U202 comes without a printed
// description of this, so the order and the three seconds are those of a supply of the same kind
// (SPS3010C). Its COARSE and FINE knobs share the four digits of the voltage in the same way.

export type SupplyKnob = 'coarse' | 'fine' | 'current';

/** The digits of each knob, as powers of ten, in the order in which a press goes through them. */
export const KNOB_DIGITS: Record<SupplyKnob, readonly number[]> = {
  coarse: [1, 0],
  fine: [-1, -2],
  current: [0, -1, -2, -3],
};

export interface DigitState {
  digits: Record<SupplyKnob, number>;
  /** The knob that was touched last, for as long as its digit blinks. */
  setting: SupplyKnob | null;
}

const AT_FIRST: DigitState = { digits: { coarse: 0, fine: -1, current: -1 }, setting: null };
const BLINKS_MS = 3000;

/** The next digit after a press. */
export function nextDigit(knob: SupplyKnob, digit: number): number {
  const all = KNOB_DIGITS[knob];
  return all[(all.indexOf(digit) + 1) % all.length] ?? digit;
}

/**
 * A setting after its knob is turned `by` so much. The whole number changes, not only the digit, so
 * going past 9 carries into the digit before it, and going below 0 borrows from it.
 */
export function turned(value: number, by: number, step: number, min: number, max: number): number {
  const next = value + Math.sign(by) * Math.max(Math.abs(by), step);
  return Number(Math.min(max, Math.max(min, next)).toFixed(4));
}

class Digits {
  readonly state = new Observable(AT_FIRST);
  #timer = 0;

  readonly press = (knob: SupplyKnob): void => {
    const { digits } = this.state.get();
    this.#set({ ...digits, [knob]: nextDigit(knob, digits[knob]) }, knob);
  };

  readonly touch = (knob: SupplyKnob): void => this.#set(this.state.get().digits, knob);

  readonly rest = (): void => {
    clearTimeout(this.#timer);
    const state = this.state.get();
    if (state.setting) this.state.set({ ...state, setting: null });
  };

  #set(digits: DigitState['digits'], setting: SupplyKnob): void {
    clearTimeout(this.#timer);
    this.state.set({ digits, setting });
    this.#timer = window.setTimeout(this.rest, BLINKS_MS);
  }
}

/** Like the real one's, they last as long as it is switched on, and are not part of the circuit. */
const supplies = new Map<string, Digits>();

export function useDigits(partId: string, power: boolean) {
  let digits = supplies.get(partId);
  if (!digits) {
    digits = new Digits();
    supplies.set(partId, digits);
  }
  const { rest, press, touch, state } = digits;
  useEffect(() => {
    if (!power) rest();
  }, [power, rest]);
  return { ...useObservable(state), press, touch };
}
