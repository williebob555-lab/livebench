import { describe, expect, it } from 'vitest';
import { Pace } from './pace.ts';

/** How many of these frames are drawn if drawing one takes `busy` seconds and skipping it `idle`. */
function drawn(frames: number, busy: number, idle: number): number {
  const pace = new Pace();
  let count = 0;
  let seconds = idle;
  for (let i = 0; i < frames; i += 1) {
    const draws = pace.allows(seconds);
    if (draws) count += 1;
    seconds = draws ? busy : idle;
  }
  return count;
}

describe('Pace', () => {
  it('draws every frame on a computer that keeps up', () => {
    expect(drawn(60, 1 / 60, 1 / 60)).toBe(60);
    expect(drawn(60, 1 / 30, 1 / 60)).toBe(60);
  });

  it('pauses for as long as a slow picture took', () => {
    // 0.1 s for a picture is followed by five empty frames of 0.02 s.
    expect(drawn(60, 0.1, 0.02)).toBeGreaterThanOrEqual(10);
    expect(drawn(60, 0.1, 0.02)).toBeLessThanOrEqual(13);
  });

  it('never stops for long', () => {
    expect(drawn(100, 5, 0.05)).toBeGreaterThan(10);
  });
});
