/** What the user can map the wheel to on a surface that zooms. */
export type WheelGesture = 'zoom' | 'scrollAcross' | 'scrollUp';

/** What one movement of the wheel or of two fingers does, from its first event to its last. */
type WheelUse = 'zoom' | 'pinch' | 'across' | 'up' | 'free' | 'nothing';

export type WheelStep =
  { kind: 'zoom'; factor: number } | { kind: 'pan'; x: number; y: number } | { kind: 'nothing' };

/** A pause this long, in milliseconds, ends a movement. */
const PAUSE = 250;
/** Some systems count lines instead of pixels. */
const LINE = 33;
/** One notch of a usual wheel makes everything an eighth larger or smaller. */
const WHEEL_SPEED = 0.0012;
const PINCH_SPEED = 0.012;
/**
 * Seconds in which most of a zoom has been followed. Just enough to round off the steps of a wheel
 * with notches. More than this feels like dragging a weight.
 */
export const ZOOM_GLIDE = 0.02;
/** Pinching comes in small steps. A larger one is a wheel. */
const PINCH_STEP = 10;

/**
 * Decides what the wheel does over the bench and other surfaces that zoom. Its events do not say
 * which device they come from, and the size of a step says nothing: smooth wheels send many small
 * ones of changing size. So a movement is judged once, by the user's own mapping, and does that one
 * thing until it ends.
 */
export class Wheel {
  readonly #does: (gesture: WheelGesture, event: WheelEvent) => boolean;
  #use: WheelUse = 'nothing';
  #keys = '';
  #last = Number.NEGATIVE_INFINITY;

  constructor(does: (gesture: WheelGesture, event: WheelEvent) => boolean) {
    this.#does = does;
  }

  turn(event: WheelEvent): WheelStep {
    const { ctrlKey, shiftKey, altKey, metaKey, timeStamp } = event;
    const keys = [ctrlKey, shiftKey, altKey, metaKey].join();
    if (timeStamp - this.#last > PAUSE || keys !== this.#keys) this.#use = this.#judge(event);
    this.#last = timeStamp;
    this.#keys = keys;

    const size = event.deltaMode === 1 ? LINE : 1;
    const x = event.deltaX * size;
    const y = event.deltaY * size;
    // With Shift, some systems already turn the wheel sideways.
    const turned = y || x;
    switch (this.#use) {
      case 'zoom':
        return { kind: 'zoom', factor: Math.exp(-y * WHEEL_SPEED) };
      case 'pinch': {
        const step = Math.min(PINCH_STEP, Math.max(-PINCH_STEP, y));
        return { kind: 'zoom', factor: Math.exp(-step * PINCH_SPEED) };
      }
      case 'across':
        return { kind: 'pan', x: -turned, y: 0 };
      case 'up':
        return { kind: 'pan', x: 0, y: -turned };
      case 'free':
        return { kind: 'pan', x: -x, y: -y };
      default:
        return { kind: 'nothing' };
    }
  }

  #judge(event: WheelEvent): WheelUse {
    const { ctrlKey, shiftKey, altKey, deltaX, deltaY, deltaMode } = event;
    const isPlain = !ctrlKey && !shiftKey && !altKey;
    // Two fingers moving sideways, or a wheel that tilts.
    if (isPlain && Math.abs(deltaX) > Math.abs(deltaY)) return 'free';
    // Browsers report pinching on a touchpad as Ctrl and the wheel.
    if (ctrlKey && deltaMode === 0 && Math.abs(deltaY) < PINCH_STEP) return 'pinch';
    if (this.#does('scrollAcross', event)) return 'across';
    if (this.#does('scrollUp', event)) return isPlain ? 'free' : 'up';
    return this.#does('zoom', event) ? 'zoom' : 'nothing';
  }
}
