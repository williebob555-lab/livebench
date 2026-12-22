import { describe, expect, test } from 'vitest';
import { catalog, defaultParams } from './index.ts';

describe.each(catalog.all())('$type', (definition) => {
  test('has unique terminals on whole grid points', () => {
    const ids = definition.terminals.map((terminal) => terminal.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { at } of definition.terminals) {
      expect([at.x, at.y].every(Number.isInteger)).toBe(true);
    }
  });

  test('has defaults inside the allowed range', () => {
    const defaults = defaultParams(definition);
    for (const param of definition.params) {
      if (param.kind === 'number') {
        expect(defaults[param.id]).toBeGreaterThanOrEqual(param.min);
        expect(defaults[param.id]).toBeLessThanOrEqual(param.max);
        if (param.scale === 'log') expect(param.min).toBeGreaterThan(0);
      }
      if (param.kind === 'choice') {
        expect(param.options.map((option) => option.value)).toContain(param.default);
      }
    }
  });

  test('connects its devices to its own terminals', () => {
    const { simulation, terminals } = definition;
    if (simulation.kind !== 'devices') return;
    const known = terminals.map((terminal) => terminal.id);
    const devices = simulation.devices(defaultParams(definition));
    expect(new Set(devices.map((device) => device.id)).size).toBe(devices.length);
    const used = devices.flatMap((device) => device.terminals);
    expect(known).toEqual(expect.arrayContaining([...used, ...simulation.earthed]));
    for (const value of devices.flatMap((device) => Object.values(device.params))) {
      expect(value).not.toBeNaN();
    }
  });
});
