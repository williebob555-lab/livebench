import { catalog, type ParamValue, type Point } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  createDocument,
  type Endpoint,
  type Rotation,
} from '@livebench/document';

/** A circuit that runs beside the main menu, only to look at and to flip its switches. */
export interface Showpiece {
  id: string;
  title: string;
  /** What to flip, in one sentence. */
  hint: string;
  create(): CircuitDocument;
}

interface PartSpec {
  type: string;
  name?: string;
  at: [x: number, y: number];
  turn?: Rotation;
  mirrored?: boolean;
  preset?: string;
  params?: Record<string, ParamValue>;
}

interface Plan {
  parts: Record<string, PartSpec>;
  /** Where three or more wires meet, by name. */
  joints?: Record<string, [x: number, y: number]>;
  /** 'part.terminal', the corners as 'x,y', and '@joint' or 'part.terminal' at the other end. */
  wires: string[];
}

function build(id: string, title: string, { parts, joints = {}, wires }: Plan): CircuitDocument {
  const document = createDocument(title);
  document.id = `showpiece-${id}`;
  for (const [key, spec] of Object.entries(parts)) {
    const definition = catalog.get(spec.type);
    if (!definition) throw new Error(`No part type ${spec.type}`);
    const [x, y] = spec.at;
    const { turn = 0, mirrored = false, preset, params, name } = spec;
    const options = { id: key, rotation: turn, mirrored, ...(preset && { preset }) };
    const part = addPart(document, definition, { x, y }, options);
    Object.assign(part.params, params);
    if (name) part.name = name;
  }
  for (const [key, [x, y]] of Object.entries(joints)) {
    document.junctions[key] = { id: key, at: { x, y } };
  }
  const end = (text: string): Endpoint => {
    if (text.startsWith('@')) return { junction: text.slice(1) };
    const [part = '', terminal = ''] = text.split('.');
    return { part, terminal };
  };
  const corner = (text: string): Point => {
    const [x = 0, y = 0] = text.split(',').map(Number);
    return { x, y };
  };
  for (const text of wires) {
    const words = text.split(' ');
    addWire(document, end(words[0] ?? ''), end(words.at(-1) ?? ''), words.slice(1, -1).map(corner));
  }
  return document;
}

