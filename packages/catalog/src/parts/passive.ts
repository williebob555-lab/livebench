import { fromModel } from '../models.ts';
import type { PartDefinition } from '../types.ts';
import { acrossBounds, acrossTerminals, plainEnds } from './shared.ts';

export const resistor: PartDefinition = {
  type: 'resistor',
  name: 'Resistor',
  prefix: 'R',
  category: 'passive',
  keywords: [
    'ohm',
    'resistance',
    'limit current',
    'metal film',
    'carbon film',
    'pull-up',
    'pull-down',
  ],
  terminals: plainEnds,
  ...fromModel('resistor', {
    resistance: {
      label: 'Resistance',
      help: 'Higher resistance lets less current through for the same voltage.',
      range: [1, 1e7],
      series: 'E24',
    },
    power_rating: {
      label: 'Power rating',
      help: 'The heat it can shed all the time. Above it, the resistor overheats and burns out.',
      range: [0.125, 50],
    },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-1.2L-1 -.5L-.6 .5L-.2 -.5L.2 .5L.6 -.5L1 .5L1.2 0H2', from: 'a', to: 'b' },
    ],
  },
  explanation: {
    summary: 'Limits current. The voltage across it is proportional to the current through it.',
    howItWorks:
      "Ohm's law: V = I × R. With 5 V across 1 kΩ, 5 mA flows. The energy becomes heat, at P = V × I.",
    inDepth:
      'Real resistors have a power rating, a tolerance and a temperature coefficient. They also produce thermal noise with an RMS voltage of √(4kTRB), which is why low-noise audio inputs keep resistances low.',
  },
  label: ['resistance'],
};

export const capacitor: PartDefinition = {
  type: 'capacitor',
  name: 'Capacitor',
  prefix: 'C',
  category: 'passive',
  keywords: [
    'farad',
    'filter',
    'coupling',
    'decoupling',
    'bypass',
    'film',
    'ceramic',
    'mylar',
    'disc',
  ],
  terminals: plainEnds,
  ...fromModel('capacitor', {
    capacitance: {
      label: 'Capacitance',
      help: 'Higher capacitance stores more charge and changes voltage more slowly.',
      range: [1e-11, 1e-5],
      series: 'E12',
    },
    max_voltage: { label: 'Rated voltage', range: [16, 1000] },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.25', from: 'a' },
      { d: 'M2 0H.25', from: 'b' },
    ],
    strokes: [{ d: 'M-.25 -.7V.7M.25 -.7V.7', weight: 'heavy' }],
  },
  explanation: {
    summary: 'Stores charge. It blocks steady voltage and passes changes.',
    howItWorks:
      'Current flows only while the voltage is changing: I = C × dV/dt. Fast changes pass easily and slow ones hardly at all, which makes it the basis of filters and lets audio through while blocking DC.',
    inDepth:
      'For a sine wave the impedance is 1/(2πfC) and the current leads the voltage by 90°. With a resistor R it forms a filter whose corner frequency is 1/(2πRC). Real capacitors add series resistance and leakage.',
  },
  label: ['capacitance'],
};

export const electrolyticCapacitor: PartDefinition = {
  type: 'electrolytic-capacitor',
  name: 'Electrolytic capacitor',
  prefix: 'C',
  category: 'passive',
  keywords: ['farad', 'polarized', 'smoothing', 'reservoir', 'coupling', 'can', 'elko'],
  terminals: acrossTerminals({ id: 'plus', label: 'Plus' }, { id: 'minus', label: 'Minus' }),
  ...fromModel('electrolytic_capacitor', {
    capacitance: {
      label: 'Capacitance',
      help: 'Higher capacitance stores more charge and changes voltage more slowly.',
      range: [1e-7, 0.01],
      series: 'E12',
    },
    max_voltage: { label: 'Rated voltage', range: [6.3, 450] },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.25', from: 'plus' },
      { d: 'M2 0H.2', from: 'minus' },
    ],
    strokes: [
      { d: 'M-.25 -.7V.7', weight: 'heavy' },
      { d: 'M.5 -.75Q-.1 0 .5 .75', weight: 'heavy' },
      { d: 'M-1.2 -.6H-.8M-1 -.8V-.4', weight: 'fine' },
    ],
  },
  label: ['capacitance'],
  explanation: {
    summary: 'A large capacitance in a small can. It has a plus side and must not be reversed.',
    howItWorks:
      'It smooths supplies and couples audio where a film capacitor would be too big. The plus side has to be the more positive one. Reversed, or above its rated voltage, it heats up and bursts.',
    inDepth:
      'The insulation is an oxide film less than a thousandth of a millimetre thick, grown on aluminium by the voltage itself. Its series resistance (ESR) wastes power in supplies and rises with age, because the electrolyte dries out. That makes old electrolytics the first suspects in a humming amplifier.',
  },
};

