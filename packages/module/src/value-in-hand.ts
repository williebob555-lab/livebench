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

/** Whoever can put values into parts. The bench is the only one. */
export interface ValueTaker {
  /** Shows where a dragged value would go if it was let go here. */
  over(text: string, at: ScreenPoint): Taking | null;
  /** Puts it there, or says why it does not fit. */
  drop(text: string, at: ScreenPoint): void;
  /** The drag is over, or was given up. */
  leave(): void;
}

/** Brings a value such as '4.7 kΩ' from where it was worked out into a part. */
export class ValueInHand {
  /** Copied a moment ago, so that a click on the label of a part puts it there. */
  readonly copied = new Observable<string | null>(null);
  taker: ValueTaker | null = null;
}
