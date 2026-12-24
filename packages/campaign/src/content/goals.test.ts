import { describe, expect, test } from 'vitest';
import type { Challenge } from '../model/types.ts';
import { skills } from './index.ts';

/** A goal is read alone, in a card on the bench, by someone who has not read the others. */
describe.for(
  skills.flatMap(({ id, challenge }): [string, Challenge][] =>
    challenge ? [[id, challenge]] : [],
  ),
)('the goals of %s', ([, { goals, bonuses }]) => {
  const texts = [...goals, ...bonuses].map(({ text }) => text);

  test('are sentences of their own', () => {
    for (const text of texts) {
      expect(text).toMatch(/^[A-Z].*[.]$/);
      expect(text, 'leans on the one before').not.toMatch(/^(And|Also|Then|In between|Still)\b/);
      expect(text, 'has no verb').toMatch(
        /\b(is|are|gets?|gives?|goes|stays?|never|reach(es)?|flows?|falls?|comes|has|have|takes|arrives|works|swings|flashes|plays|turns|rests|carries)\b/,
      );
    }
    expect(new Set(texts).size).toBe(texts.length);
  });

  test('say what the limits are', () => {
    const scale: Record<string, number[]> = { V: [1, 1e3], A: [1, 1e3, 1e6], '%': [100], Hz: [1] };
    for (const { text, min, max, unit } of goals) {
      const numbers = [...text.matchAll(/(\d+(?:\.\d+)?)/g)].map(([number]) => Number(number));
      // Light and dark are plain to see, and around zero both limits are the same.
      const isPlain = /\b(dark|off|on|half)\b/.test(text) && !/%|(gets|gives) .*\d V/.test(text);
      const isTuned = / within /.test(text);
      if (isPlain || isTuned || unit === undefined || unit === '×') continue;
      const limits = [min, max].filter((limit) => limit !== undefined).map(Math.abs);
      const isSaid = limits.some((limit) =>
        (scale[unit] ?? [1]).some((by) =>
          numbers.some((n) => Math.abs(n / (limit * by) - 1) < 0.03),
        ),
      );
      expect(isSaid, `${text} (${min} to ${max} ${unit})`).toBe(true);
    }
  });
});
