import { SILENT_DB, type Stereo } from '@livebench/protocol';
import { toDecibels } from './decibels.ts';

const HOLD_SECONDS = 1.2;
const PEAK_FALL = 24;
const BAR_FALL = 60;

/** One bar of a level meter, in dB: rises at once, falls at a readable pace. */
export class Ballistics {
  bar = SILENT_DB;
  peak = SILENT_DB;
  #heldFor = 0;

  update(rms: number, peak: number, seconds: number): void {
    this.bar = Math.max(toDecibels(rms), this.bar - BAR_FALL * seconds, SILENT_DB);
    const now = toDecibels(peak);
    if (now >= this.peak) {
      this.peak = now;
      this.#heldFor = 0;
      return;
    }
    this.#heldFor += seconds;
    if (this.#heldFor > HOLD_SECONDS) {
      this.peak = Math.max(now, this.peak - PEAK_FALL * seconds, SILENT_DB);
    }
  }

  get isAtRest(): boolean {
    return this.bar <= SILENT_DB && this.peak <= SILENT_DB;
  }
}

export interface StereoLevel {
  rms: Stereo;
  peak: Stereo;
}

export const SILENCE: StereoLevel = { rms: [0, 0], peak: [0, 0] };