/** Eight lights around a shift register that is fed the opposite of what comes out of it. */
function runningLights(): CircuitDocument {
  const rows = [-6, -2, 2, 6];
  const colors = ['red', 'yellow', 'green', 'blue'];
  const parts: Plan['parts'] = {
    chip: { type: '74HC164', name: 'U1', at: [0, 0] },
    not: { type: 'gate-not', name: 'U2', at: [0, -13], mirrored: true },
    clock: { type: 'logic-clock', name: 'Pace', at: [-1, 13], params: { frequency: 8 } },
    clear: {
      type: 'logic-toggle',
      name: 'Lights',
      at: [10, 13],
      mirrored: true,
      params: { level: true },
    },
    supply: { type: 'voltage-source', name: 'Supply', at: [14, -11] },
    g1: { type: 'ground', at: [-4, 8] },
    g2: { type: 'ground', at: [-1, 17] },
    g3: { type: 'ground', at: [10, 17] },
    g4: { type: 'ground', at: [18, 9] },
    g5: { type: 'ground', at: [-18, 9] },
    g6: { type: 'ground', at: [-1, -10] },
  };
  const joints: NonNullable<Plan['joints']> = {
    tap: [6, -6],
    data: [-5, -6],
    rail: [18, -6],
    feed: [9, -9],
  };
  const wires = [
    'chip.gnd g1.gnd',
    'clock.gnd g2.gnd',
    'clear.gnd g3.gnd',
    'clock.out 4,13 chip.clk',
    'clear.out 5,13 5,4 chip./clr',
    'not.gnd g6.gnd',
    'not.vcc 1,-17 9,-17 @feed',
    'chip.vcc 5,-6 5,-9 @feed',
    '@feed 11,-9 11,-11 supply.plus',
    'supply.minus 18,-11 @rail',
    'chip.qh 6,-4 @tap',
    '@tap 6,-13 not.a',
    'not.y -5,-13 @data',
    '@data chip.a',
    '@data -5,-4 chip.b',
  ];
  const fans: Record<string, string> = {
    'left-6': 'chip.qa -6,-2 -6,-6',
    'left-2': 'chip.qb -7,0 -7,-2',
    left2: 'chip.qc',
    left6: 'chip.qd -6,4 -6,6',
    'right-6': '@tap',
    'right-2': 'chip.qg',
    right2: 'chip.qf 7,0 7,2',
    right6: 'chip.qe 6,2 6,6',
  };
  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? -1 : 1;
    const turn = side === 'left' ? 180 : 0;
    rows.forEach((y, index) => {
      const light = `${side}${y}`;
      const color = colors[side === 'left' ? index : 3 - index] ?? 'red';
      parts[light] = { type: 'led', at: [sign * 10, y], turn, preset: color };
      parts[`r${light}`] = {
        type: 'resistor',
        at: [sign * 15, y],
        turn,
        params: { resistance: 330 },
      };
      const isLast = index === rows.length - 1;
      if (!(side === 'right' && index === 0)) joints[`${side}rail${y}`] = [sign * 18, y];
      const rail = side === 'right' && index === 0 ? '@rail' : `@${side}rail${y}`;
      wires.push(`${fans[light]} ${light}.anode`, `${light}.cathode r${light}.a`);
      wires.push(`r${light}.b ${rail}`);
      if (isLast) wires.push(`${rail} ${side === 'left' ? 'g5' : 'g4'}.gnd`);
      else wires.push(`${rail} @${side}rail${rows[index + 1]}`);
    });
  }
  return build('lights', 'Running lights', { parts, joints, wires });
}

/** The more voltage there is, the further it gets along the row of diodes. */
function levelMeter(): CircuitDocument {
  const colors = ['green', 'green', 'green', 'yellow', 'yellow', 'red'];
  const step = 6;
  const parts: Plan['parts'] = {
    beat: {
      type: 'signal-source',
      name: 'Beat',
      at: [-10, 10],
      turn: 90,
      params: { frequency: 0.9, amplitude: 2.6, offset: 3.4, output_resistance: 5 },
    },
    tune: {
      type: 'signal-source',
      name: 'Tune',
      at: [-10, 4],
      turn: 90,
      params: { frequency: 3.7, amplitude: 1.6, output_resistance: 5 },
    },
    switch: { type: 'switch', name: 'Signal', at: [-6, 0], params: { closed: true } },
    ground: { type: 'ground', at: [12, 14] },
  };
  const joints: NonNullable<Plan['joints']> = {};
  const wires = ['tune.out -10,0 switch.a', 'tune.ref beat.out', 'switch.b @top0'];
  colors.forEach((color, index) => {
    const x = index * step;
    parts[`led${index}`] = { type: 'led', at: [x, 4], turn: 90, preset: color };
    parts[`r${index}`] = {
      type: 'resistor',
      at: [x, 9],
      turn: 90,
      params: { resistance: index < 3 ? 330 : 180 },
    };
    joints[`top${index}`] = [x, 0];
    joints[`low${index}`] = [x, 12];
    wires.push(`@top${index} led${index}.anode`, `led${index}.cathode r${index}.a`);
    wires.push(`r${index}.b @low${index}`);
    if (index === 0) return;
    parts[`d${index}`] = { type: 'diode', at: [x - step / 2, 0], preset: '1N4148' };
    wires.push(`@top${index - 1} d${index}.anode`, `d${index}.cathode @top${index}`);
    if (index !== 3) wires.push(`@low${index - 1} @low${index}`);
  });
  joints.middle = [12, 12];
  delete joints.low2;
  // The ground hangs from the rail under the third light.
  wires.splice(wires.indexOf('r2.b @low2'), 1, 'r2.b @middle');
  wires.splice(wires.indexOf('@low1 @low2'), 1, '@low1 @middle');
  wires.push('@middle @low3', '@middle ground.gnd', 'beat.ref -10,12 @low0');
  return build('meter', 'Level meter', { parts, joints, wires });
}

