import { limitsOf, oscilloscope, type ParamValue } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import type { BusSymbol, ScopeMeasurements, ScopeScreen } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { advise } from './advice.ts';
import { wordings } from './bus.ts';
import { menuItems } from './menus.ts';
import { readScope, scopeRequest, triggerLevels } from './params.ts';

const limits = limitsOf('hantek-dso2d15');
const run = { stoppedAt: null, armedAt: null, forcedAt: null, testedFrom: 0 };

const scope = (params: Record<string, ParamValue>) =>
  readScope({ id: 'scope', type: oscilloscope.type, params } as unknown as Part);

const pattern = { triggerType: 'pattern', ch1Pattern: 'high', ch1LogicLevel: 2 };

const screen = (status: ScopeScreen['status'], ...ranges: [number, number][]) =>
  ({
    status,
    measurements: ranges.map(([min, max]) => ({ min, max }) as ScopeMeasurements),
    triggerRate: Number.NaN,
    symbols: [],
  }) as unknown as ScopeScreen;

test('a pattern asks for each channel that matters, in divisions', () => {
  const p = scope({ ...pattern, ch1VoltsPerDiv: 0.5, ch2Pattern: 'low', ch2LogicLevel: 1 });
  const request = scopeRequest('scope', p, limits, run, 100);
  expect(request.pattern).toEqual([
    { high: true, level: 2, voltsPerDiv: 0.5 },
    { high: false, level: 1, voltsPerDiv: p.channels.ch2.voltsPerDiv },
  ]);
  expect(request.settings.trigger).toEqual({ type: 'edge', slope: 'rising', level: 0 });
  const single = scopeRequest('scope', scope(pattern), limits, run, 100);
  expect(single.pattern?.[1]).toBeNull();
  expect(scopeRequest('scope', scope({}), limits, run, 100).pattern).toBeUndefined();
});

test('the levels are those the trigger uses', () => {
  const ids = (params: Record<string, ParamValue>) =>
    triggerLevels(scope(params)).map(({ id }) => id);
  expect(ids({})).toEqual(['triggerLevel']);
  expect(ids({ triggerType: 'runt' })).toEqual(['triggerLevel', 'triggerLowerLevel']);
  expect(ids(pattern)).toEqual(['ch1LogicLevel']);
  expect(ids({ triggerType: 'pattern' })).toEqual([]);
  expect(menuItems('trigger', scope(pattern), limits).map(({ id }) => id)).toEqual([
    'triggerType',
    'ch1Pattern',
    'ch1LogicLevel',
    'ch2Pattern',
    'triggerMode',
    'holdoff',
  ]);
});

test('says why a pattern does not come', () => {
  const nothing = advise(
    scope({ triggerType: 'pattern' }),
    limits,
    run,
    screen('free', [0, 1], [0, 1]),
  );
  expect(nothing.text).toContain('nothing to wait for');
  const tooLow = advise(scope(pattern), limits, run, screen('free', [-1, 1]));
  expect(tooLow.fix?.changes).toEqual({ ch1LogicLevel: 0 });
  const caught = advise(scope(pattern), limits, run, screen('triggered', [-3, 3]));
  expect(caught).toMatchObject({ tone: 'fine' });
  expect(caught.text).toContain('CH1 is above 2');
});

test('each protocol asks the core for what it needs', () => {
  const settings = (params: Record<string, ParamValue>) =>
    scopeRequest('scope', scope({ triggerType: 'serial', ...params }), limits, run, 100).settings;
  const uart = settings({ serialData: 97 });
  expect(uart.bus).toMatchObject({
    protocol: { type: 'uart', baud: 9600, bits: 8, parity: 'none' },
    lines: [{ channel: 0 }, null],
  });
  expect(uart.trigger).toMatchObject({
    type: 'bus',
    wanted: { kind: 'data', value: { value: 97 } },
  });
  // The clock is on channel 2, so the data is on channel 1. The address leaves out the last bit.
  const i2c = settings({
    decodeProtocol: 'i2c',
    decodeSource: 'ch2',
    serialEvent: 'address',
    serialId: 0x48,
  });
  expect(i2c.bus?.lines).toMatchObject([{ channel: 1 }, { channel: 0 }]);
  expect(i2c.trigger).toMatchObject({
    wanted: { kind: 'address', value: { value: 0x90, mask: 0xfe } },
  });
  expect(settings({ triggerType: 'edge' }).bus).toBeNull();
  expect(settings({ triggerType: 'edge', decodeOn: true }).bus).not.toBeNull();
});

test('the trigger lets go of what another protocol does not have', () => {
  const p = scope({ triggerType: 'serial', serialEvent: 'restart', decodeProtocol: 'spi' });
  expect(p.serialEvent).toBe('data');
  const event = menuItems('trigger', p, limits).find(({ id }) => id === 'serialEvent');
  expect(event?.kind === 'choice' && event.options.map(({ value }) => value)).toEqual(['data']);
});

test('writes values in the chosen way', () => {
  const byte = (value: number, rest: Partial<BusSymbol> = {}): BusSymbol => ({
    kind: 'data',
    from: 0,
    to: 1,
    value,
    bits: 8,
    fault: null,
    remote: false,
    ...rest,
  });
  expect(wordings(byte(0x0a), 'hex')).toEqual(['0A']);
  expect(wordings(byte(0x61), 'text')).toEqual(['a']);
  expect(wordings(byte(0x0a), 'text')).toEqual(['0A']);
  expect(wordings(byte(200), 'decimal')).toEqual(['200']);
  expect(wordings(byte(0x91, { kind: 'address' }), 'hex')[0]).toBe('Address 48 read');
});

test('says why a bus cannot be read', () => {
  const p = scope({ decodeOn: true, ch1LogicLevel: 4 });
  expect(advise(p, limits, run, screen('triggered', [0, 3.3])).fix?.changes).toEqual({
    ch1LogicLevel: 1.66,
  });
  const broken = { kind: 'data', fault: 'framing' } as BusSymbol;
  const wrong = { ...screen('triggered', [0, 3.3]), symbols: [broken, broken] };
  expect(advise(scope({ decodeOn: true }), limits, run, wrong).text).toContain('baud rate');
});

test('does not take the noise of a simple scope for a signal', () => {
  const pocket = limitsOf('hantek-dso2d15', 'pocket');
  const span = 3 * pocket.noise;
  const about = (l: typeof limits) =>
    advise(scope({ ch1Probe: '1', ch1ProbeSwitch: '1' }), l, run, {
      ...screen('triggered', [-span, span]),
      triggerRate: 1e9,
    }).text;
  expect(about(pocket)).toContain('own noise');
  expect(about(limits)).toContain('false shape');
});
