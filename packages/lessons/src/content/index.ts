import type { Lesson } from '../types.ts';
import { capacitor } from './capacitor.ts';
import { distortion } from './distortion.ts';
import { filters } from './filters.ts';
import { ledAndResistor } from './led-and-resistor.ts';
import { ohmsLaw } from './ohms-law.ts';
import { power } from './power.ts';
import { splitTheVoltage } from './split-the-voltage.ts';
import { waves } from './waves.ts';
import { wayBack } from './way-back.ts';

/** In the order in which they build on each other. */
export const lessons: readonly Lesson[] = [
  wayBack,
  ohmsLaw,
  ledAndResistor,
  splitTheVoltage,
  waves,
  distortion,
  capacitor,
  filters,
  power,
];
