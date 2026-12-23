import { booleanSetting, choiceSetting, type Setting } from '@livebench/module';
import type { ThemeChoice } from '../shared/api.ts';

export const themeSetting: Setting<ThemeChoice> = choiceSetting(
  'appearance.theme',
  ['system', 'dark', 'light'],
  'dark',
);

/** Main reads this key too, in src/main/updates.ts. */
export const automaticUpdatesSetting = booleanSetting('updates.automatic', true);

export const realPartsSetting = booleanSetting('simulation.realParts', false);

/** Which draw of real parts circuits are built from. */
export const partDrawSetting: Setting<number> = {
  key: 'simulation.partDraw',
  default: 1,
  accepts: (value): value is number => Number.isSafeInteger(value) && Number(value) > 0,
};

export const layoutSetting: Setting<object | null> = {
  key: 'layout.panels',
  default: null,
  accepts: (value): value is object | null => typeof value === 'object',
};
