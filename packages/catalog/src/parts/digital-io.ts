import { digitLights, digitSegments } from '../digit.ts';
import { engineModel, fromModel } from '../models.ts';
import { dualInLine } from '../packages.ts';
import type {
  Conductor,
  Light,
  PackageDefinition,
  ParamValue,
  PartControl,
  PartDefinition,
  Point,
  Stroke,
  SymbolDefinition,
  TerminalDefinition,
} from '../types.ts';
import { ledColor } from './diodes.ts';
import { circle } from './shared.ts';

const signalTerminals: TerminalDefinition[] = [
  { id: 'out', label: 'Signal', role: 'output', at: { x: 3, y: 0 }, leaves: 'right' },
  { id: 'gnd', label: 'Ground', role: 'ground', at: { x: 0, y: 3 }, leaves: 'down' },
];
const signalBounds = { x: -2.2, y: -2, width: 5.2, height: 5 };
const signalConductors: Conductor[] = [
  { d: 'M3 0H2.2', from: 'out' },
  { d: 'M0 3V1.8', from: 'gnd' },
];
const signalCase: Stroke = { d: 'M-2.2 -1.8H2.2V1.8H-2.2Z', fill: 'body' };

const outputParams = {
  high_voltage: {
    label: 'High level',
    help: 'The voltage of a 1. Make it the same as the supply of the chips it goes to.',
    range: [1.8, 15],
  } as { label: string; help: string; range: [number, number] },
};

const toggleSymbol = (isHigh: boolean): SymbolDefinition => ({
  bounds: signalBounds,
  conductors: signalConductors,
  strokes: [
    signalCase,
    { d: 'M-1.5 -.6H.9V.6H-1.5Z', weight: 'fine' },
    { d: isHigh ? 'M-.2 -.45H.75V.45H-.2Z' : 'M-1.35 -.45H-.4V.45H-1.35Z', fill: 'solid' },
  ],
  marks: [{ text: isHigh ? '1' : '0', at: { x: 1.55, y: 0 } }],
});

export const logicToggle: PartDefinition = {
  type: 'logic-toggle',
  name: 'Logic switch',
  prefix: 'IN',
  category: 'logic',
  readFromOutside: true,
  keywords: ['input', 'toggle', 'high', 'low', 'bit', 'digital'],
  terminals: signalTerminals,
  ...fromModel('logic_toggle', {
    level: {
      kind: 'switch',
      label: 'High',
      help: 'Gives a 1 while it is on. You can also click it on the bench.',
    },
    ...outputParams,
  }),
  symbol: toggleSymbol(false),
  symbolFor: ({ level }) => toggleSymbol(level === true),
  label: ['high_voltage'],
  controls: [{ kind: 'toggle', param: 'level' }],
  explanation: {
    summary: 'Gives a clean 1 or 0. Click it to change over.',
    howItWorks:
      'Its output is at the high level or at ground, and changes without any bouncing. Use it to try out what a gate does with each input.',
    inDepth:
      'A switch from a drawer only joins two wires. To get two proper levels from one, connect it from the input to ground and a resistor of about 10 kΩ from the input to the supply. This part does that work for you and leaves out the bouncing.',
  },
};

/** Where its two buttons are. */
const RUN = { x: -1.95, y: -0.3, width: 1.8, height: 1.8 };
const STEP = { x: 0.15, y: -0.3, width: 1.8, height: 1.8 };

const clockSymbol = (isRunning: boolean): SymbolDefinition => ({
  bounds: signalBounds,
  conductors: signalConductors,
  strokes: [
    signalCase,
    { d: 'M-1.7 -.7V-1.3H-.95V-.7H-.2V-1.3H.55V-.7', weight: 'fine' },
    { d: circle(-1.05, 0.6, 0.72), weight: 'fine' },
    isRunning
      ? { d: 'M-1.3 .28V.92M-.8 .28V.92' }
      : { d: 'M-1.27 .25L-.72 .6L-1.27 .95Z', fill: 'solid' },
    { d: circle(1.05, 0.6, 0.72), weight: 'fine' },
    { d: 'M.65 .85H.92V.35H1.2V.85H1.45', weight: 'fine' },
  ],
  lights: [{ at: { x: 1.45, y: -1.05 }, radius: 1, reading: 'high', color: '#35e06a' }],
});

