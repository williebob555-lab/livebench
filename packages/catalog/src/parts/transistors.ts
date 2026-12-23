import { fromModel } from '../models.ts';
import { inLine } from '../packages.ts';
import type { PartDefinition, SymbolDefinition, TerminalDefinition } from '../types.ts';

const threeTerminals = (
  top: [string, string],
  side: [string, string],
  bottom: [string, string],
): TerminalDefinition[] => [
  { id: top[0], label: top[1], at: { x: 1, y: -2 }, leaves: 'up' },
  { id: side[0], label: side[1], at: { x: -2, y: 0 }, leaves: 'left' },
  { id: bottom[0], label: bottom[1], at: { x: 1, y: 2 }, leaves: 'down' },
];

type Pins = [string, string, string];

/**
 * Packages by preset. `usual` is the pin order for the presets that are not listed, and null marks
 * those whose metal case does not fit on a breadboard.
 */
const packages =
  (usual: Pins, special: Record<string, ['TO-92' | 'TO-220', Pins] | null> = {}) =>
  (_: unknown, preset = '') => {
    const known = special[preset];
    if (known === null) return undefined;
    return known ? inLine(...known) : inLine('TO-92', usual);
  };

const EBC: Pins = ['emitter', 'base', 'collector'];
const CBE: Pins = ['collector', 'base', 'emitter'];
const BCE: Pins = ['base', 'collector', 'emitter'];
const ECB: Pins = ['emitter', 'collector', 'base'];
const DGS: Pins = ['drain', 'gate', 'source'];
const SGD: Pins = ['source', 'gate', 'drain'];
const GDS: Pins = ['gate', 'drain', 'source'];
const DSG: Pins = ['drain', 'source', 'gate'];

const bounds = { x: -2, y: -2, width: 4, height: 4 };

const bipolar = (arrow: string): SymbolDefinition => ({
  bounds,
  conductors: [
    { d: 'M1 -2V-1.05L-.45 -.4', from: 'collector' },
    { d: 'M-2 0H-.45', from: 'base' },
    { d: 'M1 2V1.05L-.45 .4', from: 'emitter' },
  ],
  strokes: [
    { d: 'M-1.3 0A1.55 1.55 0 1 0 1.8 0A1.55 1.55 0 1 0 -1.3 0Z', weight: 'fine' },
    { d: 'M-.45 -.85V.85', weight: 'heavy' },
    { d: arrow, fill: 'solid', weight: 'fine' },
  ],
});

export const npn: PartDefinition = {
  type: 'npn',
  name: 'NPN transistor',
  prefix: 'Q',
  category: 'semiconductor',
  keywords: ['bjt', 'bipolar', 'amplifier', 'switch', 'gain'],
  terminals: threeTerminals(['collector', 'Collector'], ['base', 'Base'], ['emitter', 'Emitter']),
  ...fromModel('npn', {
    bf: { label: 'Current gain (hFE)', range: [10, 1000] },
    max_current: { label: 'Rated current', range: [0.01, 30] },
  }),
  symbol: bipolar('M.78 1.32L.2 1.18L.42 .72Z'),
  packageFor: packages(EBC, {
    BC547B: ['TO-92', CBE],
    BD139: ['TO-220', ECB],
    TIP31C: ['TO-220', BCE],
    TIP41C: ['TO-220', BCE],
    // A TO-126, which stands on the board in the same way.
    D882: ['TO-220', ECB],
    C945: ['TO-92', ECB],
    C1815: ['TO-92', ECB],
    '2N3055': null,
  }),
  explanation: {
    summary: 'A small current into the base controls a much larger one from collector to emitter.',
    howItWorks:
      'With the base about 0.65 V above the emitter, the transistor conducts. The collector current is then 100 to 400 times the base current. Between fully off and fully on it amplifies, and at the ends it works as a switch.',
    inDepth:
      'The collector current depends exponentially on the base-emitter voltage, which gives a transconductance of Ic / 26 mV at room temperature. At 1 mA that is 38 mA per volt. The current gain varies a lot between samples and with temperature, so good circuits set the operating point with resistors and not with the gain.',
  },
};

