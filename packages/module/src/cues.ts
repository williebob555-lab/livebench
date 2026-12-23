/** Moments worth hearing that are not visible in the circuit. */
export type Cue = 'passed' | 'notPassed' | 'bought' | 'continuity';

/** Carries cues from the features that know about them to the one that makes sounds. */
export class Cues {
  readonly #listeners = new Set<(cue: Cue) => void>();

  readonly give = (cue: Cue): void => {
    for (const listener of [...this.#listeners]) listener(cue);
  };

  readonly listen = (listener: (cue: Cue) => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
}
