import type { ParamValue, Point } from '@livebench/catalog';
import type { Rotation } from '@livebench/document';
import { Observable } from '@livebench/ui';

/** A place in the window. */
export interface ScreenPoint {
  clientX: number;
  clientY: number;
}

/** What would take the value here. */
export interface Taking {
  /** The name of the part, such as 'R1'. */
  part: string;
  /** Whether the value is of the right kind and size for it. */
  fits: boolean;
}

/** A part from the parts list, with the values that were worked out for it. */
export interface PartInHand {
  type: string;
  preset?: string;
  params?: Record<string, ParamValue>;
  /** Its name, if no other part has it already. */
  name?: string;
}

/** Parts to be put into a circuit at once, with their wires. */
export interface Assembly {
  /** For the list of steps to undo. */
  label: string;
  parts: readonly (PartInHand & {
    id: string;
    /** Taken if there is room. Otherwise the part goes beside it. */
    at: Point;
    rotation?: Rotation;
    mirrored?: boolean;
  })[];
  wires: readonly [from: PinOfPart, to: PinOfPart][];
  /** Wires that have to go first. */
  remove?: readonly string[];
}

export interface PinOfPart {
  part: string;
  terminal: string;
}

/** Whoever can put values into parts. The bench is the only one. */
export interface ValueTaker {
  /** Shows where a dragged value would go if it was let go here. */
  over(text: string, at: ScreenPoint): Taking | null;
  /** Puts it there, or says why it does not fit. */
  drop(text: string, at: ScreenPoint): void;
  /**
   * A new part follows the pointer until it is put down. Without a pointer, it goes where there is
   * room.
   */
  hold(part: PartInHand, withPointer: boolean): void;
  /** Puts parts into the circuit and connects them, as one step to undo. */
  build(assembly: Assembly): void;
  /** The drag is over, or was given up. */
  leave(): void;
}

/** Brings a value such as '4.7 kΩ' from where it was worked out into a part. */
export class ValueInHand {
  /** Copied a moment ago, so that a click on the label of a part puts it there. */
  readonly copied = new Observable<string | null>(null);
  /** Where it was copied. A click in the notepad does not put the notepad's own results there. */
  from: 'notepad' | 'page' = 'notepad';
  taker: ValueTaker | null = null;

  copy(text: string, from: ValueInHand['from']): void {
    this.from = from;
    this.copied.set(text);
  }
}
