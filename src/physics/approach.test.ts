import { expect, test } from 'vitest';
import { timeToLine } from './approach';

test('PHY-16: time to a line, from in front, touching and behind', () => {
  expect(timeToLine(2, -1, 0, 10)).toBeCloseTo(2, 12);
  expect(timeToLine(2, -1, 0, 1)).toBe(Infinity);
  expect(timeToLine(2, 1, -2, 10)).toBeCloseTo(2, 12);
  expect(timeToLine(2, 1, 0, 10)).toBe(Infinity);
  // Touching, give or take rounding: pressed in now, or leaving and coming back.
  for (const gap of [0, 1e-16, -1e-16]) {
    expect(timeToLine(gap, -1, 0, 10)).toBe(0);
    expect(timeToLine(gap, 0, -1, 10)).toBe(0);
    expect(timeToLine(gap, 1, -1, 10)).toBeCloseTo(2, 12);
  }
  // Behind the nose line in a pocket's mouth: out in front first, and only then onto the nose.
  expect(timeToLine(-0.004, -1, 0, 10)).toBe(Infinity);
  expect(timeToLine(-0.375, 1, -1, 10)).toBeCloseTo(1.5, 12);
  expect(timeToLine(-0.6, 1, -1, 10)).toBe(Infinity);
});
