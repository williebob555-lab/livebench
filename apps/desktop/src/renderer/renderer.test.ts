import { catalog } from '@livebench/catalog';
import { addPart, createDocument } from '@livebench/document';
import { showpieces } from '@livebench/examples';
import {
  type BenchContext,
  type CommandContribution,
  Controls,
  SettingsStore,
} from '@livebench/module';
import type { Netlist } from '@livebench/protocol';
import { describe, expect, test } from 'vitest';
import { replaceName } from './circuit-status.ts';
import { changedParams, withNames } from './circuit-sync.ts';
import { CommandRegistry } from './commands/registry.ts';
import { editsText } from './commands/shortcuts.ts';
import { pickShowpiece } from './menu-circuit.ts';
import { describeChange } from './shell/timeline-marks.ts';
import { formatTime, markLabel, rulerScale, tickSpacing } from './shell/timeline-scale.ts';
import { TimelineView, type TimeState } from './shell/timeline-view.ts';
import { describeSpeed } from './transport.ts';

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

  test('puts the exact title first', () => {
    const similar = [
      command('long', 'Zoom out on the timeline', '', ['zoom', 'out']),
      command('exact', 'Zoom out', ''),
    ];
    const found = new CommandRegistry({} as BenchContext, similar, controls).search('zoom out');
    expect(found.map(({ id }) => id)).toEqual(['exact', 'long']);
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

  test('groups long fractions', () => {
    expect(formatTime(6.103546, 1e-6)).toBe('6.103\u202f546\u202fs');
  });

  test('has small marks on round numbers', () => {
    expect(rulerScale(10, 600)).toEqual({ major: 1, divisions: 5, minor: 0.2 });
    expect(rulerScale(20, 600)).toEqual({ major: 2, divisions: 4, minor: 0.5 });
  });

  test.each([
    [6.1035, '6.1035 s'],
    [6.10352, '+20 µs'],
    [6.10359, '+90 µs'],
    [6.1036, '6.1036 s'],
  ])('close up, writes %s as %s', (moment, text) => {
    expect(markLabel(moment, 1e-5, 6.104).text.replace('\u202f', ' ')).toBe(text);
  });
});

describe('timeline view', () => {
  const at = (time: number, more: Partial<TimeState> = {}): TimeState => ({
    time,
    historyStart: 0,
    historyEnd: Math.max(time, more.historyEnd ?? 0),
    playing: false,
    backward: false,
    ...more,
  });
  /** Long enough for every movement to settle. */
  const settle = (view: TimelineView, state: TimeState) => {
    for (let i = 0; i < 60; i += 1) view.advance(state, 1 / 30);
  };

  test('keeps the moment under the pointer while zooming, also in the middle of a movement', () => {
    const view = new TimelineView();
    settle(view, at(5, { historyEnd: 60 }));
    const moment = view.timeAt(0.3);
    for (let i = 0; i < 20; i += 1) {
      view.zoom(0.85, 0.3);
      view.advance(at(5, { historyEnd: 60 }), 1 / 60);
      expect(view.timeAt(0.3)).toBeCloseTo(moment, 9);
    }
    expect(view.span).toBeLessThan(1);
  });

  test('stops gliding when it is taken hold of', () => {
    const view = new TimelineView();
    settle(view, at(60));
    view.showAll();
    view.advance(at(60), 1 / 60);
    view.stop();
    const held = [view.start, view.span];
    for (let i = 0; i < 30; i += 1) view.advance(at(60), 1 / 60, { hold: true });
    expect([view.start, view.span]).toEqual(held);
  });

  test('jumps at once for people who want less motion', () => {
    const view = new TimelineView();
    settle(view, at(60));
    view.instant = true;
    view.showAll();
    expect(view.end).toBeGreaterThan(60);
  });

  test('never changes its scale while time runs, and scrolls evenly', () => {
    const view = new TimelineView();
    let before = 0;
    for (let i = 0; i <= 60 * 30; i += 1) {
      view.advance(at(i / 60, { playing: true }), 1 / 60);
      expect(view.span).toBe(10);
      if (i > 60 * 20) expect(view.start - before).toBeCloseTo(1 / 60, 6);
      before = view.start;
    }
    expect(view.shareOf(30)).toBeCloseTo(0.8, 3);
  });

  test('keeps up with the present when zoomed in far', () => {
    const view = new TimelineView();
    view.setSpeed(1e-3);
    settle(view, at(0));
    expect(view.span).toBeCloseTo(0.01, 9);
    for (let i = 0; i <= 600; i += 1) view.advance(at(i / 60, { playing: true }), 1 / 60);
    expect(view.shareOf(10)).toBeCloseTo(0.8, 3);
  });

  test('leaves the view alone after looking elsewhere, until time is started again', () => {
    const view = new TimelineView();
    settle(view, at(50));
    view.moveTo(5);
    settle(view, at(50));
    expect(view.start).toBeCloseTo(5, 6);
    settle(view, at(50.1, { playing: true }));
    expect(view.shareOf(50.1)).toBeCloseTo(0.8, 3);
  });

  test('turns the page when a step leaves it, and returns after a reset', () => {
    const view = new TimelineView();
    settle(view, at(9.5));
    expect(view.start).toBeCloseTo(-0.2, 6);
    settle(view, at(9.9));
    expect(view.shareOf(9.9)).toBeCloseTo(0.2, 3);
    view.zoom(0.1);
    view.home();
    settle(view, at(0));
    expect([view.start, view.span]).toEqual([expect.closeTo(-0.2, 6), expect.closeTo(10, 6)]);
  });

  test('shows all that is recorded, and steps by its marks', () => {
    const view = new TimelineView();
    view.resize(880);
    settle(view, at(90));
    view.showAll();
    settle(view, at(90));
    expect(view.start).toBeLessThan(0);
    expect(view.end).toBeGreaterThan(90);
    // Marks this far apart would take too long to work out in one go.
    expect(view.step.get()).toBe(0.5);
    view.zoom(1e-6);
    expect(view.step.get()).toBeLessThan(1e-5);
  });
});

