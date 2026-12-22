import type { ChoiceParam, NumberParam, SwitchParam } from '@livebench/catalog';
import { oscilloscope } from '@livebench/catalog';
import { type ScopeParams, usesTwoLevels } from './params.ts';

export type MenuId =
  | 'ch1'
  | 'ch2'
  | 'math'
  | 'horizontal'
  | 'trigger'
  | 'measure'
  | 'cursor'
  | 'display'
  | 'acquire'
  | 'generator';

const definitions = new Map(oscilloscope.params.map((param) => [param.id, param]));

function find(id: string): ChoiceParam | NumberParam | SwitchParam {
  const definition = definitions.get(id);
  if (!definition || definition.kind === 'file')
    throw new Error(`The oscilloscope has no parameter '${id}'`);
  return definition;
}

export const MENU_TITLES: Record<MenuId, string> = {
  ch1: 'CH1',
  ch2: 'CH2',
  math: 'Math',
  horizontal: 'Horizontal',
  trigger: 'Trigger',
  measure: 'Measure',
  cursor: 'Cursor',
  display: 'Display',
  acquire: 'Acquire',
  generator: 'Wave Gen',
};

/** Softkeys on one page, as on the real scope. Longer menus continue on the next page. */
export const SOFTKEYS = 5;

/** The parameters in a menu, leaving out what has no effect with the present settings. */
export function menuItems(menu: MenuId, p: ScopeParams) {
  return menuParams(menu, p).map(find);
}

const MODE_ITEMS: Record<ScopeParams['generatorMode'], string[]> = {
  continuous: [],
  am: ['modulationShape', 'modulationFrequency', 'modulationDepth'],
  fm: ['modulationShape', 'modulationFrequency', 'modulationDeviation'],
  burst: ['burstCycles', 'burstSource', 'burstPeriod'],
};

function menuParams(menu: MenuId, p: ScopeParams): string[] {
  switch (menu) {
    case 'ch1':
    case 'ch2':
      return ['Coupling', 'Probe', 'Invert', 'VoltsPerDiv', 'ProbeSwitch'].map(
        (name) => `${menu}${name}`,
      );
    case 'math':
      return p.math === 'fft'
        ? ['math', 'fftSource', 'fftWindow', 'fftSpan']
        : ['math', 'mathVoltsPerDiv'];
    case 'horizontal':
      return ['secondsPerDiv', 'timeOffset'];
    case 'trigger': {
      const type = p.triggerType;
      const timed = !['edge', 'window', 'timeout'].includes(type);
      return [
        'triggerType',
        'triggerSource',
        ...(['edge', 'transition', 'interval'].includes(type) ? ['triggerSlope'] : []),
        ...(['pulse', 'runt'].includes(type) ? ['triggerPolarity'] : []),
        'triggerMode',
        'triggerLevel',
        ...(usesTwoLevels(type) ? ['triggerLowerLevel'] : []),
        ...(timed && type !== 'runt' ? ['triggerWhen'] : []),
        ...((timed && type !== 'runt') || type === 'timeout' ? ['triggerTime'] : []),
        'holdoff',
      ];
    }
    case 'measure':
      return [1, 2, 3, 4].flatMap((slot) => [`measure${slot}`, `measure${slot}Source`]);
    case 'cursor':
      return ['cursors'];
    case 'display':
      return ['persistence'];
    case 'acquire':
      return [
        'acquireMode',
        ...(p.acquireMode === 'average' ? ['averages'] : []),
        // Peak sees everything, however few samples it keeps.
        ...(p.acquireMode === 'peak' ? [] : ['memoryDepth']),
      ];
    case 'generator':
      return [
        'generatorShape',
        ...(p.generatorShape === 'dc' || p.generatorShape === 'noise'
          ? []
          : ['generatorFrequency']),
        ...(p.generatorShape === 'dc' ? [] : ['generatorAmplitude']),
        'generatorOffset',
        ...(['square', 'exponential'].includes(p.generatorShape) ? ['generatorDuty'] : []),
        ...(p.generatorShape === 'dc' ? [] : ['generatorMode', ...MODE_ITEMS[p.generatorMode]]),
      ];
  }
}
