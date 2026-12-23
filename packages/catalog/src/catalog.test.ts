import { describe, expect, test } from 'vitest';
import { catalog, commonStates, defaultParams, engineModel, kitParts, partKey } from './index.ts';

describe.each(catalog.all())('$type', (definition) => {
  test('has unique terminals on whole grid points', () => {
    const ids = definition.terminals.map((terminal) => terminal.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { at } of definition.terminals) {
      expect([at.x, at.y].every(Number.isInteger)).toBe(true);
    }
  });

  test('has defaults inside the allowed range', () => {
    for (const param of definition.params) {
      if (param.kind === 'number') {
        expect(param.default).toBeGreaterThanOrEqual(param.min);
        expect(param.default).toBeLessThanOrEqual(param.max);
        if (param.range) expect(param.min).toBeLessThanOrEqual(param.range[0]);
        if (param.range) expect(param.max).toBeGreaterThanOrEqual(param.range[1]);
        if (param.scale === 'log') expect((param.range ?? [param.default])[0]).toBeGreaterThan(0);
      }
      if (param.kind === 'choice') {
        expect(param.options.map((option) => option.value)).toContain(param.default);
      }
    }
  });

  test('matches the engine', () => {
    if (definition.simulation.kind !== 'model') return;
    const model = engineModel(definition.simulation.model);
    // The netlist lists nets in this order, so a mistake here would connect the wrong pins.
    expect(definition.terminals.map((terminal) => terminal.id)).toEqual(
      model.terminals.map((terminal) => terminal.name),
    );
    const readings = [...commonStates, ...model.states.map((state) => state.name)];
    const { lights = [], states } = definition.symbol;
    for (const light of lights) expect(readings).toContain(light.reading);
    if (states) expect(readings).toContain(states.reading);
  });

  test('refers only to its own terminals and parameters', () => {
    const terminals = definition.terminals.map((terminal) => terminal.id);
    const { conductors = [], states } = definition.symbol;
    for (const { from, to = from } of [
      ...conductors,
      ...(states?.on ?? []),
      ...(states?.off ?? []),
    ]) {
      expect(terminals).toContain(from);
      expect(terminals).toContain(to);
    }
    const params = definition.params.map((param) => param.id);
    for (const id of definition.label ?? []) expect(params).toContain(id);
    for (const control of definition.controls ?? []) {
      if (control.kind !== 'press') expect(params).toContain(control.param);
    }
  });

  test('has a truth table that fits its terminals', () => {
    const { truth, terminals } = definition;
    if (!truth) return;
    const known = terminals.map((terminal) => terminal.id);
    for (const { inputs } of truth.units) {
      expect(inputs.length).toBe(truth.inputs.length);
      expect(known).toEqual(expect.arrayContaining(inputs));
    }
    for (const { inputs, results } of truth.rows) {
      expect(inputs.length).toBe(truth.inputs.length);
      expect(results.length).toBe(truth.results.length);
      expect(inputs.every((cell) => ['H', 'L', 'X', '↑', '↓'].includes(cell))).toBe(true);
    }
  });

  test('starts every conductor at its terminal', () => {
    for (const { d, from } of definition.symbol.conductors ?? []) {
      const at = definition.terminals.find((terminal) => terminal.id === from)?.at;
      const [x, y] = (/^M(\S+) (-?[\d.]+)/.exec(d) ?? []).slice(1).map(Number);
      expect({ x, y }).toEqual(at);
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

test('the kit has only parts that exist', () => {
  const keys = catalog
    .all()
    .flatMap(({ type, presets = [] }) => [type, ...presets.map(({ id }) => partKey(type, id))]);
  expect(kitParts.filter((key) => !keys.includes(key))).toEqual([]);
});
