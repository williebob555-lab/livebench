import { Observable } from '@livebench/ui';
import { rulerScale } from './timeline-scale.ts';

/** What the view has to know about time in the circuit. A frame has all of it. */
export interface TimeState {
  time: number;
  historyStart: number;
  historyEnd: number;
  playing: boolean;
  backward: boolean;
}

/** Seconds of real time that the present moment takes to cross the view, unless zoomed. */
const CROSSING = 10;
const SHORTEST = 1e-8;
/** Longest step from mark to mark. Working out more at once would keep people waiting. */
const LONGEST_STEP = 0.5;
/** Empty space before the beginning, as a share of the view, so that it can be seen and grabbed. */
const MARGIN = 0.02;
/** Where the present moment stays while the ruler runs past it. */
const LEAD = 0.8;
/** How quickly movements of the view settle, in seconds. */
const SETTLING = 0.055;

interface Range {
  start: number;
  span: number;
}

/**
 * The stretch of time that the timeline shows. Its scale only changes when the user zooms or
 * changes the speed, never by itself while time runs.
 */
export class TimelineView {
  /** Seconds between two marks of the ruler, which is also how far a step goes. */
  readonly step = new Observable(0.2);
  /** Jumps instead of gliding. */
  instant = false;
  /** Called when the view has somewhere to go. Then `advance` has to be called until it `rests`. */
  onMove: () => void = () => {};

  #shown: Range = { start: -MARGIN * CROSSING, span: CROSSING };
  #target: Range = { ...this.#shown };
  #speed = 1;
  #width = 600;
  #following = true;
  #state: TimeState | null = null;

  get start(): number {
    return this.#shown.start;
  }
  get span(): number {
    return this.#shown.span;
  }
  get end(): number {
    return this.#shown.start + this.#shown.span;
  }

  get rests(): boolean {
    const away = Math.abs(this.#target.start - this.#shown.start) / this.#target.span;
    return away < 1e-4 && this.#target.span === this.#shown.span;
  }

  /** Where a moment is, from 0 at the left to 1 at the right. */
  shareOf(time: number): number {
    return (time - this.#shown.start) / this.#shown.span;
  }
  timeAt(share: number): number {
    return this.#shown.start + share * this.#shown.span;
  }

  resize(width: number): void {
    this.#width = Math.max(1, width);
    this.#measure();
  }

  /** Call for every frame, with the real seconds since the last one. */
  advance(state: TimeState | null, seconds: number, options: { hold?: boolean } = {}): void {
    if (!state) {
      if (this.#state) this.home();
      this.#state = null;
      return;
    }
    const before = this.#state;
    this.#state = state;
    if (before && state.playing && !before.playing) this.#following = true;
    if (!options.hold) this.#follow(state, before);
    this.#target.start = this.#clamp(this.#target);
    const share = this.instant ? 1 : 1 - Math.exp(-seconds / SETTLING);
    this.#shown.start += (this.#target.start - this.#shown.start) * share;
    this.#shown.span += (this.#target.span - this.#shown.span) * share;
    if (Math.abs(this.#target.span / this.#shown.span - 1) < 1e-4) {
      this.#shown.span = this.#target.span;
    }
  }

  /** Shows less with a factor below 1, and more above it. The moment at `share` stays there. */
  zoom(factor: number, share = this.#anchor()): void {
    const moment = this.timeAt(share);
    const longest = this.#longest();
    const span = Math.min(longest, Math.max(SHORTEST, this.#target.span * factor));
    this.#target = { start: moment - share * span, span };
    this.#target.start = this.#clamp(this.#target);
    this.#measure();
  }

  /** Ends every movement where it is, so that nothing slides away under a hand that takes hold. */
  stop(): void {
    this.#target = { ...this.#shown };
    this.#measure();
  }

  /** Moves the view by a share of its width. */
  pan(share: number): void {
    this.moveTo(this.#target.start + share * this.#target.span);
  }

  /** Puts `start` at the left edge at once, as when it is dragged. */
  moveTo(start: number): void {
    const next = this.#clamp({ start, span: this.#target.span });
    this.#target.start = next;
    this.#shown.start = next;
    this.onMove();
    const now = this.#state && (this.#state.time - next) / this.#target.span;
    if (now !== null) this.#following = now >= 0 && now <= LEAD;
  }

  /** Fits everything that is recorded. */
  showAll(): void {
    if (!this.#state) return;
    const { historyStart, historyEnd } = this.#state;
    const span = Math.max((historyEnd - historyStart) * 1.06, 1e-6);
    this.#target = { start: historyStart - MARGIN * span, span };
    this.#following = true;
    this.#measure();
  }

  /** Brings the present moment back into view. */
  showNow(): void {
    this.#following = true;
    this.onMove();
  }

  /** In slow time less happens, so the view shows as much less. */
  setSpeed(speed: number): void {
    const factor = speed / this.#speed;
    this.#speed = speed;
    if (factor !== 1) this.zoom(factor, this.#anchor());
  }

  /** The beginning, at the scale that suits the speed. */
  home(): void {
    const span = CROSSING * this.#speed;
    this.#target = { start: 0 - MARGIN * span, span };
    this.#following = true;
    this.#measure();
  }

  /** The present moment, if it is in view, or else the middle. */
  #anchor(): number {
    const now = this.#state ? this.shareOf(this.#state.time) : 0.5;
    return now >= 0 && now <= 1 ? now : 0.5;
  }

  #follow(state: TimeState, before: TimeState | null): void {
    const target = this.#target;
    const now = (state.time - target.start) / target.span;
    const moved = before ? state.time - before.time : 0;
    if (!state.playing) {
      if (moved === 0 && !this.#following) return;
      // A step or a jump that leaves the view turns the page.
      if (now > 1 - MARGIN) target.start = state.time - 0.2 * target.span;
      else if (now < MARGIN / 2) target.start = state.time - LEAD * target.span;
      this.#following = false;
      return;
    }
    const [from, to] = state.backward ? [1 - LEAD, 1] : [0, LEAD];
    if (now >= from && now <= to) this.#following = true;
    else if (this.#following) {
      const share = now < from ? from : to;
      // With the ruler running, only what is left of an earlier movement still has to settle.
      const shown = this.shareOf(state.time);
      if (shown < from || shown > to) this.#shown.start += moved;
      target.start = state.time - share * target.span;
    }
  }

  #longest(): number {
    const recorded = this.#state ? this.#state.historyEnd - this.#state.historyStart : 0;
    return Math.max(2 * CROSSING, 1.25 * recorded);
  }

  #clamp({ start, span }: Range): number {
    const { historyStart, historyEnd } = this.#state ?? { historyStart: 0, historyEnd: 0 };
    const first = historyStart - MARGIN * span;
    return Math.max(first, Math.min(start, historyEnd - 0.1 * span));
  }

  #measure(): void {
    if (this.instant) this.#shown = { ...this.#target };
    this.onMove();
    this.step.set(Math.min(LONGEST_STEP, rulerScale(this.#target.span, this.#width).minor));
  }
}
