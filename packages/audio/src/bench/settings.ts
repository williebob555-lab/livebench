import { booleanSetting, type Setting } from '@livebench/module';
import { MOMENTS, type Moment, VERSIONS, type Version } from './recipes.ts';

/** The sounds of the bench itself. They never go through the circuit or the core. */
export const benchSoundsOn = booleanSetting('sounds.on', true);

export const QUIETEST_DB = -30;
export const USUAL_DB = -9;

export const benchVolume: Setting<number> = {
  key: 'sounds.volumeDb',
  default: USUAL_DB,
  accepts: (value): value is number =>
    typeof value === 'number' && value >= QUIETEST_DB && value <= 0,
};

export type Choice = Version | 'off';
export type Choices = Partial<Record<Moment, Choice>>;

/** The version of moments for which the user has not picked one. */
const USUAL_VERSION: Version = 'soft';

/** The version that the user picked for each moment. */
export const benchChoices: Setting<Choices> = {
  key: 'sounds.choices',
  default: {},
  accepts: (value): value is Choices =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((choice) => choice === 'off' || VERSIONS.includes(choice)),
};

export const choiceOf = (choices: Choices, moment: Moment): Choice =>
  choices[moment] ?? USUAL_VERSION;

/** The version that every moment has, or null if they differ. */
export function commonChoice(choices: Choices): Choice | null {
  const [first, ...others] = new Set(MOMENTS.map((moment) => choiceOf(choices, moment)));
  return first && others.length === 0 ? first : null;
}
