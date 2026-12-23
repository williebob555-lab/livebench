import { catalog } from '@livebench/catalog';
import { type CircuitDocument, compileNetlist } from '@livebench/document';
import type { LiveCircuit } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { expect, test } from 'vitest';
import { LiveReadings } from './readings.ts';

test('a frame of the circuit before an edit is told apart', () => {
  const resistor = (id: string) => ({
    id,
    type: 'resistor',
    name: id,
    at: { x: 0, y: 0 },
    rotation: 0 as const,
    mirrored: false,
    params: {},
  });
  const circuit = (...ids: string[]): LiveCircuit => {
    const parts = Object.fromEntries(ids.map((id) => [id, resistor(id)]));
    const document: CircuitDocument = {
      format: 'livebench',
      version: 1,
      id: 'c',
      title: 'C',
      parts,
      junctions: {},
      wires: {},
      notes: {},
    };
    const compiled = compileNetlist(document, catalog);
    return { document, compiled, readings: ids.map(() => ['current.0', 'current.1', 'power']) };
  };
  const frameOf = (live: LiveCircuit) =>
    ({
      netVoltages: new Float32Array(live.compiled.netCount),
      deviceReadings: new Float32Array(live.readings.flat().length),
    }) as unknown as Frame;

  const before = circuit('R1');
  const after = circuit('R1', 'R2');
  const readings = new LiveReadings(after, catalog);
  expect(readings.fits(frameOf(after))).toBe(true);
  expect(readings.fits(frameOf(before))).toBe(false);
  // Extra nets alone do not make a frame fit.
  const sameNets = { ...frameOf(after), deviceReadings: frameOf(before).deviceReadings };
  expect(readings.fits(sameNets as Frame)).toBe(false);
});
