import { expect, test } from 'vitest';
import { evaluate, firstDescent, signChanges } from './polynomial';

const fromRoots = (roots: number[], scale = 1): number[] =>
  roots.reduce((c, r) => [...c, 0].map((_, i) => (c[i - 1] ?? 0) - r * (c[i] ?? 0)), [scale]);

test('PHY-16: a quartic with known roots is solved in order', () => {
  const c = fromRoots([-1, 0.25, 1.5, 3]);
  const roots = signChanges(c, 10);
  expect(roots).toHaveLength(3);
  [0.25, 1.5, 3].forEach((r, i) => {
    expect(roots[i]).toBeCloseTo(r, 13);
  });
  expect(signChanges(c, 2)).toHaveLength(2);
});

test('PHY-16: firstDescent ignores upward crossings and those beyond the end', () => {
  const c = fromRoots([-1, 0.25, 1.5, 3]);
  // Negative at first, so it comes down through zero only at 1.5... after rising at 0.25.
  expect(evaluate(c, 0)).toBeLessThan(0);
  expect(firstDescent(c, 10)).toBeCloseTo(1.5, 13);
  expect(firstDescent(c, 1.4)).toBe(Infinity);
});

test('PHY-16: polynomials of lower degree need no special treatment', () => {
  expect(firstDescent([4, 0, -1, 0, 0], 10)).toBeCloseTo(2, 14);
  expect(firstDescent([6, -3, 0, 0, 0], 10)).toBeCloseTo(2, 14);
  expect(firstDescent([1, 0, 0, 0, 0], 10)).toBe(Infinity);
});

test.each([1e-3, 1e-5, 1e-7])('PHY-16: nearly equal roots %d apart are told apart', (gap) => {
  // (t − 1)² = (gap/2)², times a factor that is always positive.
  const times = (a: number[], b: number[]) =>
    Array.from({ length: a.length + b.length - 1 }, (_, i) =>
      a.reduce((sum, k, j) => sum + k * (b[i - j] ?? 0), 0),
    );
  const positive = [5, 1, 1];
  const crossing = times([1 - (gap / 2) ** 2, -2, 1], positive);
  const missing = times([1 + (gap / 2) ** 2, -2, 1], positive);
  // The roots of a near-double are only defined to about rounding / gap.
  expect(Math.abs(firstDescent(crossing, 5) - (1 - gap / 2))).toBeLessThan(1e-14 / gap);
  expect(firstDescent(missing, 5)).toBe(Infinity);
});
