import type { BenchContext, CommandContribution } from '@livebench/module';
import type { Netlist } from '@livebench/protocol';
import { describe, expect, test } from 'vitest';
import { changedParams } from './circuit-sync.ts';
import { CommandRegistry } from './commands/registry.ts';
import { editsText, formatShortcut, matchesShortcut } from './commands/shortcuts.ts';
import { formatTime, tickSpacing } from './shell/timeline-scale.ts';

const press = (key: string, modifiers: Partial<Record<'ctrl' | 'shift' | 'alt', true>> = {}) => ({
  key,
  ctrlKey: modifiers.ctrl ?? false,
  shiftKey: modifiers.shift ?? false,
  altKey: modifiers.alt ?? false,
  metaKey: false,
});

describe('shortcuts', () => {
  test('match exactly the modifiers they name', () => {
    expect(matchesShortcut('Mod+Z', press('z', { ctrl: true }))).toBe(true);
    expect(matchesShortcut('Mod+Z', press('Z', { ctrl: true, shift: true }))).toBe(false);
    expect(matchesShortcut('Mod+Shift+Z', press('Z', { ctrl: true, shift: true }))).toBe(true);
    expect(matchesShortcut('Z', press('z', { ctrl: true }))).toBe(false);
    expect(matchesShortcut('Space', press(' '))).toBe(true);
    expect(matchesShortcut('Space', press(' ', { shift: true }))).toBe(false);
  });

  test('accept symbols with or without Shift, since keyboards differ', () => {
    expect(matchesShortcut('Mod+Plus', press('+', { ctrl: true, shift: true }))).toBe(true);
    expect(matchesShortcut('Mod+Plus', press('+', { ctrl: true }))).toBe(true);
  });

  test('leave text fields the keys they need', () => {
    for (const shortcut of ['Mod+C', 'Mod+V', 'Mod+A', 'Mod+Z', 'Mod+Shift+Z']) {
      expect(editsText(shortcut)).toBe(true);
    }
    expect(editsText('Mod+S')).toBe(false);
  });

  test('are written for people', () => {
    expect(formatShortcut('Mod+Shift+S')).toBe('Ctrl Shift S');
    expect(formatShortcut('Mod+Plus')).toBe('Ctrl +');
  });
});

describe('command search', () => {
  const command = (id: string, title: string, description: string, keywords: string[] = []) =>
    ({ id, title, description, keywords, run: () => {} }) satisfies CommandContribution;
  const registry = new CommandRegistry({} as BenchContext, [
    command('a', 'Run backwards', 'Plays back what happened.', ['rewind']),
    command('b', 'Save', 'Writes the circuit to its file.'),
    command('c', 'Save as…', 'Writes the circuit to a new file.'),
  ]);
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
