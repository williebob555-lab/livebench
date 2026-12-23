/** Slower than this, a computer has trouble drawing. In seconds from one picture to the next. */
const SLOW = 0.04;
/** At least this many pictures a second, whatever they take. */
const LONGEST = 0.25;

/**
 * Leaves time for everything else on a computer that draws slowly, such as one without a graphics
 * card. A picture that took long is followed by a pause of the same length, so that the controls
 * still answer and time in the circuit keeps running.
 */
export class Pace {
  #hasDrawn = false;
  #pause = 0;

  /** Whether to draw now. To be called for every picture that there is something new to show in. */
  allows(seconds: number): boolean {
    if (this.#hasDrawn) this.#pause = seconds > SLOW ? Math.min(LONGEST, seconds) : 0;
    else this.#pause -= seconds;
    this.#hasDrawn = this.#pause <= 0;
    return this.#hasDrawn;
  }
}
