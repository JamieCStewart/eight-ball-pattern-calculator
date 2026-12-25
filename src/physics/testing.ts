/** Helpers shared by the physics tests. */
import { ballAtRest, withMotion, type Ball, type Vec2, type Vec3 } from './ball';
import { DEFAULT_PHYSICS, type BallSpec, type PhysicsConfig } from './config';

/** Seeded generator (mulberry32) of numbers in [0, 1). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (random: () => number, lo: number, hi: number): number =>
  lo + (hi - lo) * random();

export const moving = (
  id: string,
  spec: BallSpec,
  position: Vec2,
  velocity: Vec2,
  spin: Vec3 = { x: 0, y: 0, z: 0 },
): Ball => withMotion({ ...ballAtRest(id, spec, position), velocity, spin });

/** Every ball the size and mass of an object ball. */
export const EQUAL_BALLS: PhysicsConfig = {
  ...DEFAULT_PHYSICS,
  cueBall: DEFAULT_PHYSICS.objectBall,
};
