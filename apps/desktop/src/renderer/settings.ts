import { booleanSetting, choiceSetting, type Setting } from '@livebench/module';
import { type MaterialKind, type Materials, materials } from '@livebench/ui';
import type { AnchoredBox } from 'dockview-react';
import type { ThemeChoice } from '../shared/api.ts';

export const themeSetting: Setting<ThemeChoice> = choiceSetting(
  'appearance.theme',
  ['system', 'dark', 'light'],
  'dark',
);

/** What the workbench is made of, one setting for each kind of material. */
export const materialSettings: { [K in MaterialKind]: Setting<Materials[K]> } = {
  frame: choiceSetting('appearance.frame', materials.frame, 'enamel'),
  mat: choiceSetting('appearance.mat', materials.mat, 'blue'),
  pages: choiceSetting('appearance.pages', materials.pages, 'white'),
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

/** Groups that were widened for a panel, by its id: their width before and since. */
export const widenedSetting: Setting<Readonly<Record<string, { before: number; since: number }>>> =
  {
    key: 'layout.widened',
    default: {},
    accepts: (value): value is Record<string, { before: number; since: number }> =>
      typeof value === 'object' &&
      value !== null &&
      Object.values(value).every(
        (one) => typeof one?.before === 'number' && typeof one?.since === 'number',
      ),
  };

/** The circuit that ran beside the main menu last time, so that another one comes next. */
export const menuCircuitSetting: Setting<string> = {
  key: 'menu.circuit',
  default: '',
  accepts: (value): value is string => typeof value === 'string',
};

/** Where floating panels stood last, so that they open there again. */
export const floatingSetting: Setting<Readonly<Record<string, AnchoredBox>>> = {
  key: 'layout.floating',
  default: {},
  accepts: (value): value is Record<string, AnchoredBox> =>
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((box) => typeof box?.width === 'number'),
};

export const layoutSetting: Setting<object | null> = {
  key: 'layout.panels',
  default: null,
  accepts: (value): value is object | null => typeof value === 'object',
};