export const logicClock: PartDefinition = {
  type: 'logic-clock',
  name: 'Clock',
  prefix: 'CLK',
  category: 'logic',
  readFromOutside: true,
  keywords: ['pulse', 'beat', 'square wave', 'oscillator', 'counter', 'step', 'digital'],
  terminals: signalTerminals,
  ...fromModel('logic_clock', {
    running: {
      kind: 'switch',
      label: 'Running',
      help: 'Beats by itself. While it is stopped, the second button on the bench gives one pulse.',
    },
    frequency: { label: 'Frequency', range: [0.5, 10_000] },
    ...outputParams,
    duty: { label: 'Time spent high', range: [0.1, 0.9] },
  }),
  symbol: clockSymbol(true),
  symbolFor: ({ running }) => clockSymbol(running === true),
  label: ['frequency'],
  controls: [
    { kind: 'toggle', param: 'running', area: RUN },
    { kind: 'pulse', param: 'pulses', area: STEP },
  ],
  explanation: {
    summary: 'Gives the beat that counters and registers work to, or one pulse at a time.',
    howItWorks:
      'The left button starts and stops it. While it is stopped, each click on the right button gives one pulse, so you can watch what a chip does with a single beat.',
    inDepth:
      'Flip-flops take in new values at one edge of the clock, usually the rising one, and hold them until the next. Everything between two edges has that long to settle. At high frequencies this limits how much logic fits between two flip-flops.',
  },
};

/** The terminals of a part with something in each row between a left and a right leg. */
function rows(
  model: string,
  count: number,
  label: (id: string) => string,
): { terminals: TerminalDefinition[]; y: (row: number) => number; legs: string[] } {
  const y = (row: number) => 2 * row - count + 1;
  const known = engineModel(model).terminals;
  return {
    y,
    legs: known.map(({ name }) => name),
    terminals: known.map(({ name, about }) => {
      const isLeft = name.startsWith('a');
      return {
        id: name,
        label: label(name),
        help: about,
        at: { x: isLeft ? -3 : 3, y: y(Number(name.slice(1)) - 1) },
        leaves: isLeft ? ('left' as const) : ('right' as const),
        // One that is not needed is simply left open.
        optional: true,
      };
    }),
  };
}

const range = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

function dipSwitch(count: 4 | 8, words: string): PartDefinition {
  const model = `dip_switch_${count}`;
  const { terminals, y, legs } = rows(
    model,
    count,
    (id) => `Switch ${id.slice(1)}, ${id.startsWith('a') ? 'left' : 'right'}`,
  );
  const names = range(count).map((row) => ({ row, id: `on${row + 1}` }));
  const symbol = (params: Record<string, ParamValue>): SymbolDefinition => ({
    bounds: { x: -3, y: -count, width: 6, height: 2 * count },
    conductors: names.flatMap(({ row, id }) => {
      const a = `a${row + 1}`;
      const b = `b${row + 1}`;
      return params[id] === true
        ? [{ d: `M-3 ${y(row)}H3`, from: a, to: b }]
        : [
            { d: `M-3 ${y(row)}H-.9L.75 ${y(row) - 0.6}`, from: a },
            { d: `M3 ${y(row)}H.9`, from: b },
          ];
    }),
    strokes: [
      { d: `M-2 ${-count + 0.1}H2V${count - 0.1}H-2Z`, fill: 'body' },
      ...names.flatMap(({ row }) =>
        [-0.9, 0.9].map((x) => ({
          d: circle(x, y(row), 0.14),
          fill: 'body' as const,
          weight: 'fine' as const,
        })),
      ),
    ],
  });
  const areaOf = (row: number) => ({ x: -1.6, y: y(row) - 0.9, width: 3.2, height: 1.8 });
  const packageFor = (params: Record<string, ParamValue>): PackageDefinition => {
    const real = dualInLine(legs);
    const at = (row: number) => real.terminals[`a${row + 1}`]?.x ?? 0;
    return {
      ...real,
      outline: 'DIP-switch',
      symbol: {
        ...real.symbol,
        strokes: [
          ...(real.symbol.strokes?.slice(0, 1) ?? []),
          ...names.map(({ row, id }) => ({
            d: `M${at(row) - 0.25} ${params[id] === true ? -0.2 : 0.55}h.5v.65h-.5Z`,
            fill: 'solid' as const,
            weight: 'fine' as const,
          })),
        ],
      },
      controls: names.map(({ row, id }) => ({
        kind: 'toggle' as const,
        param: id,
        area: { x: at(row) - 0.5, y: -0.55, width: 1, height: 2.1 },
      })),
    };
  };
  return {
    type: `dip-switch-${count}`,
    name: `DIP switch, ${words}`,
    prefix: 'S',
    category: 'logic',
    readFromOutside: true,
    keywords: ['input', 'dil', 'setting', 'bits', 'digital', 'switches'],
    terminals,
    ...fromModel(
      model,
      Object.fromEntries(
        names.map(({ row, id }) => [
          id,
          {
            kind: 'switch' as const,
            label: `Switch ${row + 1}`,
            help: 'On connects its left side to its right side. You can also click it on the bench.',
          },
        ]),
      ),
    ),
    symbol: symbol({}),
    symbolFor: symbol,
    controls: names.map(
      ({ row, id }): PartControl => ({ kind: 'toggle', param: id, area: areaOf(row) }),
    ),
    packageFor,
    explanation: {
      summary: `${count === 4 ? 'Four' : 'Eight'} tiny switches in the shape of a chip. Click one to switch it.`,
      howItWorks:
        'Each switch only joins its two sides. For a digital input, connect one side to ground and the other to the input, with a resistor of about 10 kΩ from the input to the supply. A closed switch then gives a 0.',
      inDepth:
        'The resistor is needed because the input of a CMOS chip takes no current of its own. Without it, an open switch leaves the input hanging in the air, where it picks up hum and changes at random.',
    },
  };
}

