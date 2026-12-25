import { ballAtRest, slip, speed, type Ball, type Vec2 } from '../physics/ball';
import type { PhysicsConfig } from '../physics/config';
import { squirtAngle, strike, type Shot } from '../physics/cueStrike';
import { ballAt, freePath, type Segment } from '../physics/motion';

/** One ball struck on an endless cloth: what the Lab shows until cushions exist (Stage 3). */
export interface LabShot {
  readonly path: Segment[];
  readonly launch: Ball;
  readonly final: Ball;
  /** When the ball comes completely to rest, spin included. */
  readonly duration: number;
  /** When sliding turns to rolling. Zero if the ball rolls from the start. */
  readonly slideTime: number;
  readonly slideDistance: number;
  readonly rollingSpeed: number;
  /** Distance along the path. */
  readonly distance: number;
  readonly squirt: number;
  /** Points along the path, for drawing. */
  readonly trace: Vec2[];
}

const SLIDE_POINTS = 40;

const lengthOf = (points: readonly Vec2[]) =>
  points.reduce((sum, p, i) => {
    const q = points[i - 1];
    return q ? sum + Math.hypot(p.x - q.x, p.y - q.y) : 0;
  }, 0);

export function playLabShot(config: PhysicsConfig, start: Vec2, shot: Shot): LabShot {
  const launch = strike(ballAtRest('cue', config.cueBall, start), shot, config.cue);
  const path = freePath(launch, config);
  const last = path[path.length - 1];
  if (!last) throw new Error('A path has at least one segment');
  const slideTime = launch.motion === 'sliding' ? (path[0]?.duration ?? 0) : 0;
  const rolling = ballAt(path, slideTime, config);
  // Sliding may curve, so sample it. Rolling is straight.
  const slide = Array.from(
    { length: SLIDE_POINTS + 1 },
    (_, i) => ballAt(path, (slideTime * i) / SLIDE_POINTS, config).position,
  );
  const trace = [...slide, last.ball.position];
  return {
    path,
    launch,
    final: last.ball,
    duration: last.start,
    slideTime,
    slideDistance: lengthOf(slide),
    rollingSpeed: speed(rolling),
    distance: lengthOf(trace),
    squirt: squirtAngle(shot.side, config.cueBall.mass, config.cue),
    trace,
  };
}

/** How fast the surface turns along the direction of travel. Equals the ball's speed when rolling. */
export function rollSpeed(ball: Ball): number {
  const v = speed(ball);
  if (v === 0) return 0;
  const u = slip(ball);
  return v - (u.x * ball.velocity.x + u.y * ball.velocity.y) / v;
}
