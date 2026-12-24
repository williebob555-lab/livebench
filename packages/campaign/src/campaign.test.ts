import { catalog } from '@livebench/catalog';
import { addPart, createDocument, placedLeads, removeItems } from '@livebench/document';
import { describe, expect, test, vi } from 'vitest';
import { equipment, paths, skillById, skills } from './content/index.ts';
import { relatives } from './content/relatives.ts';
import { campaignAccess, upgradeInstruments } from './model/access.ts';
import {
  addListening,
  applySolution,
  hasListening,
  prepareCheck,
  restoreGiven,
  startingCircuit,
} from './model/check.ts';
import { conditionsOf, restoreSettings } from './model/given.ts';
import {
  type CampaignEvent,
  type Progress,
  parseLog,
  serializeLog,
  skillState,
  summarize,
} from './model/progress.ts';
import type { Challenge, Skill, Solution } from './model/types.ts';
import { CENTRE, NAME_SIZE, namePlace, pictureSize, wayTo, wires } from './ui/map/layout.ts';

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

test('a passed challenge that is restarted is open until it is solved again', () => {
  const again = (id: string, at: number, kind: 'restarted' | 'repeated'): CampaignEvent => ({
    id,
    at,
    kind,
    skill: 'set-the-current',
  });
  const during = summarize([pass('a', 1), again('r', 2, 'restarted')], 0);
  expect(during.replaying.has('set-the-current')).toBe(true);
  expect(during.passed.has('set-the-current')).toBe(true);
  const after = summarize([pass('a', 1), again('r', 2, 'restarted'), again('s', 3, 'repeated')], 0);
  expect(after.replaying.size).toBe(0);
  expect(after.money).toBe(15);
});

describe('the parts of a challenge', () => {
  const all = skills.flatMap(({ id, challenge }) => (challenge ? [{ id, challenge }] : []));

  test.for(all)('$id starts with the settings that it is tested with', ({ id, challenge }) => {
    const document = startingCircuit(skillById.get(id) as Skill, challenge, catalog);
    expect(restoreSettings(document, challenge, catalog)).toEqual([]);
  });

  test('are fixed, except for knobs and what the challenge is about', () => {
    const access = (id: string) =>
      campaignAccess(nothing, skillById.get(id), { skills, paths, equipment, show: () => {} });
    const divider = access('split-the-voltage');
    expect(divider.fixed('load', 'resistance')).toContain('Device');
    expect(divider.fixed('battery')).not.toBeNull();
    // A part of one's own.
    expect(divider.fixed('r1', 'resistance')).toBeNull();
    const music = access('let-the-music-through');
    expect(music.fixed('player', 'frequency')).toBeNull();
    expect(music.fixed('player', 'offset')).not.toBeNull();
    expect(access('turn-it-to-taste').fixed('tone', 'position')).toBeNull();
  });

  test('keep what may be explored when the rest is restored', () => {
    const skill = skillById.get('let-the-music-through') as Skill;
    const challenge = skill.challenge as Challenge;
    const document = startingCircuit(skill, challenge, catalog);
    const player = document.parts.player;
    Object.assign(player?.params ?? {}, { frequency: 200, offset: 1 });
    expect(restoreSettings(document, challenge, catalog)).toEqual(['Music player']);
    expect(player?.params).toMatchObject({ frequency: 200, offset: 4.5 });
    expect(conditionsOf(challenge, 'bass', document, catalog)).toMatchObject([
      { part: 'Music player', tested: 50, bench: 200 },
    ]);
  });
});

