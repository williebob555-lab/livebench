import type { Lesson } from '../types.ts';
import { ledAndResistor } from './led-and-resistor.ts';
import { ohmsLaw } from './ohms-law.ts';
import { splitTheVoltage } from './split-the-voltage.ts';

/** In the order in which they build on each other. */
export const lessons: readonly Lesson[] = [ohmsLaw, ledAndResistor, splitTheVoltage];