export const dipSwitch4 = dipSwitch(4, 'four');
export const dipSwitch8 = dipSwitch(8, 'eight');

const lampParams = {
  forward_voltage: { label: 'Forward voltage', range: [1, 4] as [number, number] },
  rated_current: { label: 'Rated current', range: [0.001, 0.1] as [number, number] },
};

const window = (x: number, y: number, width: number, height: number): string =>
  `M${x} ${y}h${width}v${height}h${-width}Z`;

const BAR = rows('led_bar', 10, (id) =>
  id.startsWith('a') ? `Anode ${id.slice(1)}` : `Cathode ${id.slice(1)}`,
);

const lit = (reading: string, d: string, at: Point, color: string): Light => ({
  reading,
  d,
  at,
  color,
  radius: 0.35,
});

const barSymbol = (preset?: string): SymbolDefinition => ({
  bounds: { x: -3, y: -10, width: 6, height: 20 },
  conductors: range(10).flatMap((row) => [
    { d: `M-3 ${BAR.y(row)}H-1.3`, from: `a${row + 1}` },
    { d: `M3 ${BAR.y(row)}H1.3`, from: `k${row + 1}` },
  ]),
  strokes: [
    { d: 'M-2 -9.9H2V9.9H-2Z', fill: 'body' },
    ...range(10).map((row) => ({
      d: window(-1.3, BAR.y(row) - 0.5, 2.6, 1),
      weight: 'fine' as const,
    })),
  ],
  lights: range(10).map((row) =>
    lit(
      `${row + 1}`,
      window(-1.3, BAR.y(row) - 0.5, 2.6, 1),
      { x: 0, y: BAR.y(row) },
      ledColor(preset),
    ),
  ),
});

function barPackage(_: Record<string, ParamValue>, preset?: string): PackageDefinition {
  const real = dualInLine(BAR.legs);
  const windows = range(10).map((row) =>
    window((real.terminals[`a${row + 1}`]?.x ?? 0) - 0.3, -0.35, 0.6, 1.7),
  );
  return {
    ...real,
    outline: 'LED-bar',
    symbol: {
      ...real.symbol,
      strokes: [
        ...(real.symbol.strokes?.slice(0, 1) ?? []),
        ...windows.map((d) => ({ d, weight: 'fine' as const })),
      ],
      lights: windows.map((d, row) => lit(`${row + 1}`, d, { x: 0, y: 0 }, ledColor(preset))),
    },
  };
}

export const ledBar: PartDefinition = {
  type: 'led-bar',
  name: 'LED bar',
  prefix: 'D',
  category: 'logic',
  readFromOutside: true,
  keywords: ['light', 'indicator', 'level', 'vu', 'bargraph', 'output', 'digital'],
  terminals: BAR.terminals,
  ...fromModel('led_bar', lampParams),
  symbol: barSymbol(),
  symbolFor: (_, preset) => barSymbol(preset),
  packageFor: barPackage,
  explanation: {
    summary: 'Ten LEDs in a row, to watch many signals at once or to show a level.',
    howItWorks:
      'Every LED has its own two legs and needs its own resistor. With 5 V and 330 Ω each takes about 10 mA. Connect the cathodes to ground and a high signal lights them.',
    inDepth:
      'One shared resistor would not do: the current would be divided between however many are lit, so each would grow dimmer as more light up. Mind the chip that drives them too. A 74HC output can give a few milliamps with a proper level, and all outputs together share the limit of its supply leg.',
  },
};

