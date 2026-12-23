import { fromModel } from '../models.ts';
import { slideSwitch } from '../packages.ts';
import type { PartDefinition, SymbolDefinition } from '../types.ts';
import { acrossBounds, circle, plainEnds } from './shared.ts';

const pivot = (x: number, y: number) => ({
  d: circle(x, y, 0.14),
  fill: 'body' as const,
  weight: 'fine' as const,
});

const switchSymbol = (closed: boolean): SymbolDefinition => ({
  bounds: acrossBounds,
  conductors: closed
    ? [{ d: 'M-2 0H2', from: 'a', to: 'b' }]
    : [
        { d: 'M-2 0H-.9L.75 -.72', from: 'a' },
        { d: 'M2 0H.9', from: 'b' },
      ],
  strokes: [pivot(-0.9, 0), pivot(0.9, 0)],
});

export const toggleSwitch: PartDefinition = {
  type: 'switch',
  name: 'Switch',
  prefix: 'S',
  category: 'electromechanical',
  keywords: ['spst', 'toggle', 'on off'],
  terminals: plainEnds,
  ...fromModel('switch_spst', {
    closed: {
      kind: 'switch',
      label: 'Closed',
      help: 'Closed connects both sides. You can also click the switch on the bench.',
    },
  }),
  symbol: switchSymbol(false),
  symbolFor: ({ closed }) => switchSymbol(closed === true),
  controls: [{ kind: 'toggle', param: 'closed' }],
  explanation: {
    summary: 'Opens or closes a connection. Click it on the bench to switch it.',
    howItWorks:
      'Closed, it is a wire. Open, it is a gap, and the full voltage of the circuit appears across it.',
    inDepth:
      'Real contacts have a few milliohms and bounce for about a millisecond when they close. Opening a circuit with an inductor in it makes the voltage across the contacts jump, because the current tries to continue.',
  },
};

const buttonSymbol = (pressed: boolean): SymbolDefinition => {
  const y = pressed ? 0 : -0.45;
  return {
    bounds: acrossBounds,
    conductors: pressed
      ? [{ d: 'M-2 0H2', from: 'a', to: 'b' }]
      : [
          { d: 'M-2 0H-.7', from: 'a' },
          { d: 'M2 0H.7', from: 'b' },
        ],
    strokes: [
      ...(pressed ? [] : [{ d: 'M-.8 -.45H.8' }]),
      { d: `M0 ${y - 0.05}V${y - 0.35}M-.4 ${y - 0.35}H.4` },
      pivot(-0.7, 0),
      pivot(0.7, 0),
    ],
  };
};

export const pushButton: PartDefinition = {
  type: 'push-button',
  name: 'Push button',
  prefix: 'S',
  category: 'electromechanical',
  keywords: ['momentary', 'key', 'press', 'trigger', 'tactile', 'tact switch', 'foot switch'],
  terminals: plainEnds,
  ...fromModel('push_button', {
    pressed: {
      kind: 'switch',
      label: 'Pressed',
      help: 'Pressed connects both sides. On the bench it stays pressed while you hold it.',
    },
  }),
  symbol: buttonSymbol(false),
  symbolFor: ({ pressed }) => buttonSymbol(pressed === true),
  controls: [{ kind: 'push', param: 'pressed' }],
  explanation: {
    summary: 'Connects only while it is held down.',
    howItWorks: 'Press and hold it on the bench. It opens again when you let go.',
    inDepth:
      'Its contacts bounce for a few milliseconds before they rest, as those of every real button do. A counter sees that as several presses. A capacitor with a resistor and a Schmitt trigger such as the 74HC14 hides it.',
  },
};

const changeoverSymbol = (toB: boolean): SymbolDefinition => ({
  bounds: { x: -2, y: -2, width: 4, height: 4 },
  conductors: [
    { d: `M-2 0H-.9L.9 ${toB ? 1 : -1}`, from: 'common' },
    { d: 'M2 -1H.9', from: 'a' },
    { d: 'M2 1H.9', from: 'b' },
  ],
  strokes: [pivot(-0.9, 0), pivot(0.9, -1), pivot(0.9, 1)],
});

