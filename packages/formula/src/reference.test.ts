import { expect, test } from 'vitest';
import { hasRoomForValue, placeName } from './reference.ts';

test('a value has room where a calculation waits for one', () => {
  for (const before of ['', '  ', 'R = ', '(9V - ', '2*', 'LED.', '9V - Q1.base.', 'sqrt(']) {
    expect(hasRoomForValue(before), before).toBe(true);
  }
  for (const before of ['9V', 'LED', 'LED.V', '10.', 'a note ', '(9V - LED.V)']) {
    expect(hasRoomForValue(before), before).toBe(false);
  }
});

test('a value does not go into the middle of something', () => {
  expect(hasRoomForValue('', 'R = 5')).toBe(false);
  expect(hasRoomForValue('2*', 'R1')).toBe(false);
  expect(hasRoomForValue('(9V - ', ') / 10mA')).toBe(true);
});

test('a name takes the place of what was begun', () => {
  const after = (before: string, name: string, replaces?: boolean) => {
    const { over, text } = placeName(before, name, replaces);
    return before.slice(0, before.length - over) + text;
  };
  expect(after('9V - ', 'LED.V')).toBe('9V - LED.V');
  expect(after('9V - LED.', 'LED.V')).toBe('9V - LED.V');
  expect(after('9V - LED', 'LED.V')).toBe('9V - LED.V');
  expect(after('9V - R1.', 'LED.V')).toBe('9V - LED.V');
  expect(after('Q1.base.', 'Q1.base.V')).toBe('Q1.base.V');
  expect(after('R', 'LED.V')).toBe('R LED.V');
  expect(after('= R1.R', 'R2.R')).toBe('= R1.R R2.R');
  expect(after('= R1.R', 'R2.R', true)).toBe('= R2.R');
});
