/** Decisions about the game that are easy to change in one place. */
export declare const rules: {
  startingMoney: number;
  /** For using the idea of a challenge once more, with other numbers. */
  again: number;
  /**
   * What a destroyed part costs. Experiments on the bench are always free. With 'when-checked', a
   * part that is destroyed while a circuit is being checked has to be paid for.
   */
  destroyedParts: 'free' | 'when-checked';
};
export declare const partPrice: (type: string) => number;