export const pnp: PartDefinition = {
  type: 'pnp',
  name: 'PNP transistor',
  prefix: 'Q',
  category: 'semiconductor',
  keywords: ['bjt', 'bipolar', 'amplifier', 'switch', 'complementary'],
  terminals: threeTerminals(['collector', 'Collector'], ['base', 'Base'], ['emitter', 'Emitter']),
  ...fromModel('pnp', {
    bf: { label: 'Current gain (hFE)', range: [10, 1000] },
    max_current: { label: 'Rated current', range: [0.01, 30] },
  }),
  symbol: bipolar('M-.2 .52L.38 .5L.16 .98Z'),
  packageFor: packages(EBC, {
    BC557B: ['TO-92', CBE],
    BD140: ['TO-220', ECB],
    TIP32C: ['TO-220', BCE],
    TIP42C: ['TO-220', BCE],
    B772: ['TO-220', ECB],
    MJ2955: null,
    AC128: null,
  }),
  explanation: {
    summary: 'The mirror image of an NPN transistor. It conducts when its base is pulled down.',
    howItWorks:
      'The emitter goes to the positive side. When the base is about 0.65 V below the emitter, current flows from emitter to collector.',
    inDepth:
      'Holes carry the current and move more slowly than electrons, so a PNP is a little worse than its NPN partner. Audio power amplifiers use a matched pair, one for each half of the wave. Where they hand over, a badly set bias causes crossover distortion.',
  },
};

const mosfet = (arrow: string): SymbolDefinition => ({
  bounds,
  conductors: [
    { d: 'M1 -2V-.75H-.2', from: 'drain' },
    { d: 'M-2 0H-.6', from: 'gate' },
    { d: 'M1 2V.75H-.2', from: 'source' },
  ],
  strokes: [
    { d: 'M-1.3 0A1.55 1.55 0 1 0 1.8 0A1.55 1.55 0 1 0 -1.3 0Z', weight: 'fine' },
    { d: 'M-.6 -.8V.8' },
    { d: 'M-.2 -1.05V-.45M-.2 -.28V.28M-.2 .45V1.05', weight: 'heavy' },
    { d: 'M-.1 0H1V.75' },
    { d: arrow, fill: 'solid', weight: 'fine' },
  ],
});

export const nmos: PartDefinition = {
  type: 'nmos',
  name: 'N-channel MOSFET',
  prefix: 'Q',
  category: 'semiconductor',
  keywords: ['fet', 'switch', 'power', 'transistor'],
  terminals: threeTerminals(['drain', 'Drain'], ['gate', 'Gate'], ['source', 'Source']),
  ...fromModel('nmos', {
    vto: { label: 'Threshold voltage', range: [0.5, 6] },
    max_current: { label: 'Rated current', range: [0.05, 100] },
  }),
  symbol: mosfet('M-.05 0L.4 -.24V.24Z'),
  packageFor: packages(SGD, {
    BS170: ['TO-92', DGS],
    IRF540N: ['TO-220', GDS],
    IRLZ44N: ['TO-220', GDS],
  }),
  explanation: {
    summary:
      'A switch or amplifier controlled by the voltage on its gate. The gate takes no current.',
    howItWorks:
      'Above its threshold voltage, usually 1 to 4 V between gate and source, a channel opens between drain and source. Fully open, it behaves like a very small resistor.',
    inDepth:
      'The gate is a capacitor, so it takes current only while its voltage changes. Switching quickly therefore needs a strong driver. Between drain and source lies a body diode that conducts backwards. In saturation the current grows with the square of the voltage above the threshold.',
  },
};

