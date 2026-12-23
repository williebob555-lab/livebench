import { type Random, type Ring, Sketch } from './synth.ts';

/** Everything on the bench that has a sound, in the order it is listed for the user. */
export const MOMENTS = [
  'place',
  'remove',
  'connect',
  'disconnect',
  'plug',
  'switch',
  'button',
  'burnt',
  'burst',
  'blown',
  'passed',
  'notPassed',
  'bought',
  'continuity',
] as const;
export type Moment = (typeof MOMENTS)[number];

export const VERSIONS = ['real', 'soft', 'tuned'] as const;
export type Version = (typeof VERSIONS)[number];

/** What exactly happens. Each moment uses what applies to it. */
export interface Detail {
  weight?: 'light' | 'heavy';
  /** Which way a switch or button goes. */
  way?: 'on' | 'off';
}

type Recipe = (random: Random, detail: Detail) => Sketch;

/** Loudness in dB at full volume. What happens often is quieter than what is rare. */
const LEVELS: Record<Moment, number> = {
  place: -27,
  remove: -31,
  connect: -28,
  disconnect: -31,
  plug: -27,
  switch: -27,
  button: -29,
  burnt: -22,
  burst: -20,
  blown: -23,
  passed: -21,
  notPassed: -25,
  bought: -23,
  continuity: -27,
};

// Materials

/** A cutting mat on a wooden bench: it swallows nearly everything. */
const MAT: Ring[] = [
  [180, 0.05, 0.4],
  [330, 0.035, 0.5],
  [540, 0.022, 0.35],
];
const HEAVY_MAT: Ring[] = [
  [95, 0.12, 0.45],
  [165, 0.09, 0.6],
  [290, 0.06, 0.55],
  [470, 0.04, 0.4],
];
/** The body of a small part and its thin legs. */
const SMALL_PART: Ring[] = [
  [1450, 0.02, 0.8],
  [2680, 0.016, 0.5],
  [4300, 0.012, 0.2],
];
const METAL_CASE: Ring[] = [
  [620, 0.07, 0.5],
  [935, 0.05, 0.4],
  [1510, 0.04, 0.25],
];
const PLASTIC: Ring[] = [
  [880, 0.022, 0.6],
  [1720, 0.018, 0.5],
  [2950, 0.012, 0.25],
];
const CONTACT: Ring[] = [
  [2050, 0.03, 0.5],
  [3380, 0.035, 0.35],
  [5120, 0.025, 0.15],
];
const FELT: Ring[] = [
  [210, 0.07, 0.6],
  [390, 0.045, 0.6],
  [680, 0.03, 0.5],
];
const GLASS: Ring[] = [
  [3150, 0.11, 0.5],
  [4870, 0.09, 0.35],
  [7400, 0.06, 0.18],
];

const COIN: Ring[] = [
  [2780, 0.12, 0.4],
  [4630, 0.1, 0.3],
  [6900, 0.07, 0.14],
];

/** Notes of one chord, so that whatever sounds together fits together. */
const G3 = 196;
const C4 = 261.6;
const G4 = 392;
const A4 = 440;
const C5 = 523.3;
const D5 = 587.3;
const E5 = 659.3;
const G5 = 784;
const WOOD = [0, 0.18, 0.04];

