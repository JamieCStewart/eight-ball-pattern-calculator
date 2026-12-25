import { slip, speed, withMotion, type Ball, type Vec2 } from './ball';
import type { PhysicsConfig } from './config';

/** The parts of the config that govern a ball moving freely on the cloth. */
export type MotionConfig = Pick<PhysicsConfig, 'cloth' | 'gravity'>;

/** Time until the ball's present kind of motion ends by itself. Infinite when stationary. */
export function timeToTransition(ball: Ball, { cloth, gravity }: MotionConfig): number {
  switch (ball.motion) {
    case 'sliding': {
      const u = slip(ball);
      return (2 * Math.hypot(u.x, u.y)) / (7 * cloth.slidingFriction * gravity);
    }
    case 'rolling':
      return speed(ball) / (cloth.rollingResistance * gravity);
    case 'spinning':
      return Math.abs(ball.spin.z) / cloth.sideSpinDecay;
    case 'stationary':
    case 'potted':
      return Infinity;
  }
}

/** Acceleration of the ball's centre, constant throughout its present kind of motion. */
export function acceleration(ball: Ball, { cloth, gravity }: MotionConfig): Vec2 {
  let along: Vec2;
  let size: number;
  if (ball.motion === 'sliding') {
    along = slip(ball);
    size = cloth.slidingFriction * gravity;
  } else if (ball.motion === 'rolling') {
    along = ball.velocity;
    size = cloth.rollingResistance * gravity;
  } else {
    return { x: 0, y: 0 };
  }
  const length = Math.hypot(along.x, along.y);
  return { x: (-size * along.x) / length, y: (-size * along.y) / length };
}

/** PHY-10: side spin decays linearly to zero, whatever else the ball is doing. */
function decayedSide(spinZ: number, t: number, decay: number): number {
  return Math.sign(spinZ) * Math.max(0, Math.abs(spinZ) - decay * t);
}

/**
 * Move a ball forward by `t` within its present kind of motion, in closed form.
 * `t` must not go beyond `timeToTransition`; reaching it is `transition`'s job.
 */
export function advance(ball: Ball, t: number, config: MotionConfig): Ball {
  const { cloth, gravity } = config;
  const { position: p, velocity: v, spin: w, radius: r } = ball;
  const z = decayedSide(w.z, t, cloth.sideSpinDecay);
  switch (ball.motion) {
    case 'sliding': {
      // PHY-8: friction acts against the slip, whose direction stays constant throughout.
      const { x: ax, y: ay } = acceleration(ball, config);
      return {
        ...ball,
        position: { x: p.x + v.x * t + 0.5 * ax * t * t, y: p.y + v.y * t + 0.5 * ay * t * t },
        velocity: { x: v.x + ax * t, y: v.y + ay * t },
        spin: { x: w.x + (2.5 * ay * t) / r, y: w.y - (2.5 * ax * t) / r, z },
      };
    }
    case 'rolling': {
      // PHY-9: the velocity shrinks steadily to zero without turning.
      const k = 1 - (cloth.rollingResistance * gravity * t) / speed(ball);
      const mean = 0.5 * (1 + k) * t;
      return {
        ...ball,
        position: { x: p.x + v.x * mean, y: p.y + v.y * mean },
        velocity: { x: v.x * k, y: v.y * k },
        spin: { x: w.x * k, y: w.y * k, z },
      };
    }
    case 'spinning':
      return { ...ball, spin: { x: 0, y: 0, z } };
    case 'stationary':
    case 'potted':
      return ball;
  }
}

/** Run the present motion to its end and start the next one. */
export function transition(ball: Ball, config: MotionConfig): Ball {
  return withMotion(advance(ball, timeToTransition(ball, config), config));
}

/** One stretch of a single kind of motion. `ball` is the state at `start`. */
export interface Segment {
  readonly start: number;
  readonly duration: number;
  readonly ball: Ball;
}

/** The whole undisturbed path of one ball. The last segment never ends. */
export function freePath(ball: Ball, config: MotionConfig): Segment[] {
  const path: Segment[] = [];
  let start = 0;
  let state = ball;
  for (;;) {
    const duration = timeToTransition(state, config);
    path.push({ start, duration, ball: state });
    if (duration === Infinity) return path;
    start += duration;
    state = transition(state, config);
  }
}

/** Exact state at time `t`. Times before the path begins give its first state. */
export function ballAt(path: readonly Segment[], t: number, config: MotionConfig): Ball {
  const segment = path.findLast((s) => s.start <= t) ?? path[0];
  if (!segment) throw new Error('A path has at least one segment');
  return advance(segment.ball, Math.max(0, t - segment.start), config);
}