export const changeoverSwitch: PartDefinition = {
  type: 'changeover-switch',
  name: 'Changeover switch',
  prefix: 'S',
  category: 'electromechanical',
  keywords: ['spdt', 'selector', 'toggle', 'two way'],
  terminals: [
    { id: 'common', label: 'Common', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'a', label: 'A', at: { x: 2, y: -1 }, leaves: 'right' },
    { id: 'b', label: 'B', at: { x: 2, y: 1 }, leaves: 'right' },
  ],
  ...fromModel('switch_spdt', {
    position: {
      kind: 'switch',
      label: 'Set to B',
      help: 'Connects the common side to B. Otherwise it is connected to A.',
    },
  }),
  symbol: changeoverSymbol(false),
  symbolFor: ({ position }) => changeoverSymbol(position === true),
  controls: [{ kind: 'toggle', param: 'position' }],
  packageFor: ({ position }) => slideSwitch(position === true),
  explanation: {
    summary: 'Connects one side to either of two others.',
    howItWorks:
      'Use it to choose between two signals, or two values of a component. Click it to change over.',
    inDepth:
      'Most break one connection before they make the other, so for a moment nothing is connected. In a feedback path that moment can be audible as a click.',
  },
};

/** The track as a zigzag, divided where the wiper touches it, so both currents can be seen. */
function potentiometerSymbol(position: number): SymbolDefinition {
  const start = -1.2;
  const end = 1.2;
  const teeth = 6;
  const height = (t: number) => {
    const phase = (((t * teeth) % 2) + 2) % 2;
    return 0.42 * (phase < 0.5 ? -2 * phase : phase < 1.5 ? 2 * phase - 2 : 4 - 2 * phase);
  };
  const t = Math.min(1, Math.max(0, position));
  const at = (value: number) => start + (end - start) * value;
  const point = (value: number) =>
    `${Number(at(value).toFixed(3))} ${Number(height(value).toFixed(3))}`;
  const corners = Array.from({ length: teeth }, (_, index) => (index + 0.5) / teeth);
  const before = corners.filter((corner) => corner < t).map((corner) => `L${point(corner)}`);
  const after = corners
    .filter((corner) => corner > t)
    .reverse()
    .map((corner) => `L${point(corner)}`);
  const x = Number(at(t).toFixed(3));
  return {
    bounds: { x: -2, y: -2, width: 4, height: 3 },
    conductors: [
      { d: `M-2 0H${start}${before.join('')}L${point(t)}`, from: 'a', to: 'wiper' },
      { d: `M2 0H${end}${after.join('')}L${point(t)}`, from: 'b', to: 'wiper' },
      ...(x === 0
        ? [{ d: 'M0 -2V-.6', from: 'wiper' }]
        : [{ d: `M0 -2V-1.45H${x}V-.6`, from: 'wiper' }]),
    ],
    strokes: [{ d: `M${x - 0.2} -.85L${x} -.5L${x + 0.2} -.85Z`, fill: 'solid', weight: 'fine' }],
  };
}

export const potentiometer: PartDefinition = {
  type: 'potentiometer',
  name: 'Potentiometer',
  prefix: 'RV',
  category: 'electromechanical',
  keywords: ['pot', 'volume', 'knob', 'variable resistor', 'tone', 'divider'],
  terminals: [
    { id: 'a', label: 'End A', at: { x: -2, y: 0 }, leaves: 'left' },
    { id: 'wiper', label: 'Wiper', at: { x: 0, y: -2 }, leaves: 'up' },
    { id: 'b', label: 'End B', at: { x: 2, y: 0 }, leaves: 'right' },
  ],
  ...fromModel('potentiometer', {
    resistance: {
      label: 'Resistance',
      help: 'The resistance of the whole track, from end to end.',
      range: [100, 1e6],
      series: 'E12',
    },
    position: {
      label: 'Position',
      help: 'Where the wiper touches the track: 0 is end A, 1 is end B.',
      range: [0, 1],
    },
    taper: {
      kind: 'choice',
      label: 'Taper',
      help: 'How the resistance is spread along the track. Volume controls use the audio taper.',
      options: ['Linear (B)', 'Audio (A)', 'Reverse audio (C)'],
    },
  }),
  symbol: potentiometerSymbol(0.5),
  symbolFor: ({ position }) => potentiometerSymbol(Number(position ?? 0.5)),
  label: ['resistance'],
  controls: [{ kind: 'turn', param: 'position', at: { x: 0, y: -0.22 }, radius: 0.72 }],
  explanation: {
    summary: 'A resistor with a movable contact. It is what you turn when you turn a volume knob.',
    howItWorks:
      'The wiper divides the track in two. With a signal across the whole track, the wiper picks off a part of it, from nothing to everything. Drag the pointer of the knob on the bench to turn it.',
    inDepth:
      'Hearing is logarithmic, so volume controls use a track whose resistance grows exponentially. With a linear one, most of the change happens in the first quarter turn. Whatever is connected to the wiper lies parallel to the lower part of the track and bends the curve.',
  },
};

