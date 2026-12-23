import { catalog, type Point } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  compileNetlist,
  createDocument,
  DocumentStore,
  type Endpoint,
  type Rotation,
  terminalKey,
} from '@livebench/document';
import { beforeEach, describe, expect, test } from 'vitest';
import { wireShares } from './currents.ts';
import { drawWire, takeWire } from './drawing.ts';
import {
  addJunction,
  bendWire,
  connect,
  connectLandings,
  copyItems,
  findLandings,
  freeSpot,
  mirrorItems,
  moveItems,
  moveSegment,
  pasteFragment,
  rotateItems,
  setDirect,
  targetAt,
  targetOnWire,
  type WireTarget,
} from './edits.ts';
import { partBox, placedTerminals, stepsOf, wirePath } from './geometry.ts';
import { labelBoxes } from './label-places.ts';
import { Router } from './routing.ts';
import { shareWays } from './sharing.ts';

let circuit: CircuitDocument;
beforeEach(() => {
  circuit = createDocument('Test');
});

const place = (type: string, x: number, y: number, rotation: Rotation = 0): string => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No part type ${type}`);
  return addPart(circuit, definition, { x, y }, { rotation }).id;
};
const at = (part: string, terminal: string): Endpoint => ({ part, terminal });
const wire = (from: Endpoint, to: Endpoint, via: Point[] = []): string =>
  addWire(circuit, from, to, via)?.id ?? '';
const pathOf = (id: string): Point[] => {
  const found = circuit.wires[id];
  return (found && wirePath(circuit, catalog, found)) ?? [];
};
const isSquare = (path: Point[]) =>
  path.every((point, index) => {
    const next = path[index + 1];
    return !next || point.x === next.x || point.y === next.y;
  });
const netOf = (part: string, terminal: string) =>
  compileNetlist(circuit, catalog).terminalNets.get(terminalKey(part, terminal));

const route = (from: Endpoint, to: Endpoint): Point[] => {
  const router = new Router(circuit, catalog);
  const start = router.end(from);
  const goal = router.end(to);
  if (!start || !goal) throw new Error('Missing end');
  return [start.at, ...router.route(start, goal), goal.at];
};

describe('routing', () => {
  test('goes straight where it can', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 8, 0);
    expect(route(at(a, 'b'), at(b, 'a'))).toEqual([
      { x: 2, y: 0 },
      { x: 6, y: 0 },
    ]);
  });

  test('goes around parts, square, and never through a foreign terminal', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 16, 0);
    const obstacle = place('capacitor', 8, 0);
    const path = route(at(a, 'b'), at(b, 'a'));
    expect(isSquare(path)).toBe(true);
    const part = circuit.parts[obstacle];
    const definition = catalog.get('capacitor');
    if (!part || !definition) throw new Error('Missing part');
    const box = partBox(part, definition);
    for (let index = 0; index + 1 < path.length; index += 1) {
      const p = path[index] as Point;
      const q = path[index + 1] as Point;
      const crosses =
        Math.min(p.x, q.x) <= box.x + box.width &&
        Math.max(p.x, q.x) >= box.x &&
        Math.min(p.y, q.y) <= box.y + box.height &&
        Math.max(p.y, q.y) >= box.y;
      expect(crosses).toBe(false);
    }
  });

  test('never leaves a terminal backwards through its own part', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', -8, 0);
    const path = route(at(a, 'b'), at(b, 'a'));
    expect(path[1]?.x).toBeGreaterThanOrEqual(2);
    expect(path.at(-2)?.x).toBeLessThanOrEqual(-10);
    expect(path.length).toBeGreaterThan(3);
  });

  test('does not run along another wire', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 0);
    wire(at(a, 'b'), at(b, 'a'));
    const router = new Router(circuit, catalog);
    const corners = router.route({ at: { x: 3, y: 0 } }, { at: { x: 7, y: 0 } });
    expect(corners.some((corner) => corner.y !== 0)).toBe(true);
  });

  test('still answers when both ends are buried in parts', () => {
    place('resistor', 0, 0);
    place('resistor', 5, 1);
    const path = new Router(circuit, catalog).route({ at: { x: 0, y: 0 } }, { at: { x: 5, y: 1 } });
    expect(isSquare([{ x: 0, y: 0 }, ...path, { x: 5, y: 1 }])).toBe(true);
  });
});

describe('moving', () => {
  test('gives attached wires a new path and keeps them connected', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 8, 0);
    const id = wire(at(a, 'b'), at(b, 'a'));
    moveItems(circuit, catalog, new Set([b]), { x: 0, y: 5 });
    const path = pathOf(id);
    expect(path.at(-1)).toEqual({ x: 6, y: 5 });
    expect(isSquare(path)).toBe(true);
    expect(netOf(a, 'b')).toBe(netOf(b, 'a'));
  });

  test('takes a wire along when both ends move', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 8, 4);
    const id = wire(at(a, 'b'), at(b, 'a'), [
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ]);
    moveItems(circuit, catalog, new Set([a, b]), { x: 3, y: 1 });
    expect(circuit.wires[id]?.via).toEqual([
      { x: 7, y: 1 },
      { x: 7, y: 5 },
    ]);
  });

  test('keeps the shape the user gave a wire', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 12, 8);
    const id = wire(at(a, 'b'), at(b, 'a'), [
      { x: 5, y: 0 },
      { x: 5, y: 8 },
    ]);
    const target = circuit.wires[id];
    if (target) target.shaped = true;
    moveItems(circuit, catalog, new Set([b]), { x: 0, y: 2 });
    expect(circuit.wires[id]?.via).toEqual([
      { x: 5, y: 0 },
      { x: 5, y: 10 },
    ]);
  });

  test('four quarter turns and two mirrors change nothing', () => {
    const a = place('resistor', 0, 0);
    const b = place('capacitor', 6, 3, 90);
    const before = structuredClone(circuit.parts);
    const ids = new Set([a, b]);
    for (let turn = 0; turn < 4; turn += 1) rotateItems(circuit, catalog, new Set([a]), 1);
    mirrorItems(circuit, catalog, ids);
    mirrorItems(circuit, catalog, ids);
    expect(circuit.parts).toEqual(before);
  });

  test('mirroring a turned part flips it left to right on the bench', () => {
    const id = place('resistor', 0, 0, 90);
    mirrorItems(circuit, catalog, new Set([id]));
    const part = circuit.parts[id];
    const definition = catalog.get('resistor');
    if (!part || !definition) throw new Error('Missing part');
    expect(placedTerminals(part, definition).map((terminal) => terminal.at)).toEqual([
      { x: 0, y: -2 },
      { x: 0, y: 2 },
    ]);
  });

  test.each([0, 1, 2])('sliding piece %i of a wire keeps it square and attached', (segment) => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 6);
    const id = wire(at(a, 'b'), at(b, 'a'), [
      { x: 5, y: 0 },
      { x: 5, y: 6 },
    ]);
    moveSegment(circuit, catalog, id, segment, { x: 7, y: 3 });
    const path = pathOf(id);
    expect(isSquare(path)).toBe(true);
    expect(path[0]).toEqual({ x: 2, y: 0 });
    expect(path.at(-1)).toEqual({ x: 8, y: 6 });
    expect(circuit.wires[id]?.shaped).toBe(true);
  });
});

describe('connecting', () => {
  test('a part dropped along a wire is spliced into it', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 14, 0);
    wire(at(a, 'b'), at(b, 'a'));
    const c = place('capacitor', 7, 0);
    const landings = findLandings(circuit, catalog, new Set([c]));
    expect(landings).toHaveLength(2);
    connectLandings(circuit, catalog, landings);
    expect(Object.keys(circuit.wires)).toHaveLength(2);
    expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
    expect(netOf(b, 'a')).toBe(netOf(c, 'b'));
    expect(netOf(c, 'a')).not.toBe(netOf(c, 'b'));
  });

  test('splices the right way round when the wire was drawn from the other side', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 14, 0);
    wire(at(b, 'a'), at(a, 'b'));
    const c = place('capacitor', 7, 0);
    connectLandings(circuit, catalog, findLandings(circuit, catalog, new Set([c])));
    expect(netOf(a, 'b')).toBe(netOf(c, 'a'));
    expect(netOf(b, 'a')).toBe(netOf(c, 'b'));
  });

  test('a terminal dropped on a wire joins it', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 14, 0);
    wire(at(a, 'b'), at(b, 'a'));
    const g = place('ground', 6, 0);
    connectLandings(circuit, catalog, findLandings(circuit, catalog, new Set([g])));
    expect(netOf(a, 'b')).toBe(0);
    expect(netOf(b, 'a')).toBe(0);
    expect(Object.keys(circuit.junctions)).toHaveLength(1);
  });

  test('two parts dropped on the same wire both join it', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 20, 0);
    wire(at(a, 'b'), at(b, 'a'));
    const c = place('ground', 6, 0);
    const d = place('resistor', 12, 2, 90);
    connectLandings(circuit, catalog, findLandings(circuit, catalog, new Set([c, d])));
    expect([netOf(a, 'b'), netOf(b, 'a'), netOf(d, 'a')]).toEqual([0, 0, 0]);
  });

  test('what is already connected is not offered again', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 4, 0);
    const ids = new Set([b]);
    connectLandings(circuit, catalog, findLandings(circuit, catalog, ids));
    expect(netOf(a, 'b')).toBe(netOf(b, 'a'));
    expect(findLandings(circuit, catalog, ids)).toEqual([]);
  });

  test('a wire can join two others, or the same wire twice', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 14, 0);
    const c = place('resistor', 0, 6);
    const d = place('resistor', 14, 6);
    const top = wire(at(a, 'b'), at(b, 'a'));
    const bottom = wire(at(c, 'b'), at(d, 'a'));
    const from = targetOnWire(circuit, catalog, top, { x: 6.2, y: 0.1 });
    const to = targetOnWire(circuit, catalog, bottom, { x: 6, y: 6 });
    if (!from || !to) throw new Error('No target');
    expect(connect(circuit, catalog, from, to, [])).toBe(true);
    expect(netOf(a, 'b')).toBe(netOf(d, 'a'));

    const near = targetAt(circuit, catalog, { x: 9, y: 0 });
    const far = targetAt(circuit, catalog, { x: 11, y: 0 });
    if (!near || !far) throw new Error('No target');
    expect(
      connect(circuit, catalog, near, far, [
        { x: 9, y: -2 },
        { x: 11, y: -2 },
      ]),
    ).toBe(true);
  });

  test('continuing a loose end makes one wire of the two', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 0);
    circuit.junctions.loose = { id: 'loose', at: { x: 5, y: 0 } };
    wire(at(a, 'b'), { junction: 'loose' });
    const from = targetAt(circuit, catalog, { x: 5, y: 0 });
    const to = targetAt(circuit, catalog, { x: 8, y: 0 });
    if (!from || !to) throw new Error('No target');
    connect(circuit, catalog, from, to, []);
    expect(Object.keys(circuit.wires)).toHaveLength(1);
    expect(circuit.junctions).toEqual({});
    expect(netOf(a, 'b')).toBe(netOf(b, 'a'));
  });
});

describe('copying', () => {
  test('pastes parts with their wires, new names and new ids', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 8, 0);
    const outside = place('capacitor', 16, 0);
    wire(at(a, 'b'), at(b, 'a'));
    wire(at(b, 'b'), at(outside, 'a'));
    const fragment = copyItems(circuit, new Set([a, b]));
    const added = pasteFragment(circuit, catalog, fragment, { x: 0, y: 6 });
    expect(added.size).toBe(3);
    const names = Object.values(circuit.parts).map((part) => part.name);
    expect(names.sort()).toEqual(['C1', 'R1', 'R2', 'R3', 'R4']);
    expect(added.has(a)).toBe(false);
  });

  test('finds a free spot next to other parts', () => {
    place('resistor', 0, 0);
    const definition = catalog.get('resistor');
    if (!definition) throw new Error('No resistor');
    expect(freeSpot(circuit, catalog, definition, { x: 0, y: 0 })).not.toEqual({ x: 0, y: 0 });
    expect(freeSpot(circuit, catalog, definition, { x: 20, y: 0 })).toEqual({ x: 20, y: 0 });
  });
});

describe('current in each wire', () => {
  const currents = (terminals: Record<string, number>) =>
    new Map(
      wireShares(circuit, catalog).map((share) => [
        share.wire,
        share.terminals.reduce(
          (sum, { key, share: part }) => sum + part * (terminals[key] ?? 0),
          0,
        ),
      ]),
    );

  test('splits at a junction by the law of currents', () => {
    const source = place('resistor', 0, 0);
    const left = place('resistor', 10, 0);
    const right = place('resistor', 10, 6);
    circuit.junctions.j = { id: 'j', at: { x: 5, y: 0 } };
    const trunk = wire(at(source, 'b'), { junction: 'j' });
    const one = wire({ junction: 'j' }, at(left, 'a'));
    const two = wire(at(right, 'a'), { junction: 'j' });
    const result = currents({ [`${source}/b`]: -5, [`${left}/a`]: 2, [`${right}/a`]: 3 });
    expect(result.get(trunk)).toBeCloseTo(5);
    expect(result.get(one)).toBeCloseTo(2);
    expect(result.get(two)).toBeCloseTo(-3);
  });

  test('returns through ground', () => {
    const r = place('resistor', 0, 0);
    const g = place('ground', 6, 0);
    const id = wire(at(r, 'b'), at(g, 'gnd'));
    expect(currents({ [`${r}/b`]: -0.25 }).get(id)).toBeCloseTo(0.25);
  });

  test('divides between parallel wires by length', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 0);
    circuit.junctions.j = { id: 'j', at: { x: 5, y: 3 } };
    const short = wire(at(a, 'b'), at(b, 'a'));
    const first = wire(at(a, 'b'), { junction: 'j' }, [{ x: 2, y: 3 }]);
    const second = wire({ junction: 'j' }, at(b, 'a'), [{ x: 8, y: 3 }]);
    const result = currents({ [`${a}/b`]: -3, [`${b}/a`]: 3 });
    // 6 units long against 12, so twice the current takes the short way.
    expect(result.get(short)).toBeCloseTo(2);
    expect(result.get(first)).toBeCloseTo(1);
    expect(result.get(second)).toBeCloseTo(1);
  });
});

describe('loose ends', () => {
  const loose = (from: Endpoint, to: Point): string => {
    const end = addJunction(circuit, to);
    wire(from, end);
    return 'junction' in end ? end.junction : '';
  };
  const drop = (id: string) =>
    connectLandings(circuit, catalog, findLandings(circuit, catalog, new Set([id])));

  test('one that is dropped on a terminal connects to it and disappears', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 0);
    const end = loose(at(a, 'b'), { x: 5, y: 3 });
    moveItems(circuit, catalog, new Set([end]), { x: 3, y: -3 });
    drop(end);
    expect(circuit.junctions).toEqual({});
    expect(netOf(a, 'b')).toBe(netOf(b, 'a'));
  });

  test('one that is dropped on a wire branches off it', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 10, 0);
    const c = place('resistor', 0, 6);
    wire(at(a, 'b'), at(b, 'a'));
    const end = loose(at(c, 'b'), { x: 5, y: 6 });
    moveItems(circuit, catalog, new Set([end]), { x: 0, y: -6 });
    drop(end);
    expect(Object.keys(circuit.junctions)).toHaveLength(1);
    expect(netOf(c, 'b')).toBe(netOf(a, 'b'));
  });

  test('one that returns to where its wire began removes the wire', () => {
    const a = place('resistor', 0, 0);
    const end = loose(at(a, 'b'), { x: 5, y: 0 });
    moveItems(circuit, catalog, new Set([end]), { x: -3, y: 0 });
    drop(end);
    expect(circuit.wires).toEqual({});
    expect(circuit.junctions).toEqual({});
  });
});

describe('slanted wires', () => {
  const slanted = () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 12, 5);
    const id = wire(at(a, 'b'), at(b, 'a'));
    setDirect(circuit, catalog, new Set([id]), true);
    return { a, b, id };
  };

  test('go straight, follow their ends, and turn square again', () => {
    const { b, id } = slanted();
    expect(pathOf(id)).toHaveLength(2);
    moveItems(circuit, catalog, new Set([b]), { x: 1, y: 2 });
    expect(pathOf(id)).toEqual([
      { x: 2, y: 0 },
      { x: 11, y: 7 },
    ]);
    setDirect(circuit, catalog, new Set([id]), false);
    expect(isSquare(pathOf(id))).toBe(true);
    expect(circuit.wires[id]?.direct).toBeUndefined();
  });

  test('bend where they are pulled, and the same corner can be moved again', () => {
    const { id } = slanted();
    bendWire(circuit, catalog, id, { x: 6, y: 2.5 }, { x: 6, y: 6 });
    bendWire(circuit, catalog, id, { x: 6.2, y: 6 }, { x: 7, y: 7 });
    expect(circuit.wires[id]?.via).toEqual([{ x: 7, y: 7 }]);
  });

  test('can be branched at any place, on the grid', () => {
    const { id } = slanted();
    const target = targetOnWire(circuit, catalog, id, { x: 5.4, y: 2.1 });
    expect(target).toMatchObject({ kind: 'wire', wire: id, segment: 0, at: { x: 5, y: 2 } });
  });
});

describe('wires that would lie on each other', () => {
  /** Unit steps that two wires share. */
  const shared = (one: string, other: string) => {
    const steps = (id: string) => {
      const path = pathOf(id);
      return path.slice(1).flatMap((end, index) => {
        const start = path[index] as Point;
        const length = Math.abs(end.x - start.x) + Math.abs(end.y - start.y);
        return Array.from({ length }, (_, step) => {
          const middle = (step + 0.5) / length;
          return `${start.x + (end.x - start.x) * middle},${start.y + (end.y - start.y) * middle}`;
        });
      });
    };
    const there = new Set(steps(other));
    return steps(one).filter((step) => there.has(step));
  };

  /** A wire along y = 0 from x = 2 to 10, and one of the same width at y = 6. */
  const twoRows = () => {
    const [a, b] = [place('resistor', 0, 0), place('resistor', 12, 0)];
    const [c, d] = [place('resistor', -8, 6), place('resistor', 20, 6)];
    return {
      upper: wire(at(a, 'b'), at(b, 'a')),
      lower: wire(at(c, 'b'), at(d, 'a')),
      lowerParts: [c, d],
    };
  };

  test('slide next to each other when dragged together', () => {
    const { upper, lower } = twoRows();
    moveSegment(circuit, catalog, lower, 0, { x: 6, y: 0 });
    expect(shared(upper, lower)).toEqual([]);
    expect(isSquare(pathOf(lower))).toBe(true);
  });

  test('go around when their parts bring them along', () => {
    const { upper, lower, lowerParts } = twoRows();
    moveItems(circuit, catalog, new Set(lowerParts), { x: 0, y: -6 });
    expect(shared(upper, lower)).toEqual([]);
  });

  test('give up a hand-made shape that no longer fits', () => {
    const { upper, lower, lowerParts } = twoRows();
    moveSegment(circuit, catalog, lower, 0, { x: 6, y: 3 });
    moveItems(circuit, catalog, new Set(lowerParts), { x: 0, y: -3 });
    expect(shared(upper, lower)).toEqual([]);
  });

  test('do not turn on each other', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 12, 0);
    wire(at(a, 'b'), at(b, 'a'));
    const path = new Router(circuit, catalog).route(
      { at: { x: 5, y: -4 } },
      { at: { x: 8, y: 4 } },
    );
    expect(path.filter(({ y }) => y === 0)).toEqual([]);
  });
});

describe('a branch', () => {
  let ids: Record<'left' | 'right' | 'below', string>;
  let branch: string;
  let junction: Endpoint;
  const isJoined = () =>
    netOf(ids.left, 'b') === netOf(ids.right, 'a') &&
    netOf(ids.left, 'b') === netOf(ids.below, 'a');
  const corner = () => circuit.junctions['junction' in junction ? junction.junction : '']?.at;

  beforeEach(() => {
    ids = {
      left: place('resistor', 0, 0),
      right: place('resistor', 16, 0),
      below: place('resistor', 12, 8),
    };
    junction = addJunction(circuit, { x: 8, y: 0 });
    wire(at(ids.left, 'b'), junction);
    wire(junction, at(ids.right, 'a'));
    branch = wire(junction, at(ids.below, 'a'), [{ x: 8, y: 8 }]);
  });

  test('slides along the wires it comes from', () => {
    moveSegment(circuit, catalog, branch, 0, { x: 5, y: 3 });
    expect(corner()).toEqual({ x: 5, y: 0 });
    expect(pathOf(branch)).toEqual([
      { x: 5, y: 0 },
      { x: 5, y: 8 },
      { x: 10, y: 8 },
    ]);
    expect(isJoined()).toBe(true);
  });

  test('stops before a part', () => {
    moveSegment(circuit, catalog, branch, 0, { x: 0, y: 3 });
    expect(corner()?.x).toBeGreaterThan(2);
    expect(corner()?.x).toBeLessThan(5);
    expect(isJoined()).toBe(true);
  });

  test('moves to where its part has gone', () => {
    moveItems(circuit, catalog, new Set([ids.below]), { x: -5, y: 2 });
    expect(pathOf(branch).length).toBeLessThanOrEqual(3);
    expect(isSquare(pathOf(branch))).toBe(true);
    expect(corner()?.y).toBe(0);
    expect(isJoined()).toBe(true);
  });

  test('stays connected on any way over the bench', () => {
    const start = structuredClone(circuit);
    for (let x = -14; x <= 14; x += 2) {
      for (let y = -14; y <= 6; y += 2) {
        for (const id of [ids.below, ids.left]) {
          circuit = structuredClone(start);
          moveItems(circuit, catalog, new Set([id]), { x, y });
          expect(isJoined()).toBe(true);
          for (const item of Object.keys(circuit.wires)) expect(isSquare(pathOf(item))).toBe(true);
        }
      }
    }
  });
});

test('of two equal ways a wire takes the one that is clear of a name', () => {
  const left = place('resistor', -8, -6);
  const right = place('resistor', 8, 2);
  const isThroughName = (path: readonly Point[]) => {
    const names = labelBoxes(circuit, catalog);
    return stepsOf(path).some(([{ x, y }]) =>
      names.some(
        (box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
      ),
    );
  };
  const free = route(at(left, 'b'), at(right, 'a'));
  const corner = free[1] as Point;
  // Its name lies right on the way that the wire would take otherwise.
  place('resistor', corner.x - 3, corner.y + 2);
  const path = route(at(left, 'b'), at(right, 'a'));
  expect(path).toHaveLength(free.length);
  expect(isThroughName(free)).toBe(true);
  expect(isThroughName(path)).toBe(false);
});

describe('wires of one connection', () => {
  const draw = (from: Endpoint, to: Endpoint) => {
    const router = new Router(circuit, catalog);
    const targetOf = (end: Endpoint): WireTarget => ({
      kind: 'end',
      end,
      at: router.end(end)?.at ?? { x: 0, y: 0 },
    });
    const hand = takeWire(circuit, catalog, targetOf(from));
    const path = drawWire(hand, targetOf(to), router);
    connect(circuit, catalog, hand.from, targetOf(to), path.slice(1, -1));
  };

  test('share their way and branch off, without a bump', () => {
    const left = place('resistor', 0, 0);
    const right = place('resistor', 12, 0);
    const below = place('capacitor', 6, 6, 90);
    const [top] = [at(below, 'a'), at(below, 'b')].sort(
      (a, b) =>
        (new Router(circuit, catalog).end(a)?.at.y ?? 0) -
        (new Router(circuit, catalog).end(b)?.at.y ?? 0),
    );
    if (!top) throw new Error('No terminal');
    draw(at(left, 'b'), top);
    draw(at(left, 'b'), at(right, 'a'));
    expect(Object.values(circuit.junctions).map((junction) => junction.at)).toEqual([
      { x: 6, y: 0 },
    ]);
    expect(Object.keys(circuit.wires)).toHaveLength(3);
    expect(Object.keys(circuit.wires).every((id) => pathOf(id).length === 2)).toBe(true);
    expect(netOf(left, 'b')).toBe(netOf(right, 'a'));

    // A second wire between the same places adds nothing.
    draw(at(right, 'a'), top);
    expect(Object.keys(circuit.wires)).toHaveLength(3);
  });

  test('a column of resistors is joined by one straight line', () => {
    const column = [0, 2, 4, 6, 8].map((y) => place('resistor', 0, y));
    for (const [index, below] of column.slice(1).entries()) {
      draw(at(column[index] as string, 'b'), at(below, 'b'));
    }
    const corners = Object.keys(circuit.wires).flatMap((id) => pathOf(id));
    expect(new Set(corners.map(({ x }) => x))).toEqual(new Set([2, 3]));
    expect(Object.keys(circuit.junctions)).toHaveLength(3);
  });

  test('a terminal that lies on a wire is joined to it', () => {
    const left = place('resistor', 0, 0);
    const right = place('resistor', 12, 0);
    const below = place('capacitor', 6, 2, 90);
    wire(at(left, 'b'), at(right, 'a'));
    const terminal = ['a', 'b'].find(
      (id) => new Router(circuit, catalog).end(at(below, id))?.at.y === 0,
    );
    if (!terminal) throw new Error('No terminal on the wire');
    draw(at(below, terminal), at(right, 'a'));
    expect(netOf(below, terminal)).toBe(netOf(left, 'b'));
    expect(Object.keys(circuit.wires).every((id) => pathOf(id).every(({ y }) => y === 0))).toBe(
      true,
    );
  });
});

test('a circuit that is opened gets its joints without counting as changed', () => {
  const source = place('voltage-source', 0, 0, 90);
  const near = place('resistor', 6, -6);
  const far = place('resistor', 6, -10);
  const plus = at(source, 'plus');
  const start = new Router(circuit, catalog).end(plus)?.at ?? { x: 0, y: 0 };
  // As they come from a file: both leave the source on the same way.
  wire(plus, at(near, 'a'), [{ x: start.x, y: -6 }]);
  wire(plus, at(far, 'a'), [{ x: start.x, y: -10 }]);
  const nets = [netOf(near, 'a'), netOf(far, 'a')];

  const store = new DocumentStore(circuit);
  store.prepare((draft) => shareWays(draft, catalog));
  circuit = store.get();
  expect(Object.values(circuit.junctions).map((junction) => junction.at)).toEqual([
    { x: start.x, y: -6 },
  ]);
  expect(Object.keys(circuit.wires)).toHaveLength(3);
  expect([netOf(near, 'a'), netOf(far, 'a')]).toEqual(nets);
  expect(store.isModified()).toBe(false);
  expect(store.history().undo).toBeNull();
});
