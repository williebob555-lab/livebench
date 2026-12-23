import { booleanSetting, choiceSetting, type Setting } from '@livebench/module';
import { type MaterialKind, type Materials, materials } from '@livebench/ui';
import type { ThemeChoice } from '../shared/api.ts';

export const themeSetting: Setting<ThemeChoice> = choiceSetting(
  'appearance.theme',
  ['system', 'dark', 'light'],
  'dark',
);

/** What the workbench is made of, one setting for each kind of material. */
export const materialSettings: { [K in MaterialKind]: Setting<Materials[K]> } = {
  frame: choiceSetting('appearance.frame', materials.frame, 'walnut'),
  mat: choiceSetting('appearance.mat', materials.mat, 'green'),
  pages: choiceSetting('appearance.pages', materials.pages, 'cream'),
  highlight: choiceSetting('appearance.highlight', materials.highlight, 'orange'),
};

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
