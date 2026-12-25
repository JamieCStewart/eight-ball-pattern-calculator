import { CUE_BALL, type Ball, type Motion } from './ball';
import { collide, gapBetween, timeToContact } from './ballCollision';
import type { PhysicsConfig } from './config';
import { strike, type Shot } from './cueStrike';
import { advance, ballAt, timeToTransition, transition, type Segment } from './motion';

export type ShotEvent =
  | { readonly type: 'contact'; readonly time: number; readonly balls: readonly [string, string] }
  | {
      readonly type: 'transition';
      readonly time: number;
      readonly ball: string;
      readonly to: Motion;
    }
  | { readonly type: 'stop'; readonly time: number };

export interface ShotResult {
  /** In time order. The last is always `stop`, when every ball is at rest. */
  readonly events: readonly ShotEvent[];
  readonly finalBalls: readonly Ball[];
  readonly duration: number;
  /** Each ball's movement, in the order the balls were given. */
  readonly paths: readonly (readonly Segment[])[];
  /** Exact state of every ball at time `t`. */
  positionAt(t: number): Ball[];
}

/** PHY-18: far more events than any real shot needs. */
export const MAX_EVENTS = 100_000;

/** Balls placed closer than this (m) are an error in the caller, not rounding. */
const OVERLAP_LIMIT = 1e-9;

/** Play a shot: strike the cue ball, then run until every ball is at rest. */
export function simulate(config: PhysicsConfig, balls: readonly Ball[], shot: Shot): ShotResult {
  if (!balls.some((b) => b.id === CUE_BALL)) throw new Error('There is no cue ball to strike');
  return run(
    config,
    balls.map((b) => (b.id === CUE_BALL ? strike(b, shot, config.cue) : b)),
  );
}

interface Track {
  /** State at `since`; it follows from this until the ball's next event. */
  ball: Ball;
  since: number;
  /** When its kind of motion ends, if nothing hits it first. */
  until: number;
  readonly path: Segment[];
}

function validate(balls: readonly Ball[]): void {
  if (new Set(balls.map((b) => b.id)).size !== balls.length) throw new Error('Ball ids repeat');
  balls.forEach((a, i) => {
    const { position: p, velocity: v, spin: w } = a;
    if (![p.x, p.y, v.x, v.y, w.x, w.y, w.z].every(Number.isFinite)) {
      throw new Error(`Ball ${a.id} has a state that is not a finite number`);
    }
    for (const b of balls.slice(i + 1)) {
      if (gapBetween(a, b) < -OVERLAP_LIMIT) throw new Error(`Balls ${a.id} and ${b.id} overlap`);
    }
  });
}

/** PHY-16: find the next event exactly, resolve it, repeat. Balls may already be moving. */
export function run(
  config: PhysicsConfig,
  balls: readonly Ball[],
  maxEvents = MAX_EVENTS,
): ShotResult {
  validate(balls);
  const events: ShotEvent[] = [];
  const tracks = balls.map((ball): Track => ({
    ball,
    since: 0,
    until: timeToTransition(ball, config),
    path: [],
  }));
  const pairs = tracks.flatMap((a, i) =>
    tracks.slice(i + 1).map((b) => ({ a, b, time: Infinity })),
  );
  let now = 0;

  const current = (track: Track) =>
    advance(track.ball, Math.min(now, track.until) - track.since, config);
  const change = (track: Track, ball: Ball) => {
    track.path.push({ start: track.since, duration: now - track.since, ball: track.ball });
    track.ball = ball;
    track.since = now;
    track.until = now + timeToTransition(ball, config);
  };
  /** A predicted contact stands until either ball changes course. */
  const predict = (changed: (track: Track) => boolean) => {
    for (const pair of pairs) {
      const { a, b } = pair;
      if (!changed(a) && !changed(b)) continue;
      const horizon = Math.min(a.until, b.until) - now;
      pair.time =
        horizon === Infinity
          ? Infinity
          : now + timeToContact(current(a), current(b), horizon, config);
    }
  };

  predict(() => true);
  for (let count = 0; ; count++) {
    let mover: Track | undefined;
    let meeting: (typeof pairs)[number] | undefined;
    let next = Infinity;
    for (const track of tracks) {
      if (track.until < next) {
        next = track.until;
        mover = track;
      }
    }
    for (const pair of pairs) {
      if (pair.time < next) {
        next = pair.time;
        meeting = pair;
      }
    }
    if (next === Infinity) break;
    if (count >= maxEvents) {
      throw new Error(`The shot did not finish within ${maxEvents} events (t = ${now} s)`);
    }
    now = next;

    if (meeting) {
      const { a, b } = meeting;
      const before = [current(a), current(b)] as const;
      const after = collide(...before, config.ballBall);
      if (after[0] !== before[0]) {
        events.push({ type: 'contact', time: now, balls: [a.ball.id, b.ball.id] });
      }
      change(a, after[0]);
      change(b, after[1]);
      predict((track) => track === a || track === b);
    } else if (mover) {
      const track = mover;
      const ball = transition(track.ball, config);
      events.push({ type: 'transition', time: now, ball: ball.id, to: ball.motion });
      change(track, ball);
      predict((t) => t === track);
    }
  }

  events.push({ type: 'stop', time: now });
  const paths = tracks.map((t) => [
    ...t.path,
    { start: t.since, duration: Infinity, ball: t.ball },
  ]);
  return {
    events,
    finalBalls: tracks.map((t) => t.ball),
    duration: now,
    paths,
    positionAt: (t) => paths.map((path) => ballAt(path, t, config)),
  };
}
