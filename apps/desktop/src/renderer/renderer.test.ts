import { catalog } from '@livebench/catalog';
import { addPart, createDocument } from '@livebench/document';
import {
  type BenchContext,
  type CommandContribution,
  Controls,
  SettingsStore,
} from '@livebench/module';
import type { Netlist } from '@livebench/protocol';
import { describe, expect, test } from 'vitest';
import { changedParams, withNames } from './circuit-sync.ts';
import { CommandRegistry } from './commands/registry.ts';
import { editsText } from './commands/shortcuts.ts';
import { formatTime, tickSpacing } from './shell/timeline-scale.ts';

describe('shortcuts', () => {
  test('leave text fields the keys they need', () => {
    for (const shortcut of ['Mod+C', 'Mod+V', 'Mod+A', 'Mod+Z', 'Mod+Shift+Z']) {
      expect(editsText(shortcut)).toBe(true);
    }
    expect(editsText('Mod+S')).toBe(false);
  });
});

describe('command search', () => {
  const command = (id: string, title: string, description: string, keywords: string[] = []) =>
    ({ id, title, description, keywords, run: () => {} }) satisfies CommandContribution;
  const controls = new Controls(new SettingsStore({}, () => {}), []);
  const commands = [
    command('a', 'Run backwards', 'Plays back what happened.', ['rewind']),
    command('b', 'Save', 'Writes the circuit to its file.'),
    command('c', 'Save as…', 'Writes the circuit to a new file.'),
  ];
  const registry = new CommandRegistry({} as BenchContext, commands, controls);
  const ids = (query: string) => registry.search(query).map(({ id }) => id);

  test('finds by title, related word and description, best first', () => {
    expect(ids('save')).toEqual(['b', 'c']);
    expect(ids('rewind')).toEqual(['a']);
    expect(ids('new file')).toEqual(['c']);
    expect(ids('')).toEqual(['a', 'b', 'c']);
    expect(ids('save rewind')).toEqual([]);
  });
});

describe('parameter changes', () => {
  const netlist = (resistance: number, nets = [0, 1]): Netlist => ({
    devices: [{ id: 'r', model: 'resistor', preset: null, nets, params: { resistance } }],
  });

  test('are sent alone while the structure stays the same', () => {
    expect(changedParams(netlist(1), netlist(2))).toEqual([
      { device: 'r', param: 'resistance', value: 2 },
    ]);
    expect(changedParams(netlist(1), netlist(1))).toEqual([]);
  });

  test('need a reload when wiring or parts change', () => {
    expect(changedParams(netlist(1), netlist(1, [1, 0]))).toBeNull();
    expect(changedParams(netlist(1), { devices: [] })).toBeNull();
  });
});

describe('time ruler', () => {
  test.each([
    [0.9, 1],
    [1, 1],
    [1.1, 2],
    [3e-6, 5e-6],
    [6e-3, 1e-2],
  ])('for at least %s apart uses %s', (minimum, spacing) => {
    expect(tickSpacing(minimum)).toBeCloseTo(spacing, 12);
  });

  test.each([
    [0.0123, 1e-6, '12.300 ms'],
    [1.5, 0.1, '1.5 s'],
    [0, 1e-3, '0 ms'],
    [2e-6, 1e-9, '2.000 µs'],
  ])('writes %s at resolution %s as %s', (time, resolution, text) => {
    expect(formatTime(time, resolution).replace('\u202f', ' ')).toBe(text);
  });
});

test('messages of the core call parts by their names', () => {
  const circuit = createDocument('Test');
  const definition = catalog.get('resistor');
  if (!definition) throw new Error('There is no resistor');
  const part = addPart(circuit, definition, { x: 0, y: 0 });
  const error = { code: 'x', message: `'${part.id}' is wrong`, devices: [part.id], nets: [] };
  expect(withNames(error, circuit).message).toBe(`'${part.name}' is wrong`);
});
