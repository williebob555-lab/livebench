import { catalog, type Point } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  createDocument,
  type Endpoint,
  parseDocument,
  serializeDocument,
  splitWire,
} from '@livebench/document';
import { beforeEach, describe, expect, test } from 'vitest';
import {
  areOnOneWire,
  drawWire,
  dropWire,
  finishDrawing,
  takeWire,
  type WireInHand,
  withHeading,
} from './drawing.ts';
import { addJunction, moveItems, moveSegment, nearestTerminal, type WireTarget } from './edits.ts';
import { pointKey, wirePath, withoutLoops } from './geometry.ts';
import { Router } from './routing.ts';

let circuit: CircuitDocument;
beforeEach(() => {
  circuit = createDocument('Test');
});

const p = (x: number, y: number): Point => ({ x, y });
const place = (type: string, x: number, y: number): string => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No part type ${type}`);
  return addPart(circuit, definition, p(x, y)).id;
};
const end = (part: string, terminal: string): Endpoint => ({ part, terminal });
const target = (part: string, terminal: string): WireTarget => {
  const { at } = new Router(circuit, catalog).end(end(part, terminal)) ?? {};
  if (!at) throw new Error('Missing end');
  return { kind: 'end', end: end(part, terminal), at };
};
const draw = (hand: WireInHand, to: WireTarget | Point) =>
  drawWire(hand, to, new Router(circuit, catalog, new Set(hand.replaces ? [hand.replaces] : [])));
const click = (hand: WireInHand, at: Point): WireInHand => ({
  ...hand,
  corners: draw(hand, at).slice(1),
  shaped: true,
  heading: undefined,
});

/** Every grid point the path passes, in order. */
function pointsOf(path: readonly Point[]): string[] {
  const keys = path[0] ? [pointKey(path[0])] : [];
  path.slice(1).forEach((to, index) => {
    const from = path[index] as Point;
    const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    expect(from.x === to.x || from.y === to.y).toBe(true);
    for (let step = 1; step <= length; step += 1) {
      const t = step / length;
      keys.push(pointKey(p(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)));
    }
  });
  return keys;
}
const expectNoLoop = (path: readonly Point[]) => {
  const points = pointsOf(path);
  expect(new Set(points).size).toBe(points.length);
};

describe('a wire in the hand', () => {
  let resistor: string;
  let hand: WireInHand;
  beforeEach(() => {
    resistor = place('resistor', 0, 0);
    hand = takeWire(circuit, catalog, target(resistor, 'b'));
  });

  test('is taken back by going back along it', () => {
    const drawn = click(click(hand, p(10, 0)), p(10, 6));
    expect(draw(drawn, p(10, 3))).toEqual([p(2, 0), p(10, 0), p(10, 3)]);
    expect(draw(drawn, p(6, 0))).toEqual([p(2, 0), p(6, 0)]);
    expect(draw(drawn, p(2, 0))).toEqual([p(2, 0)]);
  });

  test('turns off early when the hand is just beside it', () => {
    expect(draw(click(hand, p(12, 0)), p(6, 1))).toEqual([p(2, 0), p(6, 0), p(6, 1)]);
  });

  test('still makes a wide turn back', () => {
    expect(draw(click(hand, p(12, 0)), p(6, 5))).toEqual([p(2, 0), p(12, 0), p(12, 5), p(6, 5)]);
  });

  test('never crosses itself, wherever the hand goes', () => {
    place('capacitor', 8, -4);
    const drawn = click(click(click(hand, p(12, 0)), p(12, 6)), p(5, 6));
    for (let x = -6; x <= 18; x += 1) {
      for (let y = -8; y <= 12; y += 1) expectNoLoop(draw(drawn, p(x, y)));
    }
  });

  test('sets out the way the hand did', () => {
    const from: WireTarget = { kind: 'end', end: addJunction(circuit, p(20, 0)), at: p(20, 0) };
    const across = withHeading(takeWire(circuit, catalog, from), p(21, 0));
    const down = withHeading(takeWire(circuit, catalog, from), p(20, 1));
    expect(draw(withHeading(across, p(25, 7)), p(25, 7))[1]).toEqual(p(25, 0));
    expect(draw(withHeading(down, p(27, 5)), p(27, 5))[1]).toEqual(p(20, 5));
  });

  test('goes on from a loose end, and shortens the wire when it goes back', () => {
    const loose = addJunction(circuit, p(10, 0));
    const wire = addWire(circuit, end(resistor, 'b'), loose);
    const taken = takeWire(circuit, catalog, { kind: 'end', end: loose, at: p(10, 0) });
    expect(taken.replaces).toBe(wire?.id);
    expect(draw(taken, p(5, 0))).toEqual([p(2, 0), p(5, 0)]);
    expect(draw(taken, p(10, 4))).toEqual([p(2, 0), p(10, 0), p(10, 4)]);
    dropWire(circuit, taken.replaces ?? '');
    expect(circuit.wires).toEqual({});
    expect(circuit.junctions).toEqual({});
  });
});

test('drawing on from a loose branch keeps the joint where it began', () => {
  const a = place('resistor', 0, 0);
  const b = place('resistor', 20, 0);
  const c = place('resistor', 10, 10);
  const trunk = addWire(circuit, end(a, 'b'), end(b, 'a'))?.id ?? '';
  const joint = splitWire(circuit, trunk, 0, p(10, 0));
  const loose = addJunction(circuit, p(10, 5));
  if (joint) addWire(circuit, joint, loose);
  const hand = takeWire(circuit, catalog, { kind: 'end', end: loose, at: p(10, 5) });
  const goal = target(c, 'a');
  finishDrawing(circuit, catalog, hand, goal, draw(hand, goal).slice(1, -1));

  expect(Object.keys(circuit.wires)).toHaveLength(3);
  expect(Object.keys(circuit.junctions)).toHaveLength(1);
  expect(parseDocument(serializeDocument(circuit))).toEqual(circuit);
});

test('a probe on a loose end goes on touching the wire that is drawn on from there', () => {
  const part = place('resistor', 0, 0);
  const next = place('resistor', 20, 8);
  const meter = place('multimeter', 60, 0);
  const loose = addJunction(circuit, p(10, 0));
  addWire(circuit, end(part, 'b'), loose);
  const lead = { at: p(10, 0), on: { ...loose } };
  (circuit.parts[meter] as { leads?: object }).leads = { volts: lead };
  const hand = takeWire(circuit, catalog, { kind: 'end', end: loose, at: p(10, 0) });
  const to = target(next, 'a');
  finishDrawing(circuit, catalog, hand, to, draw(hand, to).slice(1, -1));
  const [wire] = Object.values(circuit.wires);
  expect(circuit.parts[meter]?.leads?.volts?.on).toEqual({ wire: wire?.id });
});

test('a wire does not join the wire it comes from', () => {
  const a = place('resistor', 0, 0);
  const b = place('resistor', 10, 0);
  const wire = addWire(circuit, end(a, 'b'), end(b, 'a'))?.id ?? '';
  const middle: WireTarget = { kind: 'wire', wire, segment: 0, at: p(5, 0) };
  expect(areOnOneWire(circuit, middle, { ...middle, at: p(7, 0) })).toBe(true);
  expect(areOnOneWire(circuit, target(a, 'b'), middle)).toBe(true);
  expect(areOnOneWire(circuit, target(a, 'a'), middle)).toBe(false);
  expect(areOnOneWire(circuit, target(a, 'a'), target(b, 'b'))).toBe(false);
});

test('a wire let go on a part is meant for its nearest terminal', () => {
  const a = place('resistor', 0, 0);
  expect(nearestTerminal(circuit, catalog, a, p(0.4, 0.3))).toEqual(target(a, 'b'));
  expect(nearestTerminal(circuit, catalog, a, p(-0.4, 0.3))).toEqual(target(a, 'a'));
  const board = place('breadboard', 0, 20);
  expect(nearestTerminal(circuit, catalog, board, p(0, 20))).toBeUndefined();
});

describe('loops', () => {
  test('are cut out where a path comes back to itself', () => {
    expect(withoutLoops([p(0, 0), p(8, 0), p(3, 0), p(3, 4)])).toEqual([p(0, 0), p(3, 0), p(3, 4)]);
    expect(withoutLoops([p(0, 0), p(6, 0), p(6, 3), p(2, 3), p(2, -3)])).toEqual([
      p(0, 0),
      p(2, 0),
      p(2, -3),
    ]);
  });

  test('do not come from sliding a piece or moving a part', () => {
    const a = place('resistor', 0, 0);
    const b = place('resistor', 14, 6);
    const wire = addWire(circuit, end(a, 'b'), end(b, 'a'), [p(6, 0), p(6, 6)]);
    if (!wire) throw new Error('No wire');
    wire.shaped = true;
    const start = structuredClone(circuit);
    for (let x = -8; x <= 24; x += 1) {
      for (const change of [
        () => moveSegment(circuit, catalog, wire.id, 1, p(x, 3)),
        () => moveItems(circuit, catalog, new Set([b]), p(x, -x)),
      ]) {
        circuit = structuredClone(start);
        change();
        const moved = circuit.wires[wire.id];
        expectNoLoop((moved && wirePath(circuit, catalog, moved)) ?? []);
      }
    }
  });
});