const RECIPES: Record<Moment, Record<Version, Recipe>> = {
  place: {
    real: (random, { weight }) =>
      weight === 'heavy'
        ? new Sketch(0.3, random)
            .strike(HEAVY_MAT, { contact: 0.004 })
            .strike(METAL_CASE, { contact: 0.0008 })
            // One edge lands first, then the rest.
            .strike(HEAVY_MAT, { at: 0.048, gain: 0.5, contact: 0.005 })
            .strike(METAL_CASE, { at: 0.05, gain: 0.4, contact: 0.001 })
        : new Sketch(0.16, random)
            .strike(MAT, { contact: 0.002 })
            .strike(SMALL_PART, { contact: 0.0004 })
            .strike(SMALL_PART, { at: 0.027 + random() * 0.012, gain: 0.3 }),
    soft: (random, { weight }) =>
      new Sketch(0.3, random)
        .strike(weight === 'heavy' ? HEAVY_MAT : FELT, { contact: 0.006 })
        .noise({ gain: 0.12, attack: 0.004, seconds: 0.05, above: 200, below: 1100 }),
    tuned: (random, { weight }) =>
      new Sketch(0.25, random).tone({
        hz: weight === 'heavy' ? G3 : C4,
        seconds: weight === 'heavy' ? 0.24 : 0.17,
        overtones: WOOD,
      }),
  },
  remove: {
    real: (random) =>
      new Sketch(0.14, random)
        .noise({ gain: 0.5, attack: 0.02, seconds: 0.07, above: 500, below: [1500, 3200] })
        .strike(SMALL_PART, { at: 0.03, gain: 0.3, contact: 0.001 }),
    soft: (random) =>
      new Sketch(0.2, random).noise({
        attack: 0.045,
        seconds: 0.12,
        above: 250,
        below: [700, 1600],
      }),
    tuned: (random) =>
      new Sketch(0.2, random).tone({ hz: C4, to: G3, seconds: 0.16, overtones: WOOD }),
  },
  connect: {
    real: (random) =>
      new Sketch(0.1, random)
        .strike(CONTACT, { contact: 0.0003 })
        .strike(PLASTIC, { gain: 0.35, contact: 0.0008 }),
    soft: (random) =>
      new Sketch(0.12, random).strike(
        [
          [620, 0.05, 1],
          [1180, 0.03, 0.4],
        ],
        { contact: 0.0015 },
      ),
    tuned: (random) =>
      new Sketch(0.25, random)
        .tone({ hz: G4, seconds: 0.09, gain: 0.7, overtones: WOOD })
        .tone({ at: 0.055, hz: C5, seconds: 0.17, overtones: WOOD }),
  },
  disconnect: {
    real: (random) =>
      new Sketch(0.1, random)
        .noise({ gain: 0.25, attack: 0.008, seconds: 0.03, above: 1200, below: 4000 })
        .strike(PLASTIC, { at: 0.014, gain: 0.8, contact: 0.0009 }),
    soft: (random) =>
      new Sketch(0.12, random).strike(
        [
          [430, 0.045, 1],
          [860, 0.025, 0.3],
        ],
        { contact: 0.002 },
      ),
    tuned: (random) =>
      new Sketch(0.25, random)
        .tone({ hz: C5, seconds: 0.08, gain: 0.7, overtones: WOOD })
        .tone({ at: 0.055, hz: G4, seconds: 0.15, overtones: WOOD }),
  },
  plug: {
    // The legs slide between the springs, then the body meets the board.
    real: (random) =>
      new Sketch(0.16, random)
        .noise({ gain: 0.35, attack: 0.022, seconds: 0.04, above: 1500, below: 5200 })
        .strike(PLASTIC, { at: 0.034, contact: 0.0007 })
        .strike(MAT, { at: 0.034, gain: 0.5, contact: 0.002 }),
    soft: (random) =>
      new Sketch(0.18, random)
        .noise({ gain: 0.2, attack: 0.02, seconds: 0.03, above: 500, below: 1800 })
        .strike(FELT, { at: 0.03, contact: 0.003 }),
    tuned: (random) =>
      new Sketch(0.25, random)
        .tone({ hz: C4, seconds: 0.08, gain: 0.7, overtones: WOOD })
        .tone({ at: 0.045, hz: G4, seconds: 0.17, overtones: WOOD }),
  },
  switch: {
    // The lever gives way with a small tick, then snaps over.
    real: (random, { way }) => {
      const lower = way === 'off' ? 0.84 : 1;
      const lever = PLASTIC.map(([hz, s, gain]): Ring => [hz * lower * 1.25, s * 1.3, gain]);
      return new Sketch(0.12, random)
        .strike(CONTACT, { gain: 0.22, contact: 0.0004 })
        .strike(lever, { at: 0.016, contact: 0.0005 })
        .strike(MAT, { at: 0.016, gain: 0.35, contact: 0.002 });
    },
    soft: (random, { way }) =>
      new Sketch(0.14, random).strike(
        [
          [way === 'off' ? 480 : 600, 0.045, 1],
          [way === 'off' ? 1010 : 1260, 0.03, 0.45],
        ],
        { contact: 0.0014 },
      ),
    tuned: (random, { way }) =>
      new Sketch(0.2, random).tone({
        hz: way === 'off' ? G4 : C5,
        seconds: 0.13,
        attack: 0.002,
        overtones: WOOD,
      }),
  },
  button: {
    real: (random, { way }) =>
      new Sketch(0.08, random).strike(
        way === 'off'
          ? [
              [2350, 0.014, 0.4],
              [3900, 0.01, 0.15],
            ]
          : [
              [1480, 0.018, 0.6],
              [2700, 0.014, 0.3],
              [340, 0.03, 0.4],
            ],
        { contact: 0.0006 },
      ),
    soft: (random, { way }) =>
      new Sketch(0.1, random).strike([[way === 'off' ? 760 : 520, 0.035, 1]], { contact: 0.0018 }),
    tuned: (random, { way }) =>
      new Sketch(0.15, random).tone({
        hz: way === 'off' ? A4 : E5,
        seconds: 0.09,
        attack: 0.002,
        overtones: WOOD,
      }),
  },
  burnt: {
    // The case cracks, and what is left sizzles.
    real: (random) =>
      new Sketch(0.75, random)
        .noise({ gain: 1.6, attack: 0.0005, seconds: 0.05, above: 300, below: [7000, 1800] })
        .strike(MAT, { gain: 0.3, contact: 0.001 })
        .crackle({
          at: 0.03,
          seconds: 0.55,
          count: 34,
          gain: 1,
          contact: 0.0002,
          rings: [
            [2600, 0.008, 0.6],
            [4100, 0.006, 0.4],
          ],
        })
        .noise({
          at: 0.02,
          gain: 0.12,
          attack: 0.05,
          seconds: 0.5,
          above: 1500,
          below: [5000, 2500],
        }),
    soft: (random) =>
      new Sketch(0.6, random)
        .strike(FELT, { contact: 0.003 })
        .noise({ gain: 0.5, attack: 0.006, seconds: 0.4, above: 300, below: [2400, 600] }),
    tuned: (random) =>
      new Sketch(0.6, random)
        .noise({ gain: 0.4, attack: 0.001, seconds: 0.06, above: 300, below: 2500 })
        .tone({ hz: E5, to: G3, seconds: 0.45, overtones: [0.2, 0.12] }),
  },
  burst: {
    // The vent of an electrolytic capacitor gives way, and steam follows.
    real: (random) =>
      new Sketch(1.1, random)
        .tone({ hz: 380, to: 85, attack: 0.001, seconds: 0.14, gain: 1.1, overtones: [0.4, 0.2] })
        .noise({ gain: 2, attack: 0.0005, seconds: 0.07, above: 150, below: [6000, 900] })
        .strike(METAL_CASE, { gain: 0.6, contact: 0.0008 })
        .noise({
          at: 0.035,
          gain: 0.4,
          attack: 0.03,
          seconds: 0.95,
          above: 900,
          below: [6500, 1500],
        }),
    soft: (random) =>
      new Sketch(0.9, random)
        .tone({ hz: 240, to: 80, attack: 0.004, seconds: 0.2, overtones: [0.3] })
        .noise({ gain: 0.7, attack: 0.012, seconds: 0.65, above: 250, below: [2200, 500] }),
    tuned: (random) =>
      new Sketch(0.9, random)
        .noise({ gain: 0.7, attack: 0.001, seconds: 0.08, above: 200, below: 2500 })
        .tone({ hz: G4, to: 98, seconds: 0.6, overtones: [0.3, 0.15] }),
  },
  blown: {
    // A thin wire melts inside glass.
    real: (random) =>
      new Sketch(0.25, random)
        .noise({ gain: 0.5, attack: 0.0004, seconds: 0.018, above: 1800, below: 9000 })
        .strike(GLASS, { contact: 0.0002 })
        .strike(GLASS, { at: 0.038, gain: 0.22, contact: 0.0002 }),
    soft: (random) =>
      new Sketch(0.25, random).strike(
        [
          [1350, 0.1, 1],
          [2240, 0.07, 0.35],
        ],
        { contact: 0.0009 },
      ),
    tuned: (random) =>
      new Sketch(0.35, random)
        .tone({ hz: G5, seconds: 0.12, overtones: WOOD })
        .tone({ at: 0.08, hz: D5, seconds: 0.22, overtones: WOOD }),
  },
  passed: {
    // Two switches, then the lamp comes on: a short, warm chord.
    real: (random) =>
      new Sketch(1.3, random)
        .strike(PLASTIC, { gain: 0.6, contact: 0.0006 })
        .strike(PLASTIC, { at: 0.09, gain: 0.6, contact: 0.0006 })
        .tone({ at: 0.18, hz: C4, seconds: 1, gain: 0.7, attack: 0.012, overtones: [0.3, 0.1] })
        .tone({ at: 0.2, hz: G4, seconds: 0.95, gain: 0.6, attack: 0.012, overtones: [0.2] })
        .tone({ at: 0.22, hz: E5, seconds: 0.9, gain: 0.5, attack: 0.012, overtones: [0.1] }),
    soft: (random) =>
      new Sketch(1.3, random)
        .tone({ hz: C4, seconds: 1.1, gain: 0.8, attack: 0.05 })
        .tone({ at: 0.06, hz: G4, seconds: 1.05, gain: 0.6, attack: 0.05 })
        .tone({ at: 0.12, hz: C5, seconds: 1, gain: 0.4, attack: 0.05 }),
    tuned: (random) =>
      new Sketch(1, random)
        .tone({ hz: G4, seconds: 0.3, overtones: WOOD })
        .tone({ at: 0.11, hz: C5, seconds: 0.3, overtones: WOOD })
        .tone({ at: 0.22, hz: E5, seconds: 0.3, overtones: WOOD })
        .tone({ at: 0.33, hz: G5, seconds: 0.6, overtones: WOOD }),
  },
  notPassed: {
    real: (random) =>
      new Sketch(0.35, random)
        .strike(PLASTIC, { gain: 0.7, contact: 0.001 })
        .strike(FELT, { at: 0.1, contact: 0.002 }),
    soft: (random) =>
      new Sketch(0.5, random).tone({ hz: G3, seconds: 0.4, attack: 0.03, overtones: [0.25] }),
    tuned: (random) =>
      new Sketch(0.5, random)
        .tone({ hz: C4, seconds: 0.16, overtones: WOOD })
        .tone({ at: 0.13, hz: C4, seconds: 0.3, overtones: WOOD }),
  },
  bought: {
    // Coins on a wooden counter.
    real: (random) =>
      new Sketch(0.45, random)
        .strike(COIN, { contact: 0.0003 })
        .strike(MAT, { gain: 0.5, contact: 0.002 })
        .strike(COIN, { at: 0.075, gain: 0.7, contact: 0.0003 })
        .strike(COIN, { at: 0.13, gain: 0.35, contact: 0.0003 }),
    soft: (random) =>
      new Sketch(0.4, random)
        .strike(FELT, { contact: 0.003 })
        .tone({ at: 0.05, hz: G4, seconds: 0.3, gain: 0.35, attack: 0.02 }),
    tuned: (random) =>
      new Sketch(0.5, random)
        .tone({ hz: D5, seconds: 0.14, overtones: WOOD })
        .tone({ at: 0.08, hz: G5, seconds: 0.35, overtones: WOOD }),
  },
  continuity: {
    // The piezo disc of a multimeter.
    real: (random) =>
      new Sketch(0.3, random).tone({ hz: 2400, seconds: 0.28, attack: 0.002, overtones: [0, 0.3] }),
    soft: (random) =>
      new Sketch(0.35, random).tone({ hz: A4 * 2, seconds: 0.32, attack: 0.015, overtones: [0.1] }),
    tuned: (random) =>
      new Sketch(0.35, random).tone({ hz: G5, seconds: 0.3, attack: 0.004, overtones: WOOD }),
  },
};

export function render(
  moment: Moment,
  version: Version,
  random: Random,
  detail: Detail = {},
): Float32Array {
  return RECIPES[moment][version](random, detail).finish(LEVELS[moment]);
}
