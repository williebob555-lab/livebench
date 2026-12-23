import type { Progress, SkillState } from '../../model/progress.ts';
import { skillState } from '../../model/progress.ts';
import type { Skill } from '../../model/types.ts';
import { type Trace, traces, wayTo } from './layout.ts';

/** Grid units per second. */
const SPEED = 14;
const LANDING = 0.45;

/**
 * What is seen after passing a skill: light runs from the centre to it, its part lands on the
 * board, and the light goes on to wake up what it opened.
 */
export class Arrival {
  readonly #skill: Skill;
  readonly #opened: ReadonlySet<string>;
  readonly #way: { trace: Trace; from: number }[] = [];
  readonly #onward: Trace[];
  readonly #lands: number;
  readonly duration: number;

  constructor(skill: Skill, opened: readonly Skill[], progress: Progress) {
    this.#skill = skill;
    this.#opened = new Set(opened.map(({ id }) => id));
    let distance = 0;
    for (const trace of wayTo(skill, progress.passed)) {
      this.#way.push({ trace, from: distance });
      distance += trace.length;
    }
    this.#lands = distance / SPEED;
    this.#onward = traces.filter(({ from }) => from.id === skill.id);
    const longest = Math.max(0, ...this.#onward.map(({ length }) => length));
    this.duration = this.#lands + LANDING + longest / SPEED;
  }

  /** Distances reached by the light, for the traces that it is on. */
  light(time: number): Map<string, number> {
    const result = new Map<string, number>();
    for (const { trace, from } of this.#way) {
      const reached = time * SPEED - from;
      if (reached < trace.length) result.set(trace.key, Math.max(0, reached));
    }
    for (const trace of this.#onward) {
      result.set(trace.key, Math.max(0, (time - this.#lands - LANDING) * SPEED));
    }
    return result;
  }

  stateOf(skill: Skill, progress: Progress, time: number): SkillState {
    const state = skillState(skill, progress);
    if (skill.id === this.#skill.id && time < this.#lands) return 'open';
    if (!this.#opened.has(skill.id)) return state;
    const feeding = this.#onward.find(({ to }) => to?.id === skill.id);
    const awake = this.#lands + LANDING + (feeding?.length ?? 0) / SPEED;
    return time < awake ? 'locked' : state;
  }

  landing(skill: Skill, time: number): number {
    if (skill.id !== this.#skill.id) return 1;
    return Math.min(1, Math.max(0, (time - this.#lands) / LANDING));
  }
}
