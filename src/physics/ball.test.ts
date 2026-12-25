import { expect, test } from 'vitest';
import { ballAtRest, withMotion } from './ball';
import { DEFAULT_PHYSICS } from './config';

const still = ballAtRest('cue', DEFAULT_PHYSICS.cueBall, { x: 0, y: 0 });
const r = still.radius;

test('PHY-8, PHY-9, PHY-10: motion is classified by contact-point slip, then speed, then side', () => {
  const v = { x: 0.6, y: -0.8 };
  const rolling = { x: 0.8 / r, y: 0.6 / r, z: 5 };
  expect(withMotion({ ...still, velocity: v }).motion).toBe('sliding');
  expect(withMotion({ ...still, velocity: v, spin: rolling }).motion).toBe('rolling');
  expect(withMotion({ ...still, spin: { x: 0, y: 0, z: -3 } }).motion).toBe('spinning');
  expect(withMotion({ ...still, spin: { x: 0, y: 9, z: 0 } }).motion).toBe('sliding');
  expect(withMotion(still).motion).toBe('stationary');
});
