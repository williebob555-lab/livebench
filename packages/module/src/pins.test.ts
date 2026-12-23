import { expect, test } from 'vitest';
import { Pins, pinnedPart, toolPin } from './pins.ts';
import { SettingsStore } from './settings.ts';

const make = (initial: Record<string, unknown> = {}) => {
  const settings = new SettingsStore(initial, () => {});
  return new Pins(settings, new Map([['goals', 'top-left']]));
};
const order = (pins: Pins) => pins.list.get().map(({ id, corner }) => `${id} ${corner}`);

test('a pin is put up in its corner and taken down again', () => {
  const pins = make();
  const isPinned = pins.isPinned('goals');
  let changes = 0;
  isPinned.subscribe(() => {
    changes += 1;
  });
  pins.toggle('goals');
  pins.toggle(toolPin('x'));
  expect(order(pins)).toEqual(['goals top-left', 'part:x top-right']);
  expect(isPinned.get()).toBe(true);
  pins.toggle('goals');
  expect(isPinned.get()).toBe(false);
  expect(changes).toBe(3);
  expect(pinnedPart(toolPin('x'))).toBe('x');
  expect(pinnedPart('goals')).toBe(null);
});

test('a card moves to another corner, before another card or behind all', () => {
  const pins = make();
  for (const id of ['a', 'b', 'c']) pins.toggle(id);
  pins.move('c', 'top-right', 'a');
  expect(order(pins)).toEqual(['c top-right', 'a top-right', 'b top-right']);
  pins.move('c', 'bottom-left');
  expect(order(pins)).toEqual(['a top-right', 'b top-right', 'c bottom-left']);
  pins.move('a', 'bottom-left', 'a');
  expect(order(pins)[0]).toBe('a top-right');
});

test('a size is kept, and settings of another version are ignored', () => {
  const pins = make({ 'workspace.pins': [{ id: 'a', corner: 'middle' }] });
  expect(pins.list.get()).toEqual([]);
  pins.toggle('a');
  pins.change('a', { width: 300 });
  expect(pins.list.get()).toEqual([{ id: 'a', corner: 'top-right', width: 300 }]);
});
