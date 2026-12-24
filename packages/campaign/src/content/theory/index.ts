import type { TheoryStep } from '../../model/types.ts';
import { amplifiers } from './amplifiers.ts';
import { distortion } from './distortion.ts';
import { introduction } from './introduction.ts';
import { logic } from './logic.ts';
import { power } from './power.ts';
import { salvage } from './salvage.ts';
import { speakers } from './speakers.ts';
import { tone } from './tone.ts';

/** The steps of every challenge, by skill, in the order in which to read them. */
export const theory: Readonly<Record<string, readonly TheoryStep[]>> = {
  ...introduction,
  ...power,
  ...tone,
  ...amplifiers,
  ...distortion,
  ...speakers,
  ...logic,
  ...salvage,
};
