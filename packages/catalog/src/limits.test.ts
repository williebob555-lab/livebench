import { expect, test } from 'vitest';
import {
  catalog,
  defaultParams,
  effectiveParams,
  enforceLimits,
  faceOf,
  fullLimits,
  type LimitedPart,
  limitsOf,
} from './index.ts';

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

const models: [LimitedPart, string][] = [
  ['hantek-dso2d15', 'pocket'],
  ['hantek-dso2d15', 'twoChannel'],
  ['korad-u202', 'adapter'],
  ['korad-u202', 'adjustable'],
  ['multimeter', 'bargain'],
  ['multimeter', 'handheld'],
];

test.each(models)('%s as %s has its own limits and front panel', (type, model) => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(`No part type ${type}`);
  const limits = limitsOf(type, model);
  expect(limits.model).toBe(model);
  expect(faceOf(definition, model)).not.toBe(definition.face);

  const sockets = Object.keys(faceOf(definition, model)?.sockets ?? {});
  const terminals = definition.terminals.map((terminal) => terminal.id);
  expect(sockets.length).toBeGreaterThan(0);
  expect(terminals).toEqual(expect.arrayContaining(sockets));

  const params = effectiveParams(definition, { params: {}, model });
  expect(enforceLimits(type, params, limits)).toEqual({});
});

test('an unknown model is the best one', () => {
  expect(limitsOf('multimeter', 'gone')).toBe(fullLimits.multimeter);
});