describe('what happened in time', () => {
  const part = (id: string, resistance = 1, nets = [0, 1]) => ({
    id,
    model: 'resistor',
    preset: null,
    nets,
    params: { resistance },
  });
  const say = (before: Netlist['devices'], after: Netlist['devices']) =>
    describeChange({ devices: before }, { devices: after }, (id) => id.toUpperCase());

  test('is described in a few words', () => {
    expect(say([part('r1')], [part('r1')])).toBeNull();
    expect(say([part('r1')], [part('r1', 2)])).toBe('R1 changed');
    expect(say([part('r1')], [part('r1'), part('r2')])).toBe('R2 added');
    expect(say([part('r1'), part('r2')], [part('r1')])).toBe('R2 removed');
    expect(say([part('r1')], [part('r1', 1, [1, 0])])).toBe('Wiring changed');
  });
});

test.each([
  [1, 'real time'],
  [0.2, '5× slower'],
  [2e-4, '5,000× slower'],
  [5e-7, '2 million× slower'],
  [1e-9, '1 billion× slower'],
])('describes speed %s as %s', (speed, text) => {
  expect(describeSpeed(speed)).toBe(text);
});

test('puts names in place of ids, but not inside of words', () => {
  expect(replaceName('r burned out. Lower the current through r.', 'r', 'R1')).toBe(
    'R1 burned out. Lower the current through R1.',
  );
  expect(replaceName('led:a failed', 'led:a', 'D$&')).toBe('D$& failed');
});

test('messages of the core call parts by their names', () => {
  const circuit = createDocument('Test');
  const definition = catalog.get('resistor');
  if (!definition) throw new Error('There is no resistor');
  const part = addPart(circuit, definition, { x: 0, y: 0 });
  const error = { code: 'x', message: `'${part.id}' is wrong`, devices: [part.id], nets: [] };
  expect(withNames(error, circuit).message).toBe(`'${part.name}' is wrong`);
});

test('another circuit runs beside the menu each time', () => {
  for (const { id } of showpieces) {
    for (const random of [0, 0.5, 0.999]) expect(pickShowpiece(id, () => random).id).not.toBe(id);
  }
  expect(pickShowpiece('gone in a later version', () => 0).id).toBe(showpieces[0]?.id);
});
