import { fromModel } from '../models.ts';
import type { PartDefinition } from '../types.ts';
import { circle, pickupTerminals } from './shared.ts';

const level = {
  label: 'Level',
  help: 'How loud the sound is that arrives here.',
  range: [0, 2] as [number, number],
};

const bounds = { x: -2, y: -2, width: 4, height: 4 };

export const electretMicrophone: PartDefinition = {
  type: 'electret-microphone',
  name: 'Electret microphone',
  prefix: 'MK',
  category: 'audio',
  keywords: ['mic', 'capsule', 'voice', 'sound', 'condenser'],
  terminals: pickupTerminals({ id: 'out', label: 'Output' }, { id: 'gnd', label: 'Ground' }),
  ...fromModel('electret_microphone', { level }),
  symbol: {
    bounds,
    conductors: [
      { d: 'M2 -1H.72', from: 'out' },
      { d: 'M2 1H.72', from: 'gnd' },
    ],
    strokes: [
      { d: circle(0, 0, 1.23), fill: 'body' },
      { d: 'M-1.4 -1.2V1.2', weight: 'heavy' },
      { d: 'M-.35 -.55V.55M.05 -.55V.55' },
    ],
  },
  explanation: {
    summary: 'The small microphone capsule found in phones and headsets. It needs a supply.',
    howItWorks:
      'Sound moves a permanently charged film, which changes the voltage on a tiny transistor inside. That transistor needs a few volts through a resistor of 2 to 10 kΩ. The sound appears as small changes on top of that DC, so a capacitor passes it on.',
    inDepth:
      'The transistor is a JFET with its gate on the film, and works as a current source of a few tenths of a milliampere. A larger resistor gives more signal, until too little voltage remains for the JFET. Supply noise goes straight into the signal, so filter the bias supply well.',
  },
};

export const dynamicMicrophone: PartDefinition = {
  type: 'dynamic-microphone',
  name: 'Dynamic microphone',
  prefix: 'MK',
  category: 'audio',
  keywords: ['mic', 'moving coil', 'voice', 'stage', 'sm58', 'sound'],
  terminals: pickupTerminals({ id: 'plus', label: 'Plus' }, { id: 'minus', label: 'Minus' }),
  ...fromModel('dynamic_microphone', { level }),
  symbol: {
    bounds,
    conductors: [
      {
        d: 'M2 -1H.2V-.7Q-.5 -.7 -.5 -.35Q-.5 0 .2 0Q-.5 0 -.5 .35Q-.5 .7 .2 .7V1H2',
        from: 'plus',
        to: 'minus',
      },
    ],
    strokes: [
      { d: circle(0, 0, 1.4), weight: 'fine' },
      { d: 'M-1.5 -1.3V1.3', weight: 'heavy' },
    ],
  },
  explanation: {
    summary: 'A loudspeaker in reverse. Sound moves a coil in a magnet, and that makes a voltage.',
    howItWorks:
      'It needs no supply, takes loud sound without trouble and survives being dropped. Its signal is only a few millivolts, so it needs an amplifier with a gain of 100 to 1000.',
    inDepth:
      'The coil has a resistance of 150 to 300 Ω, so the thermal noise is low and long cables do no harm. The first amplifier stage then sets the noise. A step-up transformer of 1:10 gives gain without adding noise, which is how tube preamps handle it.',
  },
};

export const guitarPickup: PartDefinition = {
  type: 'guitar-pickup',
  name: 'Guitar pickup',
  prefix: 'PU',
  category: 'audio',
  keywords: ['humbucker', 'single coil', 'electric guitar', 'bass', 'strings'],
  terminals: pickupTerminals({ id: 'plus', label: 'Hot' }, { id: 'minus', label: 'Ground' }),
  ...fromModel('guitar_pickup', {
    level: { ...level, help: 'How hard the strings are played.' },
  }),
  symbol: {
    bounds,
    conductors: [{ d: 'M2 -1H.8V-.9H-.9V-.45H.8V0H-.9V.45H.8V1H2', from: 'plus', to: 'minus' }],
    strokes: [{ d: 'M-1.4 -1.5H1.3V1.5H-1.4Z', weight: 'fine' }, { d: 'M-1.7 -1.7V1.7' }],
  },
  explanation: {
    summary: 'Thousands of turns of thin wire around magnets, which hear steel strings move.',
    howItWorks:
      'A moving string disturbs the field of the magnets, and that induces a few hundred millivolts in the coil. It needs an amplifier with a very high input resistance of 1 MΩ, or it loses its treble.',
    inDepth:
      'The coil has an inductance of 2 to 5 H. With its own capacitance and that of the cable it forms a resonance between 2 and 5 kHz, which gives each guitar its character. The volume pot damps that peak, so its value changes the tone. A humbucker uses two coils in opposite directions, so hum cancels and the strings do not.',
  },
};
