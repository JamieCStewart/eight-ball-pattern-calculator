/** Positions and velocities are 2D; spin is a full 3D vector (PHY-3). */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Vec3 extends Vec2 {
  readonly z: number;
}

/** A potted ball has left play: it stays where it dropped and nothing touches it. */
export type Motion = 'sliding' | 'rolling' | 'spinning' | 'stationary' | 'potted';

export interface Ball {
  readonly id: string;
  /** Each ball carries its own size and mass, because they are not all equal (PHY-7). */
  readonly radius: number;
  readonly mass: number;
  readonly position: Vec2;
  readonly velocity: Vec2;
  /** Angular velocity, rad/s. +z is anticlockwise seen from above. */
  readonly spin: Vec3;
  readonly motion: Motion;
}

/** Id of the cue ball, by which `simulate` knows what to strike. */
export const CUE_BALL = 'cue';

export function ballAtRest(
  id: string,
  spec: { readonly radius: number; readonly mass: number },
  position: Vec2,
): Ball {
  return {
    id,
    radius: spec.radius,
    mass: spec.mass,
    position,
    velocity: { x: 0, y: 0 },
    spin: { x: 0, y: 0, z: 0 },
    motion: 'stationary',
  };
}

export const speed = (ball: Ball): number => Math.hypot(ball.velocity.x, ball.velocity.y);

/** Velocity of the point of the ball touching the cloth. Zero when rolling. */
export function slip(ball: Ball): Vec2 {
  const { velocity: v, spin: w, radius: r } = ball;
  return { x: v.x - r * w.y, y: v.y + r * w.x };
}

export const spinEnergy = (
  w: Vec3,
  { mass, radius }: { readonly mass: number; readonly radius: number },
): number => 0.2 * mass * radius ** 2 * (w.x ** 2 + w.y ** 2 + w.z ** 2);

export const kineticEnergy = (ball: Ball): number =>
  0.5 * ball.mass * speed(ball) ** 2 + spinEnergy(ball.spin, ball);

export const potted = (ball: Ball): Ball => ({
  ...ball,
  velocity: { x: 0, y: 0 },
  spin: { x: 0, y: 0, z: 0 },
  motion: 'potted',
});

/** Below this a speed (m/s) or spin (rad/s) is rounding error. Numerical, not physical. */
const NEGLIGIBLE = 1e-10;

/** Work out how a ball is moving, removing rounding error so each state holds exactly. */
export function withMotion(ball: Ball): Ball {
  const { velocity: v, spin: w, radius: r } = ball;
  const u = slip(ball);
  if (Math.hypot(u.x, u.y) > NEGLIGIBLE) return { ...ball, motion: 'sliding' };
  if (speed(ball) > NEGLIGIBLE) {
    return { ...ball, spin: { x: -v.y / r, y: v.x / r, z: w.z }, motion: 'rolling' };
  }
  const spinning = Math.abs(w.z) > NEGLIGIBLE;
  return {
    ...ball,
    velocity: { x: 0, y: 0 },
    spin: { x: 0, y: 0, z: spinning ? w.z : 0 },
    motion: spinning ? 'spinning' : 'stationary',
  };
}
