import { ballAtRest, CUE_BALL, slip, speed, type Ball, type Vec2 } from '../physics/ball';
import { gapBetween } from '../physics/ballCollision';
import type { PhysicsConfig } from '../physics/config';
import { squirtAngle, strike, type Shot } from '../physics/cueStrike';
import { ballAt, type Segment } from '../physics/motion';
import { simulate, type ShotResult } from '../physics/simulate';
import { tableShape, type Nose } from '../physics/table';

/** What happened when the cue ball first met the object ball. Angles in radians. */
export interface LabContact {
  readonly time: number;
  /** Where the cue ball was. */
  readonly at: Vec2;
  readonly cueBefore: Ball;
  readonly cueAfter: Ball;
  readonly objectAfter: Ball;
  /** Between the cue ball's path and the line of centres. Zero is full in the face. */
  readonly cut: number;
  /** How far friction turned the object ball from the line of centres. */
  readonly thrown: number;
  /** Between the two balls' paths as they part. */
  readonly separation: number;
  /** Between the cue ball's path before contact and once rolling again. */
  readonly deflection: number | undefined;
}

/** What happened when the cue ball first met a cushion or jaw. */
export interface LabCushion {
  readonly time: number;
  readonly part: 'nose' | 'jaw';
  readonly before: Ball;
  readonly after: Ball;
  /**
   * Angles from square to the cushion. The rebound is positive if the ball carries on in the
   * direction it was going along the cushion, negative if it comes back on itself.
   */
  readonly angleIn: number;
  readonly angleOut: number;
}

/** A shot, with the readings the Lab shows. */
export interface LabShot {
  readonly result: ShotResult;
  /** The cue ball's path. */
  readonly path: readonly Segment[];
  readonly launch: Ball;
  readonly final: Ball;
  /** When every ball is completely at rest, spin included. */
  readonly duration: number;
  /** When the launch slide ends, by turning to rolling or on hitting something. Zero if there is none. */
  readonly slideTime: number;
  readonly slideDistance: number;
  readonly slideEndSpeed: number;
  /** Distance along the cue ball's path. */
  readonly distance: number;
  readonly squirt: number;
  /** Points along each ball's path, for drawing. The cue ball is first. */
  readonly traces: readonly Vec2[][];
  readonly contact: LabContact | undefined;
  readonly cushion: LabCushion | undefined;
}

const SLIDE_POINTS = 40;

const lengthOf = (points: readonly Vec2[]) =>
  points.reduce((sum, p, i) => {
    const q = points[i - 1];
    return q ? sum + Math.hypot(p.x - q.x, p.y - q.y) : 0;
  }, 0);

/** Sliding may curve, so it is sampled. Rolling is straight. */
function tracePath(path: readonly Segment[], config: PhysicsConfig): Vec2[] {
  return path.flatMap(({ ball, start, duration }) =>
    ball.motion === 'sliding'
      ? Array.from(
          { length: SLIDE_POINTS },
          (_, i) =>
            ballAt([{ ball, start, duration }], start + (duration * i) / SLIDE_POINTS, config)
              .position,
        )
      : [ball.position],
  );
}

const heading = (v: Vec2) => Math.atan2(v.y, v.x);
/** The angle between two headings, from 0 to π. */
const angleBetween = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function describeContact(result: ShotResult, config: PhysicsConfig): LabContact | undefined {
  const contact = result.events.find((e) => e.type === 'contact');
  const cue = result.paths[0];
  // The first contact of a shot is always the cue ball's.
  const hit = contact?.balls.find((id) => id !== CUE_BALL);
  const object = result.paths[result.finalBalls.findIndex((b) => b.id === hit)];
  if (!contact || !cue || !object) return undefined;
  const { time } = contact;
  // The states either side of the first impact.
  const next = cue.findIndex((s) => s.start === time);
  const before = cue[next - 1];
  const cueAfter = cue[next]?.ball;
  const objectAfter = object.find((s) => s.start === time && s.ball.motion !== 'stationary')?.ball;
  if (!before || !cueAfter || !objectAfter) return undefined;
  const cueBefore = ballAt([before], time, config);

  const incoming = heading(cueBefore.velocity);
  const centres = Math.atan2(
    objectAfter.position.y - cueBefore.position.y,
    objectAfter.position.x - cueBefore.position.x,
  );
  // Unless something else turns it first.
  const settled = cue.slice(next).find((s) => s.ball.motion !== 'sliding');
  const undisturbed = !result.events.some(
    (e) =>
      e.time > time &&
      e.time < (settled?.start ?? 0) &&
      (e.type === 'cushion' ? e.ball === CUE_BALL : e.type === 'contact'),
  );
  const outgoing = heading(objectAfter.velocity);
  return {
    time,
    at: cueBefore.position,
    cueBefore,
    cueAfter,
    objectAfter,
    cut: angleBetween(incoming, centres),
    thrown: angleBetween(outgoing, centres),
    separation: angleBetween(outgoing, heading(cueAfter.velocity)),
    deflection:
      undisturbed && settled?.ball.motion === 'rolling'
        ? angleBetween(incoming, heading(settled.ball.velocity))
        : undefined,
  };
}

