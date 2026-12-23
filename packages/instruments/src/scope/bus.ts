import type { ParamValue } from '@livebench/catalog';
import type {
  BusProtocol,
  BusSettings,
  BusSymbol,
  BusWanted,
  SymbolKind,
} from '@livebench/protocol';
import { CHANNELS, type ChannelKey, channelIndex, type ScopeParams } from './params.ts';

export type BusType = BusProtocol['type'];

/** What a serial line speaks and which part of it is wanted. The parameters of `serialParams`. */
export interface BusParams {
  /** One of `BUS_EVENTS` for the protocol. */
  serialEvent: string;
  serialId: number;
  serialData: number;
  decodeOn: boolean;
  decodeProtocol: BusType;
  decodeBaud: number;
  uartBits: string;
  uartParity: 'none' | 'odd' | 'even';
  spiBits: string;
  spiEdge: 'rising' | 'falling';
  decodeIdle: 'high' | 'low';
  decodeFormat: DataFormat;
}

/** Another protocol may not know what the trigger was waiting for. */
export function withKnownEvent(values: Record<string, ParamValue>): Record<string, ParamValue> {
  const events = BUS_EVENTS[values.decodeProtocol as BusType];
  if (events.includes(String(values.serialEvent))) return values;
  return { ...values, serialEvent: events[0] ?? 'data' };
}

/** What the serial trigger can wait for in each protocol. The first is the fallback. */
export const BUS_EVENTS: Record<BusType, string[]> = {
  uart: ['data', 'start', 'parityError', 'frameError'],
  i2c: ['address', 'start', 'restart', 'stop', 'data', 'idAndData', 'noAcknowledge'],
  spi: ['data'],
  can: ['id', 'start', 'remoteId', 'idAndData', 'noAcknowledge', 'error'],
  lin: ['id', 'break', 'sync', 'data', 'idAndData'],
};

export const readsData = (event: string): boolean => event === 'data' || event === 'idAndData';
export const readsId = (event: string): boolean =>
  ['address', 'id', 'remoteId', 'idAndData'].includes(event);

/** I²C and SPI have a clock line besides the data line. */
export const hasClock = (type: BusType): boolean => type === 'i2c' || type === 'spi';

/** The channels a bus is on. With a clock, that comes first. */
export function busChannels(p: ScopeParams): ChannelKey[] {
  const other = CHANNELS.filter((key) => key !== p.decodeSource);
  return hasClock(p.decodeProtocol) ? [p.decodeSource, ...other] : [p.decodeSource];
}

export const usesBus = (p: BusParams & { triggerType: string }): boolean =>
  p.decodeOn || p.triggerType === 'serial';

export function protocol(p: BusParams): BusProtocol {
  const [baud, idleHigh] = [p.decodeBaud, p.decodeIdle === 'high'];
  switch (p.decodeProtocol) {
    case 'uart':
      return { type: 'uart', baud, bits: Number(p.uartBits), parity: p.uartParity };
    case 'i2c':
      return { type: 'i2c' };
    case 'spi':
      return { type: 'spi', rising: p.spiEdge === 'rising', bits: Number(p.spiBits) };
    case 'can':
    case 'lin':
      return { type: p.decodeProtocol, baud, idleHigh };
  }
}

export function busSettings(p: ScopeParams): BusSettings {
  const [first, second] = busChannels(p).map((key) => {
    const { logicLevel, voltsPerDiv } = p.channels[key];
    return { channel: channelIndex(key), level: logicLevel, hysteresis: 0.2 * voltsPerDiv };
  });
  return { protocol: protocol(p), lines: [first ?? null, second ?? null] };
}

export function wanted(p: BusParams): BusWanted {
  const event = p.serialEvent;
  const i2c = p.decodeProtocol === 'i2c';
  // The lowest bit of an I²C address byte says who talks, and is no part of the address.
  const id = i2c
    ? { value: Math.round(p.serialId) * 2, mask: 0xfe }
    : { value: Math.round(p.serialId), mask: 0xffffffff };
  const value = { value: Math.round(p.serialData), mask: 0xffffffff };
  switch (event) {
    case 'data':
      return { kind: 'data', value };
    case 'idAndData':
      return { kind: 'data', value, id };
    case 'address':
      return { kind: 'address', value: id };
    case 'id':
      return { kind: 'id', value: id, remote: false };
    case 'remoteId':
      return { kind: 'id', value: id, remote: true };
    case 'parityError':
      return { fault: 'parity' };
    case 'frameError':
      return { fault: 'framing' };
    case 'noAcknowledge':
      return { fault: 'noAcknowledge' };
    case 'error':
      return { anyFault: true };
    default:
      return { kind: event as SymbolKind };
  }
}

export type DataFormat = 'hex' | 'decimal' | 'text';

/** What a decoded symbol says, from the longest wording to the shortest. */
export function wordings(symbol: BusSymbol, format: DataFormat): string[] {
  const { kind, value, bits, fault, remote } = symbol;
  const hex = value
    .toString(16)
    .toUpperCase()
    .padStart(Math.ceil(bits / 4), '0');
  switch (kind) {
    case 'data':
      return [
        fault === 'noAcknowledge' ? `${dataText(symbol, format)} NAK` : null,
        dataText(symbol, format),
      ].filter((text) => text !== null);
    case 'address': {
      const address = (value >> 1).toString(16).toUpperCase().padStart(2, '0');
      const direction = value & 1 ? 'read' : 'write';
      const heard = fault ? ' NAK' : '';
      return [
        `Address ${address} ${direction}${heard}`,
        `${address} ${direction[0]?.toUpperCase()}`,
        address,
      ];
    }
    case 'id':
      return [`${remote ? 'Asks for' : 'ID'} ${hex}`, hex];
    case 'length':
      return [`Length ${value}`, `${value}`];
    case 'checksum':
      return [`${fault ? 'Wrong checksum' : 'Checksum'} ${hex}`, 'CRC', 'C'];
    case 'acknowledge':
      return fault ? ['Not heard', 'NAK'] : ['Heard', 'ACK', 'A'];
    case 'error':
      return ['Error', '!'];
    default:
      return [NAMES[kind], NAMES[kind].slice(0, 1)];
  }
}

const NAMES = { start: 'Start', restart: 'Restart', stop: 'Stop', break: 'Break', sync: 'Sync' };

function dataText({ value, bits }: BusSymbol, format: DataFormat): string {
  if (format === 'decimal') return String(value);
  // Letters can only be told from the first 128 numbers; the first 32 of those have no shape.
  if (format === 'text' && bits <= 8 && value > 32 && value < 127)
    return String.fromCharCode(value);
  if (format === 'text' && value === 32) return '␣';
  return value
    .toString(16)
    .toUpperCase()
    .padStart(Math.ceil(bits / 4), '0');
}
