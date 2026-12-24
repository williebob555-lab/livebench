import { catalog, type PartDefinition } from '@livebench/catalog';
import { addPart, compileNetlist, createDocument, DocumentStore } from '@livebench/document';
import { type BenchContext, type LiveCircuit, References } from '@livebench/module';
import type { Frame } from '@livebench/protocol';
import { Observable } from '@livebench/ui';
import { expect, test, vi } from 'vitest';
import { CircuitReferences } from './references.ts';

/** A resistor R1 between two nets of its own, whose voltages the test sets. */
function bench() {
  const store = new DocumentStore(createDocument('Test'));
  store.edit('Build', (draft) => {
    const resistor = catalog.get('resistor') as PartDefinition;
    addPart(draft, resistor, { x: 0, y: 0 }, { id: 'r', params: { resistance: 1000 } });
  });
  const document = store.get();
  const compiled = compileNetlist(document, catalog);
  const live: LiveCircuit = { document, compiled, readings: [['current.0', 'current.1', 'power']] };
  const references = new References();
  const frame = new Observable<Frame | null>(null);
  const circuit = new Observable<DocumentStore | null>(store);
  const context = {
    circuit,
    circuitError: new Observable(null),
    core: { frame },
    live: new Observable(live),
    references,
  } as unknown as BenchContext;
  const stop = new CircuitReferences(context).start();
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const nets = ['a', 'b'].map((end) => compiled.terminalNets.get(`r/${end}`) as number);
  /** Means and RMS values at both ends, and the current into the first. */
  const show = (means: number[], rms = means.map(Math.abs), current = 0.002) => {
    now += 1000;
    const [netMeans, netRms] = [means, rms].map((values) => {
      const all = new Float32Array(compiled.netCount);
      nets.forEach((net, index) => {
        all[net] = values[index] ?? 0;
      });
      return all;
    });
    const devices = new Float32Array([current, -current, 0.004]);
    frame.set({
      netVoltages: netMeans,
      netMeans,
      netRms,
      deviceReadings: devices,
      deviceMeans: devices,
      deviceRms: devices.map(Math.abs),
    } as unknown as Frame);
  };
  return { store, circuit, references, show, stop };
}

test('measures between the ends of a part, whichever way round it is', () => {
  const { references, show } = bench();
  show([1, 3], undefined, -0.002);
  expect(references.read('R1.V')).toMatchObject({ kind: 'measured', value: 2, unit: 'V' });
  expect(references.read('R1.I')).toMatchObject({ value: 0.002, unit: 'A' });
  expect(references.read('R1.b.V')).toMatchObject({ value: 3 });
  expect(references.read('R1.a.I')).toMatchObject({ value: -0.002 });
  expect(references.read('R1.P')).toMatchObject({ value: 0.004, unit: 'W' });
  expect(references.read('R1.R')).toMatchObject({ kind: 'setting', value: 1000, unit: 'Ω' });
});

test('tells about a change of what was read, and only then', () => {
  const { store, references, show } = bench();
  show([5, 0]);
  references.read('R1.V');
  const version = references.version.get();
  show([5.001, 0]);
  expect(references.version.get()).toBe(version);
  show([7, 0]);
  expect(references.version.get()).toBe(version + 1);
  expect(references.read('R1.V')).toMatchObject({ value: 7 });
  expect(references.read('R1.R')).toMatchObject({ value: 1000 });
  store.edit('Set', (draft) => {
    if (draft.parts.r) draft.parts.r.params.resistance = 50;
  });
  expect(references.version.get()).toBe(version + 2);
  expect(references.read('R1.R')).toMatchObject({ value: 50 });
});

test('gives an RMS voltage only where it follows from both ends', () => {
  const { references, show } = bench();
  // A swing of 3 V around 5 V, against a steady 1 V.
  show([5, 1], [Math.sqrt(34), 1]);
  expect(references.read('R1.Vrms')).toMatchObject({ value: 5 });
  show([0, 0], [1, 1]);
  expect(references.read('R1.Vrms')).toHaveProperty('problem');
});

test('says what is missing, and leaves plain text alone', () => {
  const { circuit, references } = bench();
  expect(references.read('R1.V')).toHaveProperty('problem');
  expect(references.read('R1.gain')).toHaveProperty('problem');
  expect(references.read('R7.V')).toEqual({ problem: 'There is no R7 in “Test”.' });
  expect(references.read('fig.a')).toBeNull();
  circuit.set(null);
  expect(references.read('R1.R')).toHaveProperty('problem');
});
