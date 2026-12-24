import type { Guide } from '../../model/types.ts';
import { amplifiers } from './amplifiers.ts';
import { distortion } from './distortion.ts';
import { introduction } from './introduction.ts';
import { logic } from './logic.ts';
import { power } from './power.ts';
import { salvage } from './salvage.ts';
import { speakers } from './speakers.ts';
import { tone } from './tone.ts';

/** The way through every challenge, by skill. */
export const guides: Readonly<Record<string, Guide>> = {
  ...introduction,
  ...amplifiers,
  ...power,
  ...tone,
  ...distortion,
  ...speakers,
  ...logic,
  ...salvage,
};
