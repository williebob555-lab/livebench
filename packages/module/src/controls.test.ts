import { describe, expect, test } from 'vitest';
import {
  type ControlAction,
  Controls,
  formatShortcut,
  gestureOf,
  matchesShortcut,
  shortcutOf,
} from './controls.ts';
import { SettingsStore } from './settings.ts';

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

  test('a recorded key press is recognised again', () => {
    const presses = [
      press('r'),
      press('R', { shift: true }),
      press('Z', { ctrl: true, shift: true }),
      press('ArrowUp', { alt: true }),
      press(' '),
      press('+', { shift: true }),
      press('ö', { ctrl: true }),
      press('F5'),
      press('PageDown'),
    ];
    for (const event of presses) expect(matchesShortcut(shortcutOf(event) ?? '', event)).toBe(true);
    expect(shortcutOf(press('Shift', { shift: true }))).toBeNull();
  });

  test('are written for people', () => {
    expect(formatShortcut('Mod+Shift+S')).toBe('Ctrl Shift S');
    expect(formatShortcut('Mod+Plus')).toBe('Ctrl +');
    expect(formatShortcut('Shift+MiddleDrag')).toBe('Shift middle drag');
  });
});

describe('controls', () => {
  const action = (
    id: string,
    defaults: string[],
    kind: 'key' | 'mouse' = 'key',
  ): ControlAction => ({
    id,
    title: id,
    description: '',
    group: 'Edit',
    kind,
    defaults,
  });
  const create = (stored: Record<string, unknown> = {}) => {
    const settings = new SettingsStore(stored, (key, value) => {
      stored[key] = value;
    });
    const controls = new Controls(settings, [
      action('rotate', ['R']),
      action('delete', ['Delete', 'Backspace']),
      action('pan', ['MiddleDrag', 'RightDrag'], 'mouse'),
    ]);
    return { controls, stored };
  };

  test('a key moves from one action to another, and is kept', () => {
    const { controls, stored } = create();
    expect(controls.usedBy('backspace', 'rotate')?.id).toBe('delete');
    controls.add('rotate', 'Backspace');
    expect(controls.of('rotate')).toEqual(['R', 'Backspace']);
    expect(controls.of('delete')).toEqual(['Delete']);
    expect(create(stored).controls.of('delete')).toEqual(['Delete']);
  });

  test('an action can have no key at all', () => {
    const { controls } = create();
    controls.remove('rotate', 'R');
    expect(controls.shortcut('rotate')).toBeUndefined();
    expect(controls.isChanged('rotate')).toBe(true);
  });

  test('resetting one takes its keys back, and resetting all restores everything', () => {
    const { controls } = create();
    controls.add('delete', 'R');
    controls.reset('rotate');
    expect(controls.of('rotate')).toEqual(['R']);
    expect(controls.of('delete')).toEqual(['Delete', 'Backspace']);
    expect(controls.isChanged('rotate')).toBe(false);
    controls.remove('pan', 'RightDrag');
    controls.resetAll();
    expect(controls.of('pan')).toEqual(['MiddleDrag', 'RightDrag']);
  });

  test('the same gesture can do something else in another place', () => {
    const wheel = (id: string, area?: string): ControlAction => ({
      id,
      title: id,
      description: '',
      group: 'Mouse',
      kind: 'mouse',
      defaults: ['Wheel'],
      ...(area ? { area } : {}),
    });
    const controls = new Controls(new SettingsStore({}, () => {}), [
      wheel('bench'),
      wheel('timeline', 'timeline'),
    ]);
    expect(controls.usedBy('Wheel', 'bench')).toBeUndefined();
    controls.add('bench', 'Wheel');
    expect(controls.of('timeline')).toEqual(['Wheel']);
  });

  test('gestures are told apart by button and modifiers', () => {
    const { controls } = create();
    const mouse = (type: string, button: number, shiftKey = false) =>
      ({ ...press('', shiftKey ? { shift: true } : {}), type, button }) as unknown as MouseEvent;
    expect(controls.isGesture('pan', mouse('pointerdown', 1))).toBe(true);
    expect(controls.isGesture('pan', mouse('pointerdown', 1, true))).toBe(false);
    expect(controls.isGesture('pan', mouse('pointerdown', 0))).toBe(false);
    expect(gestureOf(mouse('wheel', 0, true), 'Wheel')).toBe('Shift+Wheel');
    controls.add('pan', 'Space+LeftDrag');
    controls.add('pan', 'Shift');
    expect(controls.isGesture('pan', mouse('pointermove', -1, true))).toBe(true);
    expect(controls.isGesture('pan', mouse('pointerdown', 0))).toBe(false);
    controls.spaceHeld = true;
    expect(controls.isGesture('pan', mouse('pointerdown', 0))).toBe(true);
  });
});
