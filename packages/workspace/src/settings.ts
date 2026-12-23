import { kitParts } from '@livebench/catalog';
import { booleanSetting, choiceSetting, type Setting } from '@livebench/module';

export const showVoltage = booleanSetting('workspace.showVoltage', true);
export const showCurrent = booleanSetting('workspace.showCurrent', true);
export const showHeat = booleanSetting('workspace.showHeat', true);
export const showValues = booleanSetting('workspace.showValues', false);
/** Schematic symbols instead of the parts themselves. */
export const showSymbols = booleanSetting('workspace.showSymbols', false);
/** New wires turn in right angles only. Otherwise they go straight from point to point. */
export const rightAngles = booleanSetting('workspace.rightAngles', true);
/** Lists only the parts that the user really has. */
export const onlyOwned = booleanSetting('workspace.onlyOwned', false);
/** The parts that the user has, by `partKey`. */
export const ownedParts: Setting<readonly string[]> = {
  key: 'workspace.ownedParts',
  default: kitParts,
  accepts: (value): value is readonly string[] =>
    Array.isArray(value) && value.every((key) => typeof key === 'string'),
};
export const flowDirection = choiceSetting(
  'workspace.flowDirection',
  ['conventional', 'electrons'],
  'conventional',
);
