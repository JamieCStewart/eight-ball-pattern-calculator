import { expect, test } from 'vitest';
import { ballAtRest, type Vec2 } from './ball';
import { APOLLO_II, DEFAULT_PHYSICS } from './config';
import { cushionGap, isSealed, onTable, reach, tableShape } from './table';

const shape = tableShape(APOLLO_II);
const { cueBall, objectBall } = DEFAULT_PHYSICS;
const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

test('PHY-15: the narrowest gap between the jaws is the pocket opening', () => {
  expect(shape.pockets).toHaveLength(6);
  for (const { id, jaws, jawRadius } of shape.pockets) {
    const pocket = id.startsWith('middle') ? APOLLO_II.middlePocket : APOLLO_II.cornerPocket;
    expect(apart(jaws[0].centre, jaws[1].centre) - 2 * jawRadius).toBeCloseTo(pocket.opening, 12);
  }
});

test('PHY-15: each jaw carries on smoothly from the end of a straight nose', () => {
  const ends = shape.noses.flatMap((n) => [
    { at: n.from, normal: n.normal },
    { at: n.to, normal: n.normal },
  ]);
  for (const { jaws, jawRadius } of shape.pockets) {
    for (const { centre, join } of jaws) {
      const end = ends.find((e) => apart(e.at, join) < 1e-12);
      expect((join.x - centre.x) / jawRadius).toBeCloseTo(end?.normal.x ?? NaN, 12);
      expect((join.y - centre.y) / jawRadius).toBeCloseTo(end?.normal.y ?? NaN, 12);
    }
  }
});

test('PHY-14: balls touch the nose above their centres, so nearer than their radius', () => {
  const { noseHeight } = APOLLO_II;
  for (const { radius } of [cueBall, objectBall]) {
    const d = reach(radius, noseHeight);
    expect(Math.hypot(d, noseHeight - radius)).toBeCloseTo(radius, 12);
    expect(d).toBeLessThan(radius);
  }
  expect(() => reach(0.0254, 0.06)).toThrow(/nose/);
});

test('PHY-15: the pockets leave no way out between jaw and drop edge', () => {
  for (const { radius } of [cueBall, objectBall]) {
    expect(isSealed(shape, reach(radius, APOLLO_II.noseHeight))).toBe(true);
  }
  const { cornerPocket } = APOLLO_II;
  const deep = { ...APOLLO_II, cornerPocket: { ...cornerPocket, dropOffset: -0.05 } };
  expect(isSealed(tableShape(deep), 0.02)).toBe(false);
});

test('PHY-15: a ball is on the table between the noses or in the mouth of a pocket', () => {
  const at = (x: number, y: number) =>
    onTable(ballAtRest('a', objectBall, { x, y }), APOLLO_II, shape, 1e-9);
  const { length, width } = APOLLO_II;
  expect(at(length / 2, width / 2)).toBe(true);
  expect(at(length / 2, 0)).toBe(true); // On the lip of a middle pocket.
  expect(at(length / 2, -0.004)).toBe(true);
  expect(at(length / 2, -0.02)).toBe(false); // Over the drop.
  expect(at(length / 2, -0.2)).toBe(false);
  expect(at(0.4, 0.02)).toBe(false); // In a cushion.
  expect(at(0.4, -0.3)).toBe(false);
  expect(at(-0.075, 0.025)).toBe(false); // Behind a corner jaw.
  expect(at(-1, -1)).toBe(false);
  expect(cushionGap({ x: 0.4, y: 0.1 }, 0.02, shape)).toBeCloseTo(0.08, 12);
});