function describeCushion(result: ShotResult, config: PhysicsConfig): LabCushion | undefined {
  const hit = result.events.find((e) => e.type === 'cushion' && e.ball === CUE_BALL);
  const path = result.paths[0];
  if (hit?.type !== 'cushion' || !path) return undefined;
  const next = path.findIndex((s) => s.start === hit.time);
  const [last, following] = [path[next - 1], path[next]];
  if (!last || !following) return undefined;
  const before = ballAt([last], hit.time, config);
  const after = following.ball;
  const { x, y } = before.position;
  const { noses, pockets } = tableShape(config.table);
  // Which way the cushion faces where the ball touches it.
  let square: Vec2;
  if (hit.part === 'nose') {
    const depth = (n: Nose) => (x - n.from.x) * n.normal.x + (y - n.from.y) * n.normal.y;
    square = noses.reduce((a, b) => (depth(b) < depth(a) ? b : a)).normal;
  } else {
    square = pockets
      .flatMap((p) => p.jaws)
      .map(({ centre }) => ({ x: x - centre.x, y: y - centre.y }))
      .reduce((a, b) => (Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a));
  }
  const angle = (v: Vec2, sign: 1 | -1) =>
    Math.atan2(v.x * square.y - v.y * square.x, sign * (v.x * square.x + v.y * square.y));
  const [angleIn, angleOut] = [angle(before.velocity, -1), angle(after.velocity, 1)];
  return {
    time: hit.time,
    part: hit.part,
    before,
    after,
    angleIn: Math.abs(angleIn),
    angleOut: angleIn < 0 ? -angleOut : angleOut,
  };
}

/** True if the object ball would be placed on top of the cue ball. */
export const overlaps = (config: PhysicsConfig, start: Vec2, object: Ball): boolean =>
  gapBetween(ballAtRest(CUE_BALL, config.cueBall, start), object) < 0;

/** What became of the object balls. */
export interface LabTally {
  /** In the order they dropped. */
  readonly potted: readonly string[];
  /** How many met a cushion or jaw. */
  readonly reachedCushion: number;
}

export function tally({ events }: ShotResult): LabTally {
  const potted = events.flatMap((e) => (e.type === 'pot' && e.ball !== CUE_BALL ? [e.ball] : []));
  const bounced = events.flatMap((e) =>
    e.type === 'cushion' && e.ball !== CUE_BALL ? [e.ball] : [],
  );
  return { potted, reachedCushion: new Set(bounced).size };
}

export function playLabShot(
  config: PhysicsConfig,
  start: Vec2,
  shot: Shot,
  objects: readonly Ball[] = [],
): LabShot {
  const cue = ballAtRest(CUE_BALL, config.cueBall, start);
  const result = simulate(config, [cue, ...objects], shot);
  const launch = strike(cue, shot, config.cue);
  const path = result.paths[0];
  const final = result.finalBalls[0];
  if (!path || !final) throw new Error('The cue ball always has a path');
  const slides = path.slice(0, 1).filter((s) => s.ball.motion === 'sliding');
  const slideTime = slides[0]?.duration ?? 0;
  const slideEnd = ballAt(slides[0] ? slides : path, slideTime, config);
  const traces = result.paths.map((p) => tracePath(p, config));
  return {
    result,
    path,
    launch,
    final,
    duration: result.duration,
    slideTime,
    slideDistance: lengthOf([...tracePath(slides, config), slideEnd.position]),
    slideEndSpeed: speed(slideEnd),
    distance: lengthOf(traces[0] ?? []),
    squirt: squirtAngle(shot.side, config.cueBall.mass, config.cue),
    traces,
    contact: describeContact(result, config),
    cushion: describeCushion(result, config),
  };
}

/** How fast the surface turns along the direction of travel. Equals the ball's speed when rolling. */
export function rollSpeed(ball: Ball): number {
  const v = speed(ball);
  if (v === 0) return 0;
  const u = slip(ball);
  return v - (u.x * ball.velocity.x + u.y * ball.velocity.y) / v;
}
