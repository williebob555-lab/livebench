import { booleanSetting, choiceSetting } from '@livebench/module';

export const showVoltage = booleanSetting('workspace.showVoltage', true);
export const showCurrent = booleanSetting('workspace.showCurrent', true);
export const showHeat = booleanSetting('workspace.showHeat', true);
export const showValues = booleanSetting('workspace.showValues', false);
/** Schematic symbols instead of the parts themselves. */
export const showSymbols = booleanSetting('workspace.showSymbols', false);
/** New wires turn in right angles only. Otherwise they go straight from point to point. */
export const rightAngles = booleanSetting('workspace.rightAngles', true);
export const flowDirection = choiceSetting(
  'workspace.flowDirection',
  ['conventional', 'electrons'],
  'conventional',
);
