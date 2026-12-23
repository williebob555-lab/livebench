import type { ChoiceParam, NumberParam, SwitchParam } from '@livebench/catalog';
import { logicAnalyzer } from '@livebench/catalog';
import { BUS_EVENTS, hasClock, readsData, readsId } from '../scope/bus.ts';
import { INPUTS, type LogicParams } from './params.ts';

export type LogicMenu = 'inputs' | 'trigger' | 'decode' | 'number' | 'time';

export const MENU_TITLES: Record<LogicMenu, string> = {
  inputs: 'Inputs',
  trigger: 'Trigger',
  decode: 'Decode',
  number: 'Number',
  time: 'Time',
};

const definitions = new Map(logicAnalyzer.params.map((param) => [param.id, param]));

function find(id: string): ChoiceParam | NumberParam | SwitchParam {
  const definition = definitions.get(id);
  if (!definition || definition.kind === 'file' || definition.kind === 'wave')
    throw new Error(`The logic analyzer has no parameter '${id}'`);
  return definition;
}

/** The parameters in a menu, leaving out what has no effect. */
export function menuItems(menu: LogicMenu, p: LogicParams) {
  return menuParams(menu, p).map((id) => {
    const item = find(id);
    if (id !== 'serialEvent' || item.kind !== 'choice') return item;
    const known = BUS_EVENTS[p.decodeProtocol];
    return { ...item, options: item.options.filter(({ value }) => known.includes(String(value))) };
  });
}

function menuParams(menu: LogicMenu, p: LogicParams): string[] {
  const type = p.decodeProtocol;
  switch (menu) {
    case 'inputs':
      return ['logicLevel', 'lanes'];
    case 'time':
      return ['secondsPerDiv', 'timeOffset'];
    case 'number':
      return ['numberOn', 'numberFrom', 'numberBits', 'numberFormat'];
    case 'trigger':
      return [
        'triggerType',
        ...{
          edge: ['triggerSource', 'triggerSlope'],
          pulse: ['triggerSource', 'triggerPolarity', 'triggerWhen', 'triggerTime'],
          pattern: [...INPUTS.map((id) => `${id}Pattern`), 'patternTime'],
          serial: [
            'decodeProtocol',
            'serialEvent',
            ...(readsId(p.serialEvent) ? ['serialId'] : []),
            ...(readsData(p.serialEvent) ? ['serialData'] : []),
          ],
        }[p.triggerType],
        'triggerMode',
      ];
    case 'decode':
      return [
        'decodeOn',
        'decodeProtocol',
        'decodeSource',
        hasClock(type) ? 'decodeData' : 'decodeBaud',
        'decodeFormat',
        ...(type === 'spi' ? ['spiEdge', 'spiBits'] : []),
        ...(type === 'uart' ? ['uartBits', 'uartParity'] : []),
        ...(type === 'can' || type === 'lin' ? ['decodeIdle'] : []),
      ];
  }
}
