import { fromModel } from '../models.ts';
import type { PartDefinition, SymbolDefinition } from '../types.ts';
import { acrossBounds, acrossTerminals } from './shared.ts';

const terminals = acrossTerminals(
  { id: 'anode', label: 'Anode' },
  { id: 'cathode', label: 'Cathode' },
);

const symbol = (bar: string): SymbolDefinition => ({
  bounds: acrossBounds,
  conductors: [{ d: 'M-2 0H2', from: 'anode', to: 'cathode' }],
  strokes: [
    { d: 'M-.55 -.65L.55 0L-.55 .65Z', fill: 'body' },
    { d: bar, weight: 'heavy' },
  ],
});

export const diode: PartDefinition = {
  type: 'diode',
  name: 'Diode',
  prefix: 'D',
  category: 'semiconductor',
  keywords: ['rectifier', 'one way', 'protection', 'clipping', 'signal'],
  terminals,
  ...fromModel(
    'diode',
    {
      max_current: { label: 'Rated current', range: [0.01, 100] },
      bv: { label: 'Breakdown voltage', range: [10, 1000] },
    },
    {
      presets: [
        '1N4148',
        '1N4001',
        '1N4007',
        '1N5399',
        '1N5404',
        '1N5408',
        'FR107',
        'FR207',
        '1N34A',
      ],
    },
  ),
  symbol: symbol('M.55 -.65V.65'),
  explanation: {
    summary: 'Lets current through in one direction only, from anode to cathode.',
    howItWorks:
      'Almost nothing flows until the anode is about 0.6 V above the cathode. From there a tiny rise in voltage gives a large rise in current, so the drop stays close to 0.7 V. In the other direction it blocks, until its breakdown voltage.',
    inDepth:
      'The current follows I = Is × (exp(V / nVt) − 1), with Vt about 26 mV at room temperature. A larger current needs only 60 to 120 mV more per factor of ten. In audio, diodes make the bends that distortion pedals use for clipping, and in power supplies they turn AC into DC. When switched off quickly, stored charge keeps a real diode conducting for a short time.',
  },
};

export const zener: PartDefinition = {
  type: 'zener',
  name: 'Zener diode',
  prefix: 'D',
  category: 'semiconductor',
  keywords: ['voltage reference', 'regulator', 'breakdown', 'clamp'],
  terminals,
  ...fromModel(
    'zener',
    { voltage: { label: 'Zener voltage', range: [2.4, 75], series: 'E24' } },
    { usual: 'BZX55C5V1' },
  ),
  symbol: symbol('M.3 -.85L.55 -.65V.65L.8 .85'),
  explanation: {
    summary: 'A diode made to conduct backwards at an exact voltage. It is used as a reference.',
    howItWorks:
      'Connected backwards through a resistor, it holds the voltage across it near its rated value. The resistor takes up the difference and limits the current.',
    inDepth:
      'Below about 5 V the breakdown is quantum tunnelling, and above it avalanche multiplication. Their temperature coefficients have opposite signs, so types near 5.6 V drift least. Zeners are noisy, so audio circuits put a capacitor across them.',
  },
};

export const schottky: PartDefinition = {
  type: 'schottky',
  name: 'Schottky diode',
  prefix: 'D',
  category: 'semiconductor',
  keywords: ['low drop', 'fast', 'rectifier'],
  terminals,
  ...fromModel(
    'diode',
    {
      max_current: { label: 'Rated current', range: [0.01, 100] },
      bv: { label: 'Breakdown voltage', range: [10, 200] },
    },
    { presets: ['1N5819', '1N5822', 'BAT85'] },
  ),
  symbol: symbol('M.3 -.45V-.65H.55V.65H.8V.45'),
  explanation: {
    summary: 'A diode with a low voltage drop that switches very fast.',
    howItWorks:
      'It uses a junction between metal and silicon, which starts to conduct at 0.2 to 0.4 V. Less voltage lost means less heat, which is why switching power supplies use them.',
    inDepth:
      'Only majority carriers take part, so there is no stored charge to remove at turn-off. The price is a higher leakage current, which doubles about every 10 °C, and a lower reverse voltage rating.',
  },
};

export const ledColor = (preset = ''): string =>
  Object.entries({
    red: '#ff3b30',
    orange: '#ff8a1f',
    yellow: '#ffd21f',
    green: '#35e06a',
    blue: '#3f8cff',
    white: '#fff4dc',
    // Invisible to the eye. This is how a phone camera shows it.
    infrared: '#a678ff',
  }).find(([name]) => preset.toLowerCase().includes(name))?.[1] ?? '#ff3b30';

const ledSymbol = (preset?: string): SymbolDefinition => {
  const base = symbol('M.55 -.65V.65');
  return {
    ...base,
    strokes: [
      ...(base.strokes ?? []),
      {
        d: 'M.15 -.62L.5 -.92M.3 -.92H.5V-.72M.7 -.55L1.05 -.85M.85 -.85H1.05V-.65',
        weight: 'fine',
      },
    ],
    lights: [{ at: { x: 0, y: 0 }, radius: 3, reading: 'brightness', color: ledColor(preset) }],
  };
};

const ledModel = fromModel('led', {
  forward_voltage: { label: 'Forward voltage', range: [1, 4] },
  rated_current: { label: 'Rated current', range: [0.001, 1] },
});

export const led: PartDefinition = {
  type: 'led',
  name: 'LED',
  prefix: 'D',
  category: 'semiconductor',
  keywords: ['light', 'indicator', 'lamp', 'diode'],
  terminals,
  ...ledModel,
  params: [
    ...ledModel.params,
    {
      kind: 'choice',
      id: 'size',
      label: 'Size',
      help: 'The diameter of the lens. Both sizes behave the same.',
      default: 5,
      options: [
        { value: 3, label: '3 mm' },
        { value: 5, label: '5 mm' },
      ],
      session: true,
    },
  ],
  symbol: ledSymbol(),
  symbolFor: (_, preset) => ledSymbol(preset),
  explanation: {
    summary: 'A diode that gives light. It always needs something that limits its current.',
    howItWorks:
      'Its brightness depends on the current, not the voltage. Once it lights, the voltage hardly rises, so connecting it straight to a supply lets the current run away and destroys it. For a resistor in series: R = (supply − LED voltage) / current.',
    inDepth:
      'Electrons that cross the junction release their energy as light. A larger band gap gives bluer light and a higher voltage: about 1.9 V for red and 3 V for blue and white. As it warms up its voltage falls, which makes the current run away faster without a limit.',
  },
};
