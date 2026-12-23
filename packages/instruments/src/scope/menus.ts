import type { ChoiceParam, NumberParam, ScopeLimits, SwitchParam } from '@livebench/catalog';
import { oscilloscope } from '@livebench/catalog';
import { BUS_EVENTS, busChannels, hasClock, readsData, readsId } from './bus.ts';
import { CHANNELS, type ScopeParams, usesTwoLevels } from './params.ts';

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
  | 'generator'
  | 'storage'
  | 'utility'
  | 'decode';

const definitions = new Map(oscilloscope.params.map((param) => [param.id, param]));

function find(id: string): ChoiceParam | NumberParam | SwitchParam {
  const definition = definitions.get(id);
  if (!definition || definition.kind === 'file' || definition.kind === 'wave')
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
  storage: 'Save/Recall',
  utility: 'Utility',
  decode: 'Decode',
};

export type ParamMenu = Exclude<MenuId, 'storage'>;

/** The parameters in a menu, leaving out what has no effect or what this scope cannot do. */
export function menuItems(menu: ParamMenu, p: ScopeParams, limits: ScopeLimits) {
  return menuParams(menu, p)
    .filter((id) => offered(id, limits))
    .map((id) => within(find(id), p, limits));
}

function offered(id: string, limits: ScopeLimits): boolean {
  const slot = /^measure(\d)/.exec(id);
  if (slot) return Number(slot[1]) <= limits.measurements;
  if (id === 'triggerType') return limits.triggerTypes.length > 1;
  if (id === 'triggerSource' || id.endsWith('Source')) return limits.channels > 1;
  // One memory depth leaves nothing to choose.
  return id !== 'memoryDepth' || limits.memory > 4000;
}

/** Takes away the choices that this scope or the protocol does not have. */
function within(item: ReturnType<typeof find>, p: ScopeParams, limits: ScopeLimits) {
  const known = {
    triggerType: limits.triggerTypes,
    acquireMode: limits.acquireModes,
    serialEvent: BUS_EVENTS[p.decodeProtocol],
  }[item.id];
  if (!known || item.kind !== 'choice') return item;
  return { ...item, options: item.options.filter(({ value }) => known.includes(String(value))) };
}

const MODE_ITEMS: Record<ScopeParams['generatorMode'], string[]> = {
  continuous: [],
  am: ['modulationShape', 'modulationFrequency', 'modulationDepth'],
  fm: ['modulationShape', 'modulationFrequency', 'modulationDeviation'],
  burst: ['burstCycles', 'burstSource', 'burstPeriod'],
};

function menuParams(menu: ParamMenu, p: ScopeParams): string[] {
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
      if (type === 'pattern') {
        const inputs = CHANNELS.flatMap((key) => [
          `${key}Pattern`,
          ...(p.channels[key].pattern === 'x' ? [] : [`${key}LogicLevel`]),
        ]);
        return ['triggerType', ...inputs, 'triggerMode', 'holdoff'];
      }
      if (type === 'serial') {
        return [
          'triggerType',
          'decodeProtocol',
          'serialEvent',
          ...(readsId(p.serialEvent) ? ['serialId'] : []),
          ...(readsData(p.serialEvent) ? ['serialData'] : []),
          'triggerMode',
          'holdoff',
        ];
      }
      if (type === 'video') {
        return [
          'triggerType',
          'triggerSource',
          'videoStandard',
          'videoSync',
          ...(p.videoSync === 'line' ? ['videoLine'] : []),
          'triggerPolarity',
          'triggerLevel',
          'triggerMode',
          'holdoff',
        ];
      }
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
    case 'decode': {
      const type = p.decodeProtocol;
      return [
        'decodeOn',
        'decodeProtocol',
        'decodeSource',
        ...(hasClock(type) ? [] : ['decodeBaud']),
        ...(type === 'spi' ? ['spiEdge', 'spiBits'] : []),
        'decodeFormat',
        ...busChannels(p).map((key) => `${key}LogicLevel`),
        ...(type === 'uart' ? ['uartBits', 'uartParity'] : []),
        ...(type === 'can' || type === 'lin' ? ['decodeIdle'] : []),
      ];
    }
    case 'measure':
      return [1, 2, 3, 4].flatMap((slot) => [`measure${slot}`, `measure${slot}Source`]);
    case 'utility':
      return ['maskOn', 'maskSource', 'maskStop', 'maskX', 'maskY'];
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
