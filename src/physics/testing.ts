/** Helpers shared by the physics tests. */
import { ballAtRest, kineticEnergy, withMotion, type Ball, type Vec2, type Vec3 } from './ball';
import { DEFAULT_PHYSICS, type BallSpec, type PhysicsConfig } from './config';
import { gapBetween } from './ballCollision';
import type { ShotResult } from './simulate';
import { onTable, tableShape } from './table';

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

/** Cloth without cushions or pockets, for tests that need neither. */
export const ENDLESS: PhysicsConfig = { ...DEFAULT_PHYSICS, endless: true };

/**
 * PHY-19: what is wrong with a result, checked at every event and halfway between them. Whatever
 * the shot, there should be nothing.
 */
export function violations(config: PhysicsConfig, result: ShotResult): string[] {
  const shape = tableShape(config.table);
  const found = new Set<string>();
  let [energy, time] = [Infinity, 0];
  const inspect = (t: number) => {
    const balls = result.positionAt(t).filter((b) => b.motion !== 'potted');
    const total = balls.reduce((sum, b) => sum + kineticEnergy(b), 0);
    if (total > energy * (1 + 1e-12) + 1e-18) found.add('energy increases');
    energy = total;
    balls.forEach((a, i) => {
      if (!config.endless && !onTable(a, config.table, shape, 1e-9)) found.add(`${a.id} escapes`);
      for (const b of balls.slice(i + 1)) {
        if (gapBetween(a, b) < -1e-9) found.add(`${a.id} and ${b.id} overlap`);
      }
    });
  };
  for (const event of result.events) {
    if (event.time < time) found.add('events are out of order');
    inspect((time + event.time) / 2);
    inspect(event.time);
    time = event.time;
  }
  const last = result.events.at(-1);
  if (last?.type !== 'stop' || last.time !== result.duration) found.add('does not end by stopping');
  const pots = result.events.filter((e) => e.type === 'pot').map((e) => e.ball);
  for (const ball of result.finalBalls) {
    const expected = pots.includes(ball.id) ? 'potted' : 'stationary';
    if (ball.motion !== expected) found.add(`${ball.id} ends ${ball.motion}, not ${expected}`);
  }
  return [...found];
}
