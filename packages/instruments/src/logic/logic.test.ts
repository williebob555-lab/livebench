import { logicAnalyzer, type ParamValue } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import type { ScopeMeasurements, ScopeScreen } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { RUNNING } from '../shared/run-state.ts';
import { adviseLogic } from './advice.ts';
import { autoset } from './autoset.ts';
import {
  CHANGES,
  HIGH,
  LOW,
  numberRuns,
  pulseAt,
  screenLevels,
  toLevels,
  UNKNOWN,
} from './levels.ts';
import { menuItems } from './menus.ts';
import { logicRequest, readLogic, shownInputs } from './params.ts';
import { numberText } from './timing-view.tsx';

/** An analyzer whose leads are clipped to something. */
const analyzer = (params: Record<string, ParamValue>, ...clips: string[]) =>
  readLogic({
    id: 'la',
    type: logicAnalyzer.type,
    params,
    leads: Object.fromEntries(clips.map((id) => [id, { on: { junction: id } }])),
  } as unknown as Part);

const signal = (min: number, max: number, period = Number.NaN) =>
  ({ min, max, mean: (min + max) / 2, period, frequency: 1 / period }) as ScopeMeasurements;

const screen = (status: ScopeScreen['status'], measurements: (ScopeMeasurements | null)[]) =>
  ({ status, measurements, symbols: [] }) as unknown as ScopeScreen;

test('voltages become high, low, or a change', () => {
  const none = Number.NaN;
  const ranges = new Float32Array([0, 0.2, 0.2, 5, 4.9, 5, 5, 5, none, none]);
  expect([...toLevels(ranges, 1.5)]).toEqual([LOW, CHANGES, HIGH, HIGH, UNKNOWN]);
});

test('a drawing in progress covers the one before it', () => {
  const none = Number.NaN;
  const sweep = (complete: boolean, ...values: number[]) => ({
    complete,
    channels: [new Float32Array(values.flatMap((v) => [v, v]))],
  });
  const both = { sweeps: [sweep(false, 5, none, none, none), sweep(true, 0, 0, 0, 5)] };
  const levels = screenLevels(both as unknown as ScopeScreen, 1.5);
  // With a gap between them.
  expect([...(levels[0] ?? [])]).toEqual([HIGH, UNKNOWN, LOW, HIGH]);
  const finished = screenLevels(both as unknown as ScopeScreen, 1.5, true);
  expect([...(finished[0] ?? [])]).toEqual([LOW, LOW, LOW, HIGH]);
});

test('inputs read as a number start with the lowest bit', () => {
  const bits = [Uint8Array.of(1, 1, 2, 0, 0), Uint8Array.of(0, 0, 2, 1, 1)];
  expect(numberRuns(bits)).toEqual([
    { from: 0, to: 2, value: 1 },
    { from: 3, to: 5, value: 2 },
  ]);
  // The same number again after a change is not the same stay.
  expect(numberRuns([Uint8Array.of(1, 2, 1)])).toHaveLength(2);
  expect(numberRuns([Uint8Array.of(3, 3)])).toEqual([]);
  expect(numberText(13, 4, 'decimal')).toBe('13');
  expect(numberText(13, 8, 'hex')).toBe('0D');
  expect(numberText(5, 4, 'binary')).toBe('0101');
});

test('a pulse is measured only if both of its ends are visible', () => {
  const levels = Uint8Array.of(0, 0, 2, 1, 1, 1, 2, 0, 0, 0, 2, 1);
  expect(pulseAt(levels, 4)).toEqual({ high: true, from: 2.5, to: 6.5, next: 10.5 });
  expect(pulseAt(levels, 8)).toEqual({ high: false, from: 6.5, to: 10.5, next: null });
  expect(pulseAt(levels, 0)).toBeNull();
  expect(pulseAt(levels, 2)).toBeNull();
});

test('only inputs in use take room, and only they are read', () => {
  const p = analyzer({}, 'd1', 'd3', 'ground');
  expect(shownInputs(p)).toEqual(['d1', 'd3']);
  const request = logicRequest('la', p, RUNNING, 100);
  expect(request.inputs.map(Boolean)).toEqual([0, 1, 0, 1, 0, 0, 0, 0].map(Boolean));
  expect(shownInputs(analyzer({ lanes: 'all' }, 'd1'))).toHaveLength(8);
  expect(shownInputs(analyzer({}))).toHaveLength(8);
});

test('a pattern has to last', () => {
  const p = analyzer({ triggerType: 'pattern', d0Pattern: 'high', d2Pattern: 'low' });
  const { pattern, settings } = logicRequest('la', p, RUNNING, 100);
  expect(pattern?.slice(0, 3)).toEqual([
    { high: true, level: 1.5, voltsPerDiv: 1 },
    null,
    { high: false, level: 1.5, voltsPerDiv: 1 },
  ]);
  expect(settings.trigger).toEqual({ type: 'held', level: 0, time: 1e-6 });
});

test('a serial line with a clock has two inputs', () => {
  const lines = (params: Record<string, ParamValue>) =>
    logicRequest('la', analyzer({ decodeOn: true, ...params }), RUNNING, 100).settings.bus?.lines;
  expect(lines({ decodeSource: 'd4' })).toEqual([
    { channel: 4, level: 1.5, hysteresis: 0.1 },
    null,
  ]);
  const clocked = lines({ decodeProtocol: 'i2c', decodeSource: 'd6', decodeData: 'd2' });
  expect(clocked?.map((line) => line?.channel)).toEqual([6, 2]);
  const ids = menuItems('decode', analyzer({ decodeProtocol: 'i2c' })).map(({ id }) => id);
  expect(ids).toContain('decodeData');
  expect(ids).not.toContain('decodeBaud');
});

test('auto set finds a level that suits every input, and shows the slowest', () => {
  const changes = autoset([signal(0, 5, 1e-3), signal(0, 3.3, 4e-3), signal(5, 5), null]);
  expect(changes?.logicLevel).toBeCloseTo(1.65, 1);
  expect(changes?.triggerSource).toBe('d1');
  expect(changes?.secondsPerDiv).toBe(1e-3);
  expect(autoset([signal(5, 5), null])).toBeNull();
});

test('advice names what is missing or misread', () => {
  const live = screen('triggered', [signal(0, 5), signal(0, 5)]);
  const text = (p: ReturnType<typeof analyzer>, s = live) => adviseLogic(p, s)?.text;
  expect(text(analyzer({}, 'd0'))).toMatch(/ground lead/);
  expect(text(analyzer({ triggerSource: 'd5' }, 'd0', 'ground'))).toMatch(/needs D5/);
  expect(text(analyzer({ numberOn: true }, 'd0', 'd1', 'ground'))).toMatch(/D2 and D3/);
  expect(text(analyzer({}, 'd0', 'ground'))).toBeUndefined();

  const weak = adviseLogic(
    analyzer({ logicLevel: 4 }, 'd0', 'ground'),
    screen('free', [signal(0, 3)]),
  );
  expect(weak?.text).toMatch(/always counts as low/);
  expect(weak?.fix?.changes).toEqual({ logicLevel: 1.5 });

  const steady = screen('free', [signal(5, 5), signal(0, 5)]);
  const other = adviseLogic(analyzer({}, 'd0', 'd1', 'ground'), steady);
  expect(other?.fix?.changes).toEqual({ triggerSource: 'd1' });
});
