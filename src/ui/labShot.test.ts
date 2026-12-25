import { expect, test } from 'vitest';
import { speed } from '../physics/ball';
import { DEFAULT_PHYSICS } from '../physics/config';
import { ballAt } from '../physics/motion';
import { playLabShot, rollSpeed } from './labShot';

test('Lab readings match the physics of a stun shot', () => {
  const lab = playLabShot(
    DEFAULT_PHYSICS,
    { x: 0, y: 0 },
    { direction: 0.5, power: 2, side: 0, follow: 0 },
  );
  const v = speed(lab.launch);
  const { slidingFriction, rollingResistance } = DEFAULT_PHYSICS.cloth;
  const g = DEFAULT_PHYSICS.gravity;
  expect(lab.slideDistance).toBeCloseTo((12 * v ** 2) / (49 * slidingFriction * g), 9);
  expect(lab.distance - lab.slideDistance).toBeCloseTo(
    lab.rollingSpeed ** 2 / (2 * rollingResistance * g),
    9,
  );
  expect(lab.squirt).toBe(0);
  expect(rollSpeed(lab.launch)).toBeCloseTo(0, 12);
  const rolling = ballAt(lab.path, lab.slideTime + 0.1, DEFAULT_PHYSICS);
  expect(rollSpeed(rolling)).toBeCloseTo(speed(rolling), 12);
});
