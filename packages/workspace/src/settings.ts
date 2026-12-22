import { booleanSetting, choiceSetting } from '@livebench/module';

export const showVoltage = booleanSetting('workspace.showVoltage', true);
export const showCurrent = booleanSetting('workspace.showCurrent', true);
export const showHeat = booleanSetting('workspace.showHeat', true);
export const showValues = booleanSetting('workspace.showValues', false);
export const flowDirection = choiceSetting(
  'workspace.flowDirection',
  ['conventional', 'electrons'],
  'conventional',
);
