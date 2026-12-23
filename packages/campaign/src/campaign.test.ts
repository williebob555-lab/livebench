import { describe, expect, test, vi } from 'vitest';
import { equipment, paths, skillById, skills } from './content/index.ts';
import { campaignAccess } from './model/access.ts';
import {
  type CampaignEvent,
  type Progress,
  parseLog,
  serializeLog,
  skillState,
  summarize,
} from './model/progress.ts';

const nothing = summarize([], 0);
const having = (changes: Partial<Progress>): Progress => ({ ...nothing, ...changes });
const pass = (id: string, at: number, skill = 'set-the-current'): CampaignEvent => ({
  id,
  at,
  kind: 'passed',
  skill,
  reward: 15,
});

describe('progress', () => {
  test('is the same whatever order the devices are read in', () => {
    const laptop: CampaignEvent[] = [
      pass('a', 1),
      { id: 'b', at: 5, kind: 'bought', equipment: 'scope-pocket', price: 10.1 },
    ];
    const desktop: CampaignEvent[] = [
      // Passed and bought again before the folder had synced.
      pass('c', 2),
      { id: 'd', at: 6, kind: 'bought', equipment: 'scope-pocket', price: 10.1 },
      { id: 'e', at: 7, kind: 'destroyed', skill: 'x', parts: [{ type: 'led', price: 0.2 }] },
    ];
    const one = summarize([...laptop, ...desktop], 0);
    expect(one).toEqual(summarize([...desktop, ...laptop, ...laptop], 0));
    expect(one.money).toBe(4.7);
  });

  test('survives being saved, and skips events from newer versions', () => {
    const text = serializeLog([pass('a', 1), { id: 'z', at: 2, kind: 'medal' } as never]);
    expect(parseLog(text)).toEqual([pass('a', 1)]);
    expect(parseLog('{"format":"other"}')).toBeNull();
    expect(parseLog('{')).toBeNull();
  });
});

describe('the skill tree', () => {
  const introduction = skills.filter((skill) => skill.path === null);

  test('has unique ids and only leads to skills that exist', () => {
    expect(skillById.size).toBe(skills.length);
    for (const skill of skills) for (const id of skill.after) expect(skillById.has(id)).toBe(true);
  });

  test('starts with a single line of steps', () => {
    for (const [index, skill] of introduction.entries()) {
      expect(skill.after).toEqual(index === 0 ? [] : [introduction[index - 1]?.id]);
    }
  });

  test('opens every path at once after the introduction, and none needs another', () => {
    const progress = having({ passed: new Set(introduction.map((skill) => skill.id)) });
    for (const path of paths) {
      const own = skills.filter((skill) => skill.path === path.id);
      expect(own.some((skill) => skillState(skill, progress) === 'open')).toBe(true);
      const allowed = new Set([...own, ...introduction].map((skill) => skill.id));
      for (const skill of own) expect(skill.after.every((id) => allowed.has(id))).toBe(true);
    }
  });

  test('can be completed', () => {
    const passed = new Set<string>();
    for (let round = 0; round < skills.length; round += 1) {
      for (const skill of skills) {
        if (skillState(skill, having({ passed })) === 'open') passed.add(skill.id);
      }
    }
    expect(passed.size).toBe(skills.length);
  });

  test('puts no two skills in the same place', () => {
    const places = skills.map(({ path, at }) => `${path} ${at.x} ${at.y}`);
    expect(new Set(places).size).toBe(places.length);
  });
});

describe('challenges', () => {
  const written = skills.flatMap((s) =>
    s.challenge ? [{ skill: s, challenge: s.challenge }] : [],
  );

  test('are written for the introduction and at the start of every path', () => {
    const starts = skills.filter((skill) => skill.path === null);
    for (const skill of starts) expect(skill.challenge, skill.id).toBeDefined();
    for (const { id } of paths) {
      expect(written.some(({ skill }) => skill.path === id)).toBe(true);
    }
  });

  test.for(written)('$skill.id refers only to its own tests and parts', ({ challenge }) => {
    const tests = new Set(challenge.tests.map(({ id }) => id));
    const given = new Set(challenge.given.map(({ id }) => id));
    const goals = [...challenge.goals, ...challenge.bonuses.flatMap((bonus) => bonus.goals)];
    for (const goal of goals) {
      expect(tests.has(goal.test), goal.id).toBe(true);
      expect(goal.min ?? goal.max, goal.id).toBeDefined();
    }
    for (const change of challenge.tests.flatMap((t) => t.set ?? [])) {
      expect(given.has(change.part)).toBe(true);
    }
  });

  test.for(written)('$skill.id is solvable with the parts at hand', ({ skill, challenge }) => {
    // The least a learner can own here: one shortest way through the tree.
    const parts = new Set(skill.parts);
    for (let at = skill.after[0]; at; at = skillById.get(at)?.after[0]) {
      for (const part of skillById.get(at)?.parts ?? []) parts.add(part);
    }
    for (const solution of Object.values(challenge.solutions)) {
      for (const { type } of Object.values(solution.parts)) expect(parts).toContain(type);
    }
  });
});

describe('access', () => {
  const show = vi.fn();
  const world = { skills, paths, equipment, show };

  test('lends the parts of the current skill and keeps them after passing', () => {
    const led = skillById.get('set-the-current');
    expect(campaignAccess(nothing, led, world).part('led').available).toBe(true);
    const locked = campaignAccess(nothing, undefined, world).part('led');
    if (locked.available) throw new Error('It should be locked');
    expect(locked.reason).toBe('Unlocks with "Set the current".');
    locked.show();
    expect(show).toHaveBeenCalledWith({ skill: 'set-the-current' });
    const passed = having({ passed: new Set(['set-the-current']) });
    expect(campaignAccess(passed, undefined, world).part('led').available).toBe(true);
  });

  test('uses the best instrument that is owned', () => {
    const gifted = having({ passed: new Set(['let-the-music-through']) });
    expect(campaignAccess(gifted, undefined, world).limits('hantek-dso2d15')?.channels).toBe(1);
    const bought = having({ ...gifted, equipment: new Set(['scope-hantek']) });
    expect(campaignAccess(bought, undefined, world).limits('hantek-dso2d15')).toBeNull();
    expect(campaignAccess(nothing, undefined, world).part('hantek-dso2d15').available).toBe(false);
  });
});

describe('the shop', () => {
  test('offers every grade of every instrument once', () => {
    const grades = equipment.map(({ instrument, grade }) => `${instrument} ${grade}`);
    expect(new Set(grades).size).toBe(equipment.length);
    expect(new Set(equipment.map(({ id }) => id)).size).toBe(equipment.length);
    for (const { gift } of skills) {
      if (gift) expect(equipment.some(({ id }) => id === gift)).toBe(true);
    }
  });
});
