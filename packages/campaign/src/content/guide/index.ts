import type { Guide } from '../../model/types.ts';
import { amplifiers } from './amplifiers.ts';
import { introduction } from './introduction.ts';

/** The way through every challenge, by skill. */
export const guides: Readonly<Record<string, Guide>> = {
  ...introduction,
  ...amplifiers,
};