describe('resetting progress', () => {
  const reset = (id: string, at: number, run: number): CampaignEvent => ({
    id,
    at,
    run,
    kind: 'reset',
  });

  test('begins from nothing, and counts what is earned afterwards', () => {
    const before = [pass('a', 1), pass('b', 2, 'split-the-voltage')];
    expect(summarize([...before, reset('r', 3, 1)], 10)).toEqual(summarize([], 10));
    const after = summarize([...before, reset('r', 3, 1), { ...pass('c', 4), run: 1 }], 10);
    expect([...after.passed]).toEqual(['set-the-current']);
    expect(after.money).toBe(25);
  });

  test('also clears what a device did that had not heard of it, whatever its clock says', () => {
    const late = pass('late', 1000);
    expect(summarize([reset('r', 3, 1), late], 0).passed.size).toBe(0);
  });

  test('on two devices at once is one reset', () => {
    const progress = summarize(
      [
        reset('r', 3, 1),
        { ...pass('a', 4), run: 1 },
        reset('s', 5, 1),
        { ...pass('b', 6, 'split-the-voltage'), run: 1 },
      ],
      0,
    );
    expect(progress.passed.size).toBe(2);
  });

  test('survives being saved', () => {
    const events = [reset('r', 3, 1), { ...pass('a', 4), run: 1 }];
    expect(parseLog(serializeLog(events))).toEqual(events);
    expect(parseLog(serializeLog([{ ...pass('a', 4), run: 'x' } as never]))).toEqual([]);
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

describe('the challenges', () => {
  /** Parts that everyone has when a skill opens, whichever way they came. */
  const available = (id: string): Set<string> => {
    const skill = skillById.get(id);
    const [first = new Set<string>(), ...rest] = (skill?.after ?? []).map(available);
    const shared = [...first].filter((part) => rest.every((way) => way.has(part)));
    return new Set([...shared, ...(skill?.parts ?? [])]);
  };

  test('can be solved with the parts that everyone has by then', () => {
    for (const { id, challenge } of skills) {
      if (!challenge) continue;
      const { goals, bonuses } = challenge.solutions;
      for (const { type } of [goals, bonuses].flatMap((s) => Object.values(s?.parts ?? {}))) {
        expect(available(id), `${type} in ${id}`).toContain(type);
      }
    }
  });
});

describe('the map', () => {
  test('leaves room around every skill', () => {
    for (const a of skills) {
      for (const b of skills) {
        if (a === b) continue;
        const [dx, dy] = [Math.abs(a.at.x - b.at.x), Math.abs(a.at.y - b.at.y)];
        expect(dx >= 3.5 || dy >= 3, `${a.id} and ${b.id}`).toBe(true);
      }
    }
  });

  test('keeps pictures and names clear of each other', () => {
    const boxes = skills.flatMap((skill) => {
      const { x, y } = skill.at;
      const half = pictureSize(skill);
      const name = namePlace(skill);
      const width = (skill.title.length + 2) * NAME_SIZE * 0.54;
      const left =
        name.align === 'left' ? name.x : name.align === 'right' ? name.x - width : -width / 2;
      return [
        { of: skill.id, x: x - half.x, y: y - half.y, right: x + half.x, bottom: y + half.y },
        {
          of: `${skill.id} (name)`,
          x: x + left,
          y: y + name.y - NAME_SIZE / 2,
          right: x + left + width,
          bottom: y + name.y + NAME_SIZE / 2,
        },
      ];
    });
    boxes.push({ of: 'centre', x: -2.4, y: -1.8, right: 2.4, bottom: 1.8 });
    for (const { id, sign, title, promise } of paths) {
      const half = Math.max(title.length * 0.6, promise.length * 0.27) / 2;
      const { x, y } = sign;
      boxes.push({ of: `${id} (sign)`, x: x - half, y: y - 0.7, right: x + half, bottom: y + 1.4 });
    }
    const overlaps = boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter((b) => a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom)
        .map((b) => `${a.of} / ${b.of}`),
    );
    expect(overlaps).toEqual([]);

    const names = boxes.filter(({ of }) => of.includes('('));
    const crossings = wires.flatMap(({ key, points }) =>
      names
        .filter((name) =>
          points.some(({ x, y }) => x > name.x && x < name.right && y > name.y && y < name.bottom),
        )
        .map(({ of }) => `${key} / ${of}`),
    );
    expect(crossings).toEqual([]);
  });

  test('lays a wire from every skill to what it opens', () => {
    for (const { points, to } of wires) {
      const end = to?.at ?? CENTRE;
      expect(points.at(-1)?.x).toBeCloseTo(end.x);
      expect(points.at(-1)?.y).toBeCloseTo(end.y);
    }
    expect(wires).toHaveLength(1 + skills.reduce((sum, { after }) => sum + after.length, 0));
  });

  test('sends light from the centre to a passed skill', () => {
    const passed = new Set(['let-the-music-through', 'clip-the-tops', 'bend-it-softly']);
    const way = wayTo(skillById.get('build-overdrive') as Skill, passed);
    expect(way.map(({ to }) => to?.id)).toEqual([
      'clip-the-tops',
      'bend-it-softly',
      'build-overdrive',
    ]);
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

  test('explains when a part unlocks that no challenge is about', () => {
    const { part } = campaignAccess(nothing, undefined, world);
    expect(part('photoresistor')).toMatchObject({
      available: false,
      reason: 'Unlocks with "Split the voltage".',
    });
    expect(part('electret-microphone')).toMatchObject({
      available: false,
      reason: 'Unlocks with "Let the music through".',
    });
    expect(part('audio-output').available).toBe(true);
    const passed = having({ passed: new Set(['split-the-voltage']) });
    expect(campaignAccess(passed, undefined, world).part('photoresistor').available).toBe(true);
    for (const [type, skill] of Object.entries(relatives)) {
      expect(catalog.get(type), type).toBeDefined();
      expect(skillById.has(skill), skill).toBe(true);
      expect(
        skills.some(({ parts }) => parts.includes(type)),
        type,
      ).toBe(false);
    }
  });

  test('uses the best instrument that is owned', () => {
    const gifted = having({ passed: new Set(['let-the-music-through']) });
    expect(campaignAccess(gifted, undefined, world).limits('hantek-dso2d15')?.channels).toBe(1);
    const bought = having({ ...gifted, equipment: new Set(['scope-hantek']) });
    expect(campaignAccess(bought, undefined, world).limits('hantek-dso2d15')).toBeNull();
    expect(campaignAccess(nothing, undefined, world).part('hantek-dso2d15').available).toBe(false);
  });

  test('sells an instrument that has no grades', () => {
    const type = 'logic-analyzer';
    expect(catalog.get(type)?.category).toBe('instrument');
    expect(campaignAccess(nothing, undefined, world).part(type).available).toBe(false);
    const bought = having({ equipment: new Set([type]) });
    expect(campaignAccess(bought, undefined, world).part(type).available).toBe(true);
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

  test('puts a better instrument in the place of a simpler one, and only then', () => {
    const meters = equipment.filter(({ instrument }) => instrument === 'multimeter');
    const definition = catalog.get('multimeter');
    if (!definition) throw new Error('No multimeter');
    const document = createDocument('Test');
    const part = addPart(document, definition, { x: 0, y: 0 });
    part.model = 'bargain';
    part.width = 9;
    upgradeInstruments(document, meters.slice(0, 1));
    expect(part).toMatchObject({ model: 'bargain', width: 9 });
    upgradeInstruments(document, meters.slice(0, 2));
    expect(part.model).toBe('handheld');
    expect(part.width).toBeUndefined();
    upgradeInstruments(document, meters);
    expect(part.model).toBeUndefined();
  });
});

describe('what goes with a challenge', () => {
  const written = skills.flatMap((skill) =>
    skill.challenge ? [{ skill, c: skill.challenge }] : [],
  );

  test.each(written)('$skill.id can be listened to where it says', ({ skill, c }) => {
    if (!c.listen) return;
    const document = startingCircuit(skill, c, catalog);
    addListening(document, c.listen, catalog);
    expect(hasListening(document)).toBe(true);
    // Each place gets a cable for the sound and one to ground.
    expect(placedLeads(document).filter(({ lead }) => lead.on)).toHaveLength(2 * c.listen.length);
    // Beside or below the circuit, never on it.
    const speakers = Object.values(document.parts).filter(({ id }) => id.startsWith('listen-'));
    for (const { at, width = 0 } of speakers) {
      for (const part of Object.values(document.parts)) {
        if (part.id.startsWith('listen-')) continue;
        const isCovered =
          part.at.x > at.x - 2 && part.at.x < at.x + width + 2 && part.at.y > at.y - 2;
        expect(isCovered && part.at.y < at.y + 16, part.name).toBe(false);
      }
    }
  });

  test.each(written)(
    '$skill.id is tested the same after its given knobs are turned',
    ({ skill, c }) => {
      const document = startingCircuit(skill, c, catalog);
      const test = () => prepareCheck(document, c, catalog, () => true);
      const before = JSON.stringify(test());
      for (const { id } of c.given) {
        const part = document.parts[id];
        if (!part) continue;
        part.at = { x: part.at.x + 1, y: part.at.y };
        for (const param of catalog.get(part.type)?.params ?? []) {
          if (param.kind === 'switch') part.params[param.id] = !part.params[param.id];
        }
      }
      expect(JSON.stringify(test())).toBe(before);
    },
  );

  test('names a shorted supply before anything else is tested', () => {
    const skill = skillById.get('set-the-current') as Skill;
    const c = skill.challenge as Challenge;
    const document = startingCircuit(skill, c, catalog);
    applySolution(document, { parts: {}, wires: [['battery.plus', 'battery.minus']] }, catalog);
    const obstacle = prepareCheck(document, c, catalog, () => true);
    expect(obstacle).toEqual({ kind: 'shorted', name: 'Battery' });
  });

  test('a chip needs both supply pins, and an unused one needs none', () => {
    const skill = skillById.get('running-lights') as Skill;
    const c = skill.challenge as Challenge;
    const { goals } = c.solutions;
    const check = (wires: Solution['wires'], parts: Solution['parts'] = goals.parts) => {
      const document = startingCircuit(skill, c, catalog);
      applySolution(document, { parts, wires }, catalog);
      return prepareCheck(document, c, catalog, () => true);
    };
    expect(check(goals.wires)).toHaveProperty('trial');
    const spare = { ...goals.parts, spare: { type: '74HC14' } };
    expect(check(goals.wires, spare)).toHaveProperty('trial');
    const grounds = ['counter.gnd', 'decoder.gnd'];
    const without = goals.wires.filter(([from]) => !grounds.includes(from));
    const unpowered = {
      kind: 'unpowered',
      chips: [
        { type: '74HC163', pins: ['GND (8)'] },
        { type: '74HC138', pins: ['GND (8)'] },
      ],
    };
    expect(check(without)).toMatchObject(unpowered);
    // Joined only to each other, they still lead nowhere.
    expect(check([...without, ['counter.gnd', 'decoder.gnd']])).toMatchObject(unpowered);
  });

  test.each(written)('$skill.id gets deleted parts back with their wires', ({ skill, c }) => {
    const whole = startingCircuit(skill, c, catalog);
    const wires = Object.keys(whole.wires).length;
    for (const given of c.given) {
      const document = structuredClone(whole);
      removeItems(document, [given.id]);
      restoreGiven(document, c, catalog);
      expect(document.parts[given.id]?.type).toBe(given.type);
      expect(Object.keys(document.wires)).toHaveLength(wires);
    }
  });
});