export const trimmer: PartDefinition = {
  type: 'trimmer',
  name: 'Trimmer',
  prefix: 'RV',
  category: 'electromechanical',
  keywords: ['pot', 'preset', 'trimpot', 'potentiometer', 'variable resistor', 'calibrate', 'bias'],
  terminals: potentiometer.terminals,
  ...fromModel('potentiometer', {
    resistance: {
      label: 'Resistance',
      help: 'The resistance of the whole track, from end to end.',
      range: [100, 1e6],
      series: 'E12',
    },
    position: {
      label: 'Position',
      help: 'Where the wiper touches the track: 0 is end A, 1 is end B.',
      range: [0, 1],
    },
  }),
  symbol: potentiometer.symbol,
  symbolFor: potentiometer.symbolFor,
  label: ['resistance'],
  controls: [{ kind: 'turn', param: 'position', at: { x: 0, y: -0.4 }, radius: 0.5 }],
  explanation: {
    summary: 'A small potentiometer that is set once with a screwdriver and then left alone.',
    howItWorks:
      'It works like a volume control: the wiper divides the track in two. The three digits on it give the resistance: 103 is 10 followed by three zeros, so 10 kΩ.',
    inDepth:
      'Trimmers correct what the tolerances of other parts add up to, such as the bias of a power amplifier or the exact output of a supply. Their track is made for perhaps two hundred turns, not for daily use. A fixed resistor in series limits how far a wrong setting can go.',
  },
};

const relaySymbol: SymbolDefinition = {
  bounds: { x: -3, y: -3, width: 6, height: 6 },
  conductors: [
    { d: 'M-3 -2H-1.6V2H-3', from: 'coil1', to: 'coil2' },
    { d: 'M3 -2H.7V-1.35', from: 'nc' },
    { d: 'M3 2H.7V1.35', from: 'no' },
  ],
  strokes: [
    { d: 'M-2.1 -1H-1.1V1H-2.1Z', fill: 'body' },
    { d: 'M-.8 0H-.5M-.2 0H.1M.4 0H.7', weight: 'fine' },
  ],
  states: {
    reading: 'energized',
    off: [{ d: 'M3 0H2L.7 -1.2', from: 'common' }],
    on: [{ d: 'M3 0H2L.7 1.2', from: 'common' }],
  },
};

export const relay: PartDefinition = {
  type: 'relay',
  name: 'Relay',
  prefix: 'K',
  category: 'electromechanical',
  keywords: ['coil', 'contact', 'speaker protection', 'switch', 'magnet'],
  terminals: [
    { id: 'coil1', label: 'Coil +', at: { x: -3, y: -2 }, leaves: 'left' },
    { id: 'coil2', label: 'Coil −', at: { x: -3, y: 2 }, leaves: 'left' },
    { id: 'common', label: 'Common', at: { x: 3, y: 0 }, leaves: 'right' },
    { id: 'nc', label: 'Normally closed', at: { x: 3, y: -2 }, leaves: 'right', optional: true },
    { id: 'no', label: 'Normally open', at: { x: 3, y: 2 }, leaves: 'right', optional: true },
  ],
  ...fromModel('relay', {
    coil_voltage: { label: 'Coil voltage', range: [3, 48] },
    coil_resistance: { label: 'Coil resistance', range: [20, 5000] },
  }),
  symbol: relaySymbol,
  explanation: {
    summary: 'A switch moved by an electromagnet. A small current switches a separate, larger one.',
    howItWorks:
      'Current in the coil pulls the contact over. Without it, a spring holds the common contact against the normally closed one.',
    inDepth:
      'It pulls in at a higher current than it lets go, so it does not chatter. When the coil is switched off, its stored energy makes a voltage spike. A diode across the coil gives that current a path. Amplifiers use relays to connect the speakers only once their output has settled.',
  },
};