/** A relay that switches off its own coil. The capacitor holds it for a moment. */
function tickingRelay(): CircuitDocument {
  return build('relay', 'Tick, tock', {
    parts: {
      battery: {
        type: 'battery',
        name: 'Battery',
        at: [-12, 6],
        turn: 90,
        preset: '12 V lead-acid',
      },
      switch: { type: 'switch', name: 'Power', at: [-6, -8], params: { closed: true } },
      relay: { type: 'relay', name: 'Relay', at: [6, 0] },
      charge: {
        type: 'resistor',
        name: 'R1',
        at: [4, -6],
        turn: 180,
        params: { resistance: 47, power_rating: 5 },
      },
      hold: {
        type: 'electrolytic-capacitor',
        name: 'C1',
        at: [-3, 0],
        turn: 90,
        params: { capacitance: 0.0022 },
      },
      tick: { type: 'lamp', name: 'Tick', at: [20, -2], turn: 90 },
      tock: { type: 'lamp', name: 'Tock', at: [16, 6], turn: 90 },
      ground: { type: 'ground', at: [6, 12] },
    },
    joints: {
      coil: [-3, -4],
      closed: [12, -2],
      low1: [-3, 10],
      low2: [1, 10],
      low3: [6, 10],
      low4: [16, 10],
    },
    wires: [
      'battery.plus -12,-8 switch.a',
      'switch.b 13,-8 13,0 relay.common',
      'relay.nc @closed',
      '@closed 12,-6 charge.a',
      '@closed 12,-4 20,-4 tick.a',
      'charge.b -3,-6 @coil',
      '@coil hold.plus',
      '@coil 1,-4 1,-2 relay.coil1',
      'relay.no 16,2 tock.a',
      'relay.coil2 1,2 @low2',
      'hold.minus @low1',
      'battery.minus -12,10 @low1',
      '@low1 @low2',
      '@low2 @low3',
      '@low3 @low4',
      '@low3 ground.gnd',
      'tock.b @low4',
      '@low4 20,10 tick.b',
    ],
  });
}

/** A wave slow enough to see the cone move, with a light for each direction. */
function slowSpeaker(): CircuitDocument {
  return build('speaker', 'Watch a wave', {
    parts: {
      wave: {
        type: 'signal-source',
        name: 'Wave',
        at: [-12, 4],
        turn: 90,
        params: { frequency: 1.5, amplitude: 4, output_resistance: 2 },
      },
      switch: { type: 'switch', name: 'Speaker', at: [10, -4], params: { closed: true } },
      speaker: { type: 'loudspeaker', name: 'Woofer', at: [17, 4], preset: '6.5 inch woofer' },
      r: { type: 'resistor', name: 'R1', at: [0, -1], turn: 90, params: { resistance: 150 } },
      out: { type: 'led', name: 'Out', at: [-3, 6], turn: 90, preset: 'green' },
      in: { type: 'led', name: 'In', at: [3, 6], turn: 270, preset: 'red' },
      ground: { type: 'ground', at: [0, 13] },
    },
    joints: { top: [0, -4], split: [0, 2], join: [0, 10], low: [0, 11] },
    wires: [
      'wave.out -12,-4 @top',
      '@top r.a',
      '@top switch.a',
      'switch.b 14,-4 14,3 speaker.plus',
      'r.b @split',
      '@split -3,2 out.anode',
      '@split 3,2 in.cathode',
      'out.cathode -3,10 @join',
      'in.anode 3,10 @join',
      '@join @low',
      'wave.ref -12,11 @low',
      '@low 14,11 14,5 speaker.minus',
      '@low ground.gnd',
    ],
  });
}