const DIGIT_PLACES: Record<string, Point> = {
  a: { x: -4, y: -3 },
  b: { x: -4, y: -1 },
  c: { x: -4, y: 1 },
  d: { x: -4, y: 3 },
  e: { x: 4, y: -3 },
  f: { x: 4, y: -1 },
  g: { x: 4, y: 1 },
  dp: { x: 4, y: 3 },
  com1: { x: 0, y: 5 },
  com2: { x: 0, y: -5 },
};

const digitStrokes = Object.values(digitSegments).map((d) => ({ d, weight: 'fine' as const }));

const digitSymbol = (preset?: string): SymbolDefinition => ({
  bounds: { x: -4, y: -5, width: 8, height: 10 },
  conductors: Object.entries(DIGIT_PLACES).map(([id, { x, y }]) => ({
    d: x === 0 ? `M0 ${y}V${Math.sign(y) * 3.8}` : `M${x} ${y}H${Math.sign(x) * 3}`,
    from: id,
  })),
  strokes: [{ d: 'M-3 -3.8H3V3.8H-3Z', fill: 'body' }, ...digitStrokes],
  marks: Object.entries(DIGIT_PLACES)
    .filter(([, { x }]) => x !== 0)
    .map(([id, { x, y }]) => ({ text: id, at: { x: Math.sign(x) * 2.55, y } })),
  lights: digitLights(ledColor(preset)),
});

/** The real display has five legs above and five below the digit. */
function digitPackage(model: string, preset?: string): PackageDefinition {
  const terminals = Object.fromEntries(
    engineModel(model).terminals.map(({ name, leg = 0 }) => [
      name,
      leg <= 5 ? { x: leg - 3, y: 3 } : { x: 8 - leg, y: -3 },
    ]),
  );
  return {
    outline: 'digit',
    terminals,
    symbol: {
      bounds: { x: -2.5, y: -3.75, width: 5, height: 7.5 },
      strokes: [{ d: 'M-2.5 -3.75H2.5V3.75H-2.5Z', fill: 'body' }, ...digitStrokes],
      lights: digitLights(ledColor(preset)),
    },
  };
}

function sevenSegment(joined: 'cathode' | 'anode'): PartDefinition {
  const model = `seven_segment_${joined}`;
  const isCathode = joined === 'cathode';
  return {
    type: `seven-segment-${joined}`,
    name: `Seven-segment display, common ${joined}`,
    prefix: 'DS',
    category: 'logic',
    readFromOutside: true,
    keywords: ['digit', 'number', '7 segment', 'led', 'output', 'digital', `common ${joined}`],
    terminals: engineModel(model).terminals.map(({ name, about }) => {
      const at = DIGIT_PLACES[name] as Point;
      const isCommon = name.startsWith('com');
      return {
        id: name,
        label: isCommon ? `Common ${joined}` : name === 'dp' ? 'Decimal point' : `Segment ${name}`,
        help: about.replaceAll('`', ''),
        at,
        leaves: isCommon ? (at.y > 0 ? 'down' : 'up') : at.x < 0 ? 'left' : 'right',
        // The two common legs are joined inside, so one of them is enough. Segments can stay dark.
        ...(name !== 'com1' && { optional: true }),
      };
    }),
    ...fromModel(model, lampParams),
    symbol: digitSymbol(),
    symbolFor: (_, preset) => digitSymbol(preset),
    packageFor: (_, preset) => digitPackage(model, preset),
    explanation: {
      summary: isCathode
        ? 'Shows a digit. A high signal lights a segment.'
        : 'Shows a digit. A low signal lights a segment.',
      howItWorks: `Seven bars and a point, each an LED of its own with its own resistor. Their ${joined}s are joined and go to ${isCathode ? 'ground' : 'the supply'}. The letters a to g go clockwise from the top, and g is the bar in the middle.`,
      inDepth: isCathode
        ? 'Several digits usually share their segment lines and are lit one after the other, faster than the eye can see. The common cathode of each then goes to a transistor, because it carries the current of all segments.'
        : 'This kind suits chips that take in more current than they can give out, such as outputs with an open drain. Several digits usually share their segment lines and are lit one after the other, faster than the eye can see.',
    },
  };
}

export const sevenSegmentCathode = sevenSegment('cathode');
export const sevenSegmentAnode = sevenSegment('anode');
