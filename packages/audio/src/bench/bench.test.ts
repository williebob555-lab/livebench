import { catalog } from '@livebench/catalog';
import {
  addPart,
  addWire,
  type CircuitDocument,
  createDocument,
  previewEdit,
  type Recipe,
  removeItems,
} from '@livebench/document';
import type { AudioStatus, CircuitStatus } from '@livebench/protocol';
import { describe, expect, it } from 'vitest';
import { destroyedBetween, heardBetween } from './moments.ts';
import { microphoneHears } from './player.ts';
import { MOMENTS, render, VERSIONS } from './recipes.ts';
import { loudness, randomFrom, SAMPLE_RATE } from './synth.ts';

const add = (draft: CircuitDocument, type: string, id: string, x = 0) => {
  const definition = catalog.get(type);
  if (!definition) throw new Error(type);
  return addPart(draft, definition, { x, y: 0 }, { id });
};

const bench = previewEdit(createDocument('Test'), (draft) => {
  add(draft, 'resistor', 'R1');
  add(draft, 'resistor', 'R2', 20);
  add(draft, 'switch', 'S1', 40);
  add(draft, 'push-button', 'B1', 60);
  add(draft, 'multimeter', 'M1', 80);
});
const wired = previewEdit(bench, (draft) => {
  addWire(draft, { part: 'R1', terminal: 'b' }, { part: 'R2', terminal: 'a' });
});
const edit = (document: CircuitDocument, recipe: Recipe) =>
  heardBetween(document, previewEdit(document, recipe), catalog);
const light = { moment: 'place', detail: { weight: 'light' } };

describe('what is heard on the bench', () => {
  it('hears parts being put down by their weight, and what they join', () => {
    expect(edit(bench, (draft) => void add(draft, 'capacitor', 'C1', 100))).toEqual([light]);
    expect(edit(bench, (draft) => void add(draft, 'breadboard', 'BB1', 200))).toEqual([
      { moment: 'place', detail: { weight: 'heavy' } },
    ]);
    const joined = edit(bench, (draft) => {
      add(draft, 'capacitor', 'C1', 100);
      addWire(draft, { part: 'R1', terminal: 'b' }, { part: 'C1', terminal: 'a' });
    });
    expect(joined).toEqual([light, { moment: 'connect' }]);
  });

  it('hears a move, but not a nudge', () => {
    const move = (by: number) =>
      edit(wired, (draft) => {
        const part = draft.parts.R1;
        if (part) part.at.x += by;
      });
    expect(move(5)).toEqual([light]);
    expect(move(1)).toEqual([]);
  });

  it('hears wires and parts go', () => {
    const wire = Object.keys(wired.wires);
    expect(edit(wired, (draft) => removeItems(draft, new Set(wire)))).toEqual([
      { moment: 'disconnect' },
    ]);
    expect(edit(wired, (draft) => removeItems(draft, new Set(['R1'])))).toEqual([
      { moment: 'remove' },
    ]);
  });

  it('hears a new branch as one connection', () => {
    const branch = edit(wired, (draft) => {
      const [wire] = Object.values(draft.wires);
      if (!wire) return;
      draft.junctions.J1 = { id: 'J1', at: { x: 10, y: 0 } };
      const { to } = wire;
      wire.to = { junction: 'J1' };
      addWire(draft, { junction: 'J1' }, to);
      addWire(draft, { junction: 'J1' }, { part: 'S1', terminal: 'a' });
    });
    expect(branch).toEqual([{ moment: 'connect' }]);
  });

  it('hears probes touch and let go', () => {
    const lead = (on: boolean) => (draft: CircuitDocument) => {
      const meter = draft.parts.M1;
      if (!meter) return;
      const target = { part: 'R1', terminal: 'a' };
      meter.leads = { red: { at: { x: 0, y: 0 }, ...(on ? { on: target } : {}) } };
    };
    expect(edit(bench, lead(true))).toEqual([{ moment: 'connect' }]);
    expect(edit(bench, lead(false))).toEqual([]);
    expect(edit(previewEdit(bench, lead(true)), lead(false))).toEqual([{ moment: 'disconnect' }]);
  });

  it('hears which way a switch and a button go', () => {
    const set = (part: string, param: string, value: boolean) => (draft: CircuitDocument) => {
      const target = draft.parts[part];
      if (target) target.params[param] = value;
    };
    const closed = previewEdit(bench, set('S1', 'closed', true));
    expect(heardBetween(bench, closed, catalog)).toEqual([
      { moment: 'switch', detail: { way: 'on' } },
    ]);
    expect(heardBetween(closed, bench, catalog)).toEqual([
      { moment: 'switch', detail: { way: 'off' } },
    ]);
    expect(edit(bench, set('B1', 'pressed', true))).toEqual([
      { moment: 'button', detail: { way: 'on' } },
    ]);
  });

  it('stays silent for values, names and notes', () => {
    const silent = edit(bench, (draft) => {
      const part = draft.parts.R1;
      if (part) part.params.resistance = 470;
      draft.title = 'Other';
      draft.notes.N1 = { id: 'N1', at: { x: 0, y: 0 }, text: 'Hello' };
    });
    expect(silent).toEqual([]);
  });

  it('hears parts being destroyed, each kind once, but not those of an opened circuit', () => {
    const status = (...devices: string[]) =>
      ({ failures: devices.map((device) => ({ device, time: 1 })) }) as CircuitStatus;
    const types: Record<string, string> = { a: 'resistor', b: 'diode', c: 'fuse' };
    const typeOf = (device: string) => types[device];
    expect(destroyedBetween(status('a'), status('a', 'b', 'c'), typeOf)).toEqual([
      { moment: 'burnt' },
      { moment: 'blown' },
    ]);
    expect(destroyedBetween(status(), status('a', 'b'), typeOf)).toEqual([{ moment: 'burnt' }]);
    expect(destroyedBetween(null, status('a'), typeOf)).toEqual([]);
  });

  it('is silent while a microphone can hear the speakers', () => {
    const status = (input: string, kind: string) =>
      ({
        input: { state: input },
        output: { device: null },
        devices: { outputs: [{ kind, isDefault: true }], inputs: [] },
      }) as unknown as AudioStatus;
    expect(microphoneHears(status('running', 'speakers'))).toBe(true);
    expect(microphoneHears(status('running', 'headphones'))).toBe(false);
    expect(microphoneHears(status('off', 'speakers'))).toBe(false);
  });
});

describe('the sounds', () => {
  const sounds = MOMENTS.flatMap((moment) =>
    VERSIONS.map((version) => ({ moment, version, name: `${moment}, ${version}` })),
  );

  it.each(sounds)('$name is clean and starts and ends silently', ({ moment, version }) => {
    const samples = render(moment, version, randomFrom(1));
    const peak = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(0.71);
    expect(Math.abs(samples[0] ?? 1)).toBeLessThan(0.1);
    expect(Math.abs(samples.at(-1) ?? 1)).toBe(0);
    expect(samples.length).toBeLessThan(1.5 * SAMPLE_RATE);
  });

  it.each(MOMENTS)('%s is about as loud in every version', (moment) => {
    const levels = VERSIONS.map((version) => loudness(render(moment, version, randomFrom(1))));
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(3);
  });

  it('is different every time, but the same for the same seed', () => {
    const place = (seed: number) => render('place', 'real', randomFrom(seed));
    expect(place(1)).toEqual(place(1));
    expect(place(1)).not.toEqual(place(2));
  });
});