export const inductor: PartDefinition = {
  type: 'inductor',
  name: 'Inductor',
  prefix: 'L',
  category: 'passive',
  keywords: ['henry', 'coil', 'choke', 'crossover'],
  terminals: plainEnds,
  ...fromModel('inductor', {
    inductance: {
      label: 'Inductance',
      help: 'Higher inductance resists changes in current more strongly.',
      range: [1e-6, 10],
      series: 'E12',
    },
    resistance: { label: 'Wire resistance', range: [0.01, 1000] },
  }),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      {
        from: 'a',
        to: 'b',
        d: 'M-2 0H-1.2C-.85 0 -1.2 -.6 -.9 -.6S-.95 0 -.6 0S-.6 -.6 -.3 -.6S-.35 0 0 0S0 -.6 .3 -.6S.25 0 .6 0S.6 -.6 .9 -.6S.85 0 1.2 0H2',
      },
    ],
  },
  explanation: {
    summary: 'Stores energy in a magnetic field. It passes steady current and resists changes.',
    howItWorks:
      'The voltage across it depends on how fast the current changes: V = L × dI/dt. Low frequencies pass and high ones are held back, which is how a crossover keeps treble out of a woofer.',
    inDepth:
      'For a sine wave the impedance is 2πfL and the current lags the voltage by 90°. Interrupting the current suddenly produces a large voltage spike, so relays and motors need a diode across them. Real coils have wire resistance and saturating cores.',
  },
  label: ['inductance'],
};

export const photoresistor: PartDefinition = {
  type: 'photoresistor',
  name: 'Photoresistor',
  prefix: 'LDR',
  category: 'passive',
  keywords: ['ldr', 'light', 'sensor', 'cds', 'optocoupler', 'tremolo'],
  terminals: plainEnds,
  ...fromModel('photoresistor', {
    light: {
      label: 'Light',
      help: 'How much light falls on it, from dark to bright. Drag the handle on the bench.',
      range: [0, 1],
    },
  }),
  symbol: {
    bounds: { x: -2, y: -2, width: 4, height: 3 },
    conductors: [
      { d: 'M-2 0H-1.2L-1 -.4L-.6 .4L-.2 -.4L.2 .4L.6 -.4L1 .4L1.2 0H2', from: 'a', to: 'b' },
    ],
    strokes: [
      {
        d: 'M-1 -1.25L-.45 -.7M-.75 -.7H-.45V-1M-.3 -1.25L.25 -.7M-.05 -.7H.25V-1',
        weight: 'fine',
      },
    ],
  },
  controls: [
    { kind: 'slide', param: 'light', from: { x: -1.2, y: -1.6 }, to: { x: 1.2, y: -1.6 } },
  ],
  explanation: {
    summary: 'A resistor that light makes more conductive.',
    howItWorks:
      'In the dark it has about a megohm, in bright light a few hundred ohms. With a fixed resistor it forms a divider whose voltage follows the light.',
    inDepth:
      'Light lifts electrons in the cadmium sulphide into the conduction band, and they need tens of milliseconds to fall back. That slowness makes it smooth: with a lamp or LED facing it, it is the classic gain control in tremolo effects and optical compressors.',
  },
};

export const crystal: PartDefinition = {
  type: 'crystal',
  name: 'Crystal',
  prefix: 'Y',
  category: 'passive',
  keywords: ['quartz', 'xtal', 'resonator', 'oscillator', 'clock', 'watch', 'hc-49', '32.768 khz'],
  terminals: plainEnds,
  ...fromModel(
    'crystal',
    {
      frequency: {
        label: 'Frequency',
        help: 'The one it swings at. Real crystals come in fixed frequencies, so choose one of the parts.',
        range: [32_768, 48e6],
      },
      load_capacitance: {
        label: 'Load capacitance',
        help: 'The capacitance across it at which it swings at exactly the printed frequency.',
        range: [6e-12, 32e-12],
      },
    },
    { usual: '16 MHz' },
  ),
  symbol: {
    bounds: acrossBounds,
    conductors: [
      { d: 'M-2 0H-.55', from: 'a' },
      { d: 'M2 0H.55', from: 'b' },
    ],
    strokes: [
      { d: 'M-.55 -.55V.55', weight: 'heavy' },
      { d: 'M.55 -.55V.55', weight: 'heavy' },
      { d: 'M-.28 -.75H.28V.75H-.28Z' },
    ],
  },
  label: ['frequency'],
  explanation: {
    summary: 'A slice of quartz that swings at one exact frequency. It sets the pace of clocks.',
    howItWorks:
      'Quartz bends a little when a voltage pushes it, and gives a voltage back when it bends. At one frequency it keeps swinging with hardly any help. An amplifier such as an inverter makes up for the losses: crystal and about 1 MΩ from its output to its input, and about 22 pF from each leg to ground. About 1 kΩ between the output and the crystal helps it start and spares it. A watch crystal needs about 330 kΩ there, and 10 MΩ instead of 1 MΩ.',
    inDepth:
      'To a circuit it looks like a coil, a tiny capacitor and a resistor in series, with the capacitance of its plates across them. It is right to some thousandths of a percent, where a resistor and a capacitor miss by whole percents. Driven too hard it cracks, and a watch crystal takes only a microwatt. Here time runs far slower than in reality while a crystal of some megahertz swings, because every swing is worked out.',
  },
};
