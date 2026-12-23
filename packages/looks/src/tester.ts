import { type PartDefinition, TESTER_BUTTON, TESTER_CONTACTS } from '@livebench/catalog';
import { box, circle, rounded } from './light.ts';
import type { Model, Stuff } from './model.ts';
import type { Look } from './parts.ts';

const BOARD: Stuff = { color: '#dd9f16', rough: 0.4 };
const TRACK = '#c68a0e';
const PRINT = '#f6efdc';
const SOCKET: Stuff = { color: '#2e8c9b', rough: 0.5, grain: 0.3 };
const STEEL: Stuff = { color: '#c9ccce', metal: 1, rough: 0.3 };
const BLACK: Stuff = { color: '#17181a', rough: 0.45 };
const HOLE: Stuff = { color: '#0c0d0e', rough: 0.9 };
/** The upper side of the circuit board. */
const TOP = 0.6;

/** The lever of the socket sticks out on the left. */
const LEVER = { x: -19, y: 9.6 };

/** The LCR-T4 as it is sold, a bare circuit board with everything on it. */
export function testerLook({ symbol, board, screen }: PartDefinition): Look | undefined {
  if (!board || !screen) return undefined;
  const { bounds } = symbol;
  const left = LEVER.x - 1.2;
  return {
    extent: { ...bounds, x: left, width: bounds.x + bounds.width - left },
    height: 1.2,
    quick: 8,
    finest: 60,
    hasLegs: true,
    build(model) {
      model.wire(
        [
          [-13, LEVER.y, 0.9],
          [LEVER.x + 0.8, LEVER.y, 0.9],
        ],
        0.17,
        STEEL,
      );
      const grip = box(LEVER.x - 1.1, LEVER.y - 0.62, 2.7, 1.24);
      model.slab(rounded(grip, 0.6), grip, SOCKET, { top: 1.5, edge: 0.6 });

      model.slab(rounded(bounds, 0.35), bounds, BOARD, { top: TOP, edge: 0.06 });
      tracks(model);
      for (const x of [-12.9, 12.9]) {
        for (const y of [-10.9, 3.4]) {
          model.disc({ x, y }, 0.95, STEEL, { top: TOP + 0.02, edge: 0.02 });
          model.disc({ x, y }, 0.66, HOLE, { top: 0.05, edge: 0.02 });
        }
      }
      display(model, screen);
      socket(model, board.holes);
      TESTER_CONTACTS.forEach((contact, column) => {
        model.print(String(contact), { x: -10 + column, y: 4.3 }, 0.95, PRINT);
      });
      model.print('LCR-T4', { x: 3.6, y: 5.2 }, 1.15, PRINT);
      chip(model);
      button(model);
    },
  };
}

function tracks(model: Model): void {
  const line = (d: string) => model.line(new Path2D(d), TRACK, 0.16);
  for (let index = 0; index < 4; index += 1) {
    const by = index * 0.42;
    line(`M-3.4 ${6.3 + by}H${-1.6 + by}L${-0.7 + by} ${7.2 + by}V11`);
    line(`M${5.2 + by} 3.2V${5.6 - by}L${6.6 + by} ${7 - by}H9`);
  }
  line('M-13.6 -8V2.2L-12.6 5');
  line('M13.5 -8.5V1.8');
}

/** Glass in a white frame. What lights up on it is drawn over it. */
function display(model: Model, screen: { x: number; y: number; width: number; height: number }) {
  const { x, y, width, height } = screen;
  const frame = box(x - 0.6, y - 1.1, width + 1.2, height + 1.75);
  model.slab(rounded(frame, 0.2), frame, { color: '#dcdfe0', rough: 0.5 }, { top: 1, edge: 0.12 });
  const bezel = box(x - 0.25, y - 0.85, width + 0.5, height + 1.1);
  model.slab(rounded(bezel, 0.1), bezel, BLACK, { top: 1.12, edge: 0.05 });
  const glass = box(x, y, width, height);
  model.slab(
    rounded(glass, 0.05),
    glass,
    { color: '#56602a', rough: 0.16 },
    { top: 1.16, edge: 0.03 },
  );
}

function socket(model: Model, holes: readonly { at: { x: number; y: number } }[]): void {
  const body = box(-13.45, 5.6, 12.9, 5.8);
  model.slab(rounded(body, 0.18), body, SOCKET, { top: 1.75, edge: 0.14 });
  const middle = box(-10.6, 8.05, 7.2, 0.9);
  model.slab(rounded(middle, 0.06), middle, SOCKET, { top: 1.6, edge: 0.05 });
  for (const { at } of holes) {
    const slot = box(at.x - 0.27, at.y - 0.62, 0.54, 1.24);
    model.slab(rounded(slot, 0.04), slot, HOLE, { top: 1, edge: 0.03 });
    const spring = box(at.x - 0.2, at.y - 0.55, 0.13, 1.1);
    model.slab(rounded(spring, 0.03), spring, STEEL, { top: 1.2, edge: 0.03 });
  }
  for (const at of [
    { x: -12.5, y: 7 },
    { x: -1.5, y: 10 },
  ]) {
    model.disc(at, 0.5, STEEL, { top: 1.85, edge: 0.12 });
    model.ink(circle(at, 0.17), '#4a4d50');
  }
}

/** The controller of its display. */
function chip(model: Model): void {
  const body = box(2.3, 6.7, 2.6, 3.4);
  for (let index = 0; index < 5; index += 1) {
    const leg = box(1.95, 7 + index * 0.63, 3.3, 0.22);
    model.slab(rounded(leg, 0.03), leg, STEEL, { top: 0.75, edge: 0.03 });
  }
  model.slab(rounded(body, 0.08), body, BLACK, { top: 1.05, edge: 0.08 });
  model.disc({ x: 2.7, y: 7.1 }, 0.14, HOLE, { top: 1, edge: 0.02 });
}

function button(model: Model): void {
  const { x, y, radius } = TESTER_BUTTON;
  const base = box(x - 2.36, y - 2.36, 4.72, 4.72);
  model.slab(rounded(base, 0.2), base, BLACK, { top: 1, edge: 0.1 });
  const blue: Stuff = { color: '#2160c4', rough: 0.35 };
  model.disc({ x, y }, radius, blue, { top: 1.5, edge: 0.12 });
  model.disc({ x, y }, radius - 0.25, blue, { top: 2.3, edge: 0.3, crown: 0.12 });
}