/** Two transistors that switch each other off, over and over. */
function takingTurns(): CircuitDocument {
  return build('turns', 'Two lights take turns', {
    parts: {
      battery: { type: 'battery', name: 'Battery', at: [-6, 2], turn: 90 },
      switch: { type: 'switch', name: 'Power', at: [0, -11], params: { closed: true } },
      left: { type: 'led', name: 'Left', at: [6, -7], turn: 90, preset: 'red' },
      right: { type: 'led', name: 'Right', at: [26, -7], turn: 90, preset: 'blue' },
      r1: { type: 'resistor', name: 'R1', at: [6, -2], turn: 90, params: { resistance: 470 } },
      r2: { type: 'resistor', name: 'R2', at: [12, -2], turn: 90, params: { resistance: 47000 } },
      r3: { type: 'resistor', name: 'R3', at: [20, -2], turn: 90, params: { resistance: 39000 } },
      r4: { type: 'resistor', name: 'R4', at: [26, -2], turn: 90, params: { resistance: 330 } },
      c1: {
        type: 'electrolytic-capacitor',
        name: 'C1',
        at: [10, 4],
        params: { capacitance: 1e-5 },
      },
      c2: {
        type: 'electrolytic-capacitor',
        name: 'C2',
        at: [22, 4],
        turn: 180,
        params: { capacitance: 1e-5 },
      },
      q1: { type: 'npn', name: 'Q1', at: [7, 11], mirrored: true },
      q2: { type: 'npn', name: 'Q2', at: [25, 11] },
      ground: { type: 'ground', at: [16, 17] },
    },
    joints: {
      top1: [6, -11],
      top2: [12, -11],
      top3: [20, -11],
      c1: [6, 4],
      c2: [26, 4],
      b2: [12, 4],
      b1: [20, 4],
      low1: [6, 15],
      low: [16, 15],
    },
    wires: [
      'battery.plus -6,-11 switch.a',
      'switch.b @top1',
      '@top1 left.anode',
      '@top1 @top2',
      '@top2 @top3',
      '@top2 r2.a',
      '@top3 r3.a',
      '@top3 26,-11 right.anode',
      'left.cathode r1.a',
      'right.cathode r4.a',
      'r1.b @c1',
      'r4.b @c2',
      '@c1 c1.plus',
      '@c2 c2.plus',
      '@c1 q1.collector',
      '@c2 q2.collector',
      'c1.minus @b2',
      'r2.b @b2',
      'c2.minus @b1',
      'r3.b @b1',
      '@b2 12,7 19,7 19,11 q2.base',
      '@b1 20,8 13,8 13,11 q1.base',
      'q1.emitter @low1',
      'q2.emitter 26,15 @low',
      'battery.minus -6,15 @low1',
      '@low1 @low',
      '@low ground.gnd',
    ],
  });
}

export const showpieces: readonly Showpiece[] = [
  {
    id: 'lights',
    title: 'Running lights',
    hint: 'Flip the clock to stop them, or press it for a single step.',
    create: runningLights,
  },
  {
    id: 'meter',
    title: 'Level meter',
    hint: 'Each diode takes a little of the voltage, so the last light needs the most.',
    create: levelMeter,
  },
  {
    id: 'relay',
    title: 'Tick, tock',
    hint: 'The relay keeps switching itself off. Turn off the power and see how long it holds.',
    create: tickingRelay,
  },
  {
    id: 'speaker',
    title: 'Watch a wave',
    hint: 'Far too low to hear, but you can see the cone go out and in.',
    create: slowSpeaker,
  },
  {
    id: 'turns',
    title: 'Two lights take turns',
    hint: 'Two transistors keep switching each other off.',
    create: takingTurns,
  },
];