export const pmos: PartDefinition = {
  type: 'pmos',
  name: 'P-channel MOSFET',
  prefix: 'Q',
  category: 'semiconductor',
  keywords: ['fet', 'switch', 'high side', 'transistor'],
  terminals: threeTerminals(['drain', 'Drain'], ['gate', 'Gate'], ['source', 'Source']),
  ...fromModel('pmos', {
    vto: { label: 'Threshold voltage', range: [0.5, 6] },
    max_current: { label: 'Rated current', range: [0.05, 100] },
  }),
  symbol: mosfet('M.5 0L.05 -.24V.24Z'),
  packageFor: packages(DGS, { IRF9540N: ['TO-220', GDS] }),
  explanation: {
    summary: 'A MOSFET that opens when its gate is pulled below its source.',
    howItWorks:
      'The source goes to the positive supply. Pulling the gate a few volts lower opens the channel. That makes it handy for switching the positive side of a load.',
    inDepth:
      'For the same size its resistance is two to three times that of an N-channel type, because holes move more slowly. With the drain and source swapped it protects a circuit against a battery connected the wrong way round.',
  },
};

const junctionFet = (arrow: string): SymbolDefinition => ({
  bounds,
  conductors: [
    { d: 'M1 -2V-.65H-.3', from: 'drain' },
    { d: 'M-2 0H-.3', from: 'gate' },
    { d: 'M1 2V.65H-.3', from: 'source' },
  ],
  strokes: [
    { d: 'M-1.3 0A1.55 1.55 0 1 0 1.8 0A1.55 1.55 0 1 0 -1.3 0Z', weight: 'fine' },
    { d: 'M-.3 -.95V.95', weight: 'heavy' },
    { d: arrow, fill: 'solid', weight: 'fine' },
  ],
});

export const njfet: PartDefinition = {
  type: 'njfet',
  name: 'N-channel JFET',
  prefix: 'J',
  category: 'semiconductor',
  keywords: ['fet', 'low noise', 'buffer', 'microphone', 'guitar', 'transistor'],
  terminals: threeTerminals(['drain', 'Drain'], ['gate', 'Gate'], ['source', 'Source']),
  ...fromModel('njfet', {
    vto: { label: 'Pinch-off voltage', range: [-8, -0.3] },
    beta: { label: 'Transconductance (β)', range: [1e-4, 0.1] },
  }),
  symbol: junctionFet('M-.4 0L-.85 -.24V.24Z'),
  packageFor: packages(DSG, { '2N3819': ['TO-92', DGS] }),
  explanation: {
    summary: 'A quiet transistor that hardly loads its source. It is popular for audio inputs.',
    howItWorks:
      'It conducts with 0 V on the gate, and a negative gate voltage closes it. A resistor under the source makes that negative voltage by itself, because the current through it lifts the source.',
    inDepth:
      'The gate is a diode that is kept reversed, so its input current is in the picoampere range. The drain current follows Idss × (1 − Vgs / Vp)². Idss and Vp vary widely between samples of the same type, so circuits have to tolerate that.',
  },
};

export const pjfet: PartDefinition = {
  type: 'pjfet',
  name: 'P-channel JFET',
  prefix: 'J',
  category: 'semiconductor',
  keywords: ['fet', 'low noise', 'buffer', 'switch', 'complementary', 'transistor'],
  terminals: threeTerminals(['drain', 'Drain'], ['gate', 'Gate'], ['source', 'Source']),
  ...fromModel('pjfet', {
    vto: { label: 'Pinch-off voltage', range: [-8, -0.3] },
    beta: { label: 'Transconductance (β)', range: [1e-4, 0.1] },
  }),
  symbol: junctionFet('M-.95 0L-.5 -.24V.24Z'),
  packageFor: packages(DSG),
  explanation: {
    summary: 'The mirror image of the N-channel JFET. A positive gate voltage closes it.',
    howItWorks:
      'The source goes to the positive side. It conducts with gate and source at the same voltage, and closes as the gate rises above the source.',
    inDepth:
      'Its curves are those of the N-channel type with every sign turned around. The pinch-off voltage is given with the same negative sign here. Complementary JFET pairs make elegant low-noise input stages, but matched P-channel types have become hard to buy.',
  },
};
