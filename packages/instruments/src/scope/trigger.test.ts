import { limitsOf, oscilloscope, type ParamValue } from '@livebench/catalog';
import type { Part } from '@livebench/document';
import type { ScopeMeasurements, ScopeScreen } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { advise } from './advice.ts';
import { menuItems } from './menus.ts';
import { readScope, scopeRequest, triggerLevels } from './params.ts';

const limits = limitsOf('hantek-dso2d15');
const run = { stoppedAt: null, armedAt: null, forcedAt: null };

const scope = (params: Record<string, ParamValue>) =>
  readScope({ id: 'scope', type: oscilloscope.type, params } as unknown as Part);

const pattern = { triggerType: 'pattern', ch1Pattern: 'high', ch1PatternLevel: 2 };

const screen = (status: ScopeScreen['status'], ...ranges: [number, number][]) =>
  ({
    status,
    measurements: ranges.map(([min, max]) => ({ min, max }) as ScopeMeasurements),
    triggerRate: Number.NaN,
  }) as unknown as ScopeScreen;

test('a pattern asks for each channel that matters, in divisions', () => {
  const p = scope({ ...pattern, ch1VoltsPerDiv: 0.5, ch2Pattern: 'low', ch2PatternLevel: 1 });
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
  expect(ids(pattern)).toEqual(['ch1PatternLevel']);
  expect(ids({ triggerType: 'pattern' })).toEqual([]);
  expect(menuItems('trigger', scope(pattern), limits).map(({ id }) => id)).toEqual([
    'triggerType',
    'ch1Pattern',
    'ch1PatternLevel',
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
  expect(tooLow.fix?.changes).toEqual({ ch1PatternLevel: 0 });
  const caught = advise(scope(pattern), limits, run, screen('triggered', [-3, 3]));
  expect(caught).toMatchObject({ tone: 'fine' });
  expect(caught.text).toContain('CH1 is above 2');
});
