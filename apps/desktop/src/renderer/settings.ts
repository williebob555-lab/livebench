import { booleanSetting, choiceSetting, type Setting } from '@livebench/module';
import type { ThemeChoice } from '../shared/api.ts';

export const themeSetting: Setting<ThemeChoice> = choiceSetting(
  'appearance.theme',
  ['system', 'dark', 'light'],
  'system',
);

/** Main reads this key too, in src/main/updates.ts. */
export const automaticUpdatesSetting = booleanSetting('updates.automatic', true);

export const layoutSetting: Setting<object | null> = {
  key: 'layout.panels',
  default: null,
  accepts: (value): value is object | null => typeof value === 'object',
};
