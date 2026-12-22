import { expect, test } from 'vitest';
import { catalog, defaultParams, enforceLimits, fullLimits, type LimitedPart } from './index.ts';

const defaults = (type: LimitedPart) => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No part type ${type}`);
  return defaultParams(definition);
};

test.each(Object.keys(fullLimits) as LimitedPart[])('%s starts within its own limits', (type) => {
  expect(enforceLimits(type, defaults(type), fullLimits[type])).toEqual({});
});

test('a one-channel scope lets go of everything it does not have', () => {
  const limits = {
    ...fullLimits['hantek-dso2d15'],
    channels: 1 as const,
    triggerTypes: ['edge'],
    measurements: 1,
    spectrum: false,
    generator: null,
  };
  const params = {
    ...defaults('hantek-dso2d15'),
    ch2On: true,
    triggerSource: 'ch2',
    triggerType: 'runt',
    math: 'fft',
    generatorOn: true,
  };
  expect(enforceLimits('hantek-dso2d15', params, limits)).toEqual({
    ch2On: false,
    triggerSource: 'ch1',
    triggerType: 'edge',
    measure2: 'off',
    math: 'off',
    generatorOn: false,
  });
});

test('a fixed supply holds its one voltage', () => {
  const limits = {
    ...fullLimits['korad-u202'],
    minVoltage: 9,
    maxVoltage: 9,
    minCurrentLimit: 0.5,
    maxCurrent: 0.5,
  };
  expect(enforceLimits('korad-u202', defaults('korad-u202'), limits)).toEqual({
    voltage: 9,
    currentLimit: 0.5,
  });
});
