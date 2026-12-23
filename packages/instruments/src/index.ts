import { logicAnalyzer, multimeter, oscilloscope, powerSupply } from '@livebench/catalog';
import type { BenchModule } from '@livebench/module';
import './instruments.css';
import { MeterInsight } from './meter/insight.tsx';
import { displays, LogicAnalyzerFace, MeterFace, ScopeFace, SupplyFace } from './models.tsx';
import { pictureOf } from './picture.tsx';
import { SupplyInsight } from './supply/insight.tsx';
import { TesterInsight } from './tester/insight.tsx';
import { TESTER, testerOf } from './tester/tester.ts';

/** A bass note with overtones, and what a clipping amplifier makes of it. */
const note = (t: number) => {
  const p = 2 * Math.PI * 440 * t;
  return 1.6 * Math.sin(p) + 0.55 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p);
};
const clipped = (t: number) => 2.6 * Math.tanh(1.4 * note(t));

/** One output of a binary counter that counts once every millisecond. */
const bit = (index: number) => (t: number) => (Math.floor(t / 1e-3 / 2 ** index) & 1 ? 5 : 0);

export const instruments: BenchModule = {
  id: 'instruments',
  faces: {
    [oscilloscope.type]: ScopeFace,
    [powerSupply.type]: SupplyFace,
    [multimeter.type]: MeterFace,
    [logicAnalyzer.type]: LogicAnalyzerFace,
  },
  displays,
  insights: {
    [powerSupply.type]: SupplyInsight,
    [multimeter.type]: MeterInsight,
    [TESTER]: TesterInsight,
  },
  devices: {
    [TESTER]: {
      picture: testerOf,
      press: (context, partId) => void testerOf(context, partId).press(),
    },
  },
  pictures: {
    [oscilloscope.type]: pictureOf(oscilloscope, ScopeFace, {
      params: { ch2On: true, ch1Position: 1.7, ch2Position: -2, secondsPerDiv: 500e-6 },
      signals: () => [note, clipped],
    }),
    [powerSupply.type]: pictureOf(powerSupply, SupplyFace, {
      params: { on: true, voltage: 12, currentLimit: 0.8 },
      // Current out of a terminal counts as negative.
      signals: ({ voltage }) => [() => Number(voltage), () => -0.342, () => 0, () => 0],
    }),
    [multimeter.type]: pictureOf(multimeter, MeterFace, {
      params: { power: true, mode: 'dcVolts' },
      signals: () => [() => 9.0427],
    }),
    [logicAnalyzer.type]: pictureOf(logicAnalyzer, LogicAnalyzerFace, {
      params: { lanes: 'all', secondsPerDiv: 2e-3, timeOffset: 10e-3, numberOn: true },
      signals: () => [0, 1, 2, 3, 4, 5, 6, 7].map(bit),
    }),
  },
};
