import { timeToDistance, timeToLine } from './approach';
import { CUE_BALL, potted, type Ball, type Motion, type Vec2 } from './ball';
import { collide, gapBetween, timeToContact } from './ballCollision';
import type { PhysicsConfig } from './config';
import { strike, type Shot } from './cueStrike';
import { bounce } from './cushionCollision';
import {
  acceleration,
  advance,
  ballAt,
  timeToTransition,
  transition,
  type Segment,
} from './motion';
import { isSealed, onTable, reach, tableShape, type PocketId, type TableShape } from './table';

export type ShotEvent =
  | { readonly type: 'contact'; readonly time: number; readonly balls: readonly [string, string] }
  | {
      readonly type: 'cushion';
      readonly time: number;
      readonly ball: string;
      /** The straight cushion, or a curved jaw of a pocket. */
      readonly part: 'nose' | 'jaw';
      /** Unit vector from the cushion towards the ball, seen from above. */
      readonly normal: Vec2;
    }
  | {
      readonly type: 'pot';
      readonly time: number;
      readonly ball: string;
      readonly pocket: PocketId;
    }
  | {
      readonly type: 'transition';
      readonly time: number;
      readonly ball: string;
      readonly to: Motion;
    }
  | { readonly type: 'stop'; readonly time: number };

export interface ShotResult {
  /** In time order. The last is always `stop`, when every ball is at rest or potted. */
  readonly events: readonly ShotEvent[];
  /** Every ball given, including those now potted. */
  readonly finalBalls: readonly Ball[];
  readonly duration: number;
  /** Each ball's movement, in the order the balls were given. */
  readonly paths: readonly (readonly Segment[])[];
  /** Exact state of every ball at time `t`. */
  positionAt(t: number): Ball[];
}

/** PHY-18: far more events than any real shot needs. */
export const MAX_EVENTS = 100_000;

/** Balls placed closer than this (m) to each other or a cushion are an error in the caller, not rounding. */
const OVERLAP_LIMIT = 1e-9;

/** Play a shot: strike the cue ball, then run until every ball is at rest. */
export function simulate(config: PhysicsConfig, balls: readonly Ball[], shot: Shot): ShotResult {
  if (!balls.some((b) => b.id === CUE_BALL && b.motion !== 'potted'))
    throw new Error('There is no cue ball to strike');
  return run(
    config,
    balls.map((b) => (b.id === CUE_BALL ? strike(b, shot, config.cue) : b)),
  );
}

/** Something fixed that a ball can meet. */
type Edge =
  | { readonly type: 'nose'; readonly into: Vec2 }
  | { readonly type: 'jaw'; readonly centre: Vec2 }
  | { readonly type: 'drop'; readonly pocket: PocketId };

/** PHY-16: the first cushion, jaw or drop edge a ball meets within its present kind of motion. */
function nextEdge(
  ball: Ball,
  horizon: number,
  shape: TableShape,
  config: PhysicsConfig,
): { time: number; edge: Edge | undefined } {
  let time = horizon;
  let edge: Edge | undefined;
  // Neither moves, so neither can meet anything.
  if (horizon === Infinity || ball.motion === 'spinning') return { time: Infinity, edge };
  const { position: p, velocity: v } = ball;
  const a = acceleration(ball, config);
  const ballReach = reach(ball.radius, config.table.noseHeight);
  for (const { from, to, normal: n } of shape.noses) {
    const gap = (p.x - from.x) * n.x + (p.y - from.y) * n.y - ballReach;
    const t = timeToLine(gap, v.x * n.x + v.y * n.y, a.x * n.x + a.y * n.y, time);
    if (t >= time) continue;
    // The nose is only as long as it is. Past its ends, it is the jaws that the ball meets.
    const x = p.x + (v.x + 0.5 * a.x * t) * t;
    const y = p.y + (v.y + 0.5 * a.y * t) * t;
    const [lx, ly] = [to.x - from.x, to.y - from.y];
    const along = (x - from.x) * lx + (y - from.y) * ly;
    if (along < 0 || along > lx * lx + ly * ly) continue;
    time = t;
    edge = { type: 'nose', into: { x: -n.x, y: -n.y } };
  }
  const meets = (centre: Vec2, distance: number) =>
    timeToDistance(p.x - centre.x, p.y - centre.y, v.x, v.y, a.x, a.y, distance, time);
  for (const { id, jaws, jawRadius, drop } of shape.pockets) {
    for (const { centre } of jaws) {
      const t = meets(centre, jawRadius + ballReach);
      if (t < time) {
        time = t;
        edge = { type: 'jaw', centre };
      }
    }
    const t = meets(drop.centre, drop.radius);
    if (t < time) {
      time = t;
      edge = { type: 'drop', pocket: id };
    }
  }
  return { time: edge ? time : Infinity, edge };
}

/** Unit vector from a ball into the cushion or jaw it has met. */
function intoCushion({ position: p }: Ball, edge: Exclude<Edge, { type: 'drop' }>): Vec2 {
  if (edge.type === 'nose') return edge.into;
  const [dx, dy] = [edge.centre.x - p.x, edge.centre.y - p.y];
  const distance = Math.hypot(dx, dy);
  return { x: dx / distance, y: dy / distance };
}

interface Track {
  /** State at `since`; it follows from this until the ball's next event. */
  ball: Ball;
  since: number;
  /** When its kind of motion ends, if nothing hits it first. */
  until: number;
  /** When it reaches the cushion or pocket it is heading for, if nothing changes first. */
  edgeTime: number;
  edge: Edge | undefined;
  readonly path: Segment[];
}

function validate(
  balls: readonly Ball[],
  config: PhysicsConfig,
  shape: TableShape | undefined,
): void {
  if (new Set(balls.map((b) => b.id)).size !== balls.length) throw new Error('Ball ids repeat');
  balls.forEach((a, i) => {
    const { position: p, velocity: v, spin: w } = a;
    if (![p.x, p.y, v.x, v.y, w.x, w.y, w.z].every(Number.isFinite)) {
      throw new Error(`Ball ${a.id} has a state that is not a finite number`);
    }
    if (a.motion === 'potted') return;
    if (shape && !isSealed(shape, reach(a.radius, config.table.noseHeight))) {
      throw new Error('The pockets leave a way off the table');
    }
    if (shape && !onTable(a, config.table, shape, OVERLAP_LIMIT)) {
      throw new Error(`Ball ${a.id} is not on the table, clear of the cushions`);
    }
    for (const b of balls.slice(i + 1)) {
      if (b.motion !== 'potted' && gapBetween(a, b) < -OVERLAP_LIMIT)
        throw new Error(`Balls ${a.id} and ${b.id} overlap`);
    }
  });
}

/** PHY-16: find the next event exactly, resolve it, repeat. Balls may already be moving. */
export function run(
  config: PhysicsConfig,
  balls: readonly Ball[],
  maxEvents = MAX_EVENTS,
): ShotResult {
  const shape = config.endless ? undefined : tableShape(config.table);
  validate(balls, config, shape);
  const events: ShotEvent[] = [];
  const tracks = balls.map((ball): Track => ({
    ball,
    since: 0,
    until: timeToTransition(ball, config),
    edgeTime: Infinity,
    edge: undefined,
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
  /** A prediction stands until a ball involved changes course. */
  const predict = (changed: (track: Track) => boolean) => {
    for (const track of tracks) {
      if (!shape || !changed(track)) continue;
      const { time, edge } = nextEdge(current(track), track.until - now, shape, config);
      track.edgeTime = now + time;
      track.edge = edge;
    }
    for (const pair of pairs) {
      const { a, b } = pair;
      if (!changed(a) && !changed(b)) continue;
      if (a.ball.motion === 'potted' || b.ball.motion === 'potted') {
        pair.time = Infinity;
        continue;
      }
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
    let edge: Edge | undefined;
    let meeting: (typeof pairs)[number] | undefined;
    let next = Infinity;
    for (const track of tracks) {
      if (track.until < next) {
        next = track.until;
        mover = track;
        edge = undefined;
      }
      if (track.edgeTime < next) {
        next = track.edgeTime;
        mover = track;
        edge = track.edge;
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
    } else if (mover && edge) {
      const track = mover;
      const before = current(track);
      const { id } = before;
      let after: Ball;
      if (edge.type === 'drop') {
        after = potted(before);
        events.push({ type: 'pot', time: now, ball: id, pocket: edge.pocket });
      } else {
        const into = intoCushion(before, edge);
        after = bounce(before, into, config);
        if (after !== before) {
          const normal = { x: -into.x, y: -into.y };
          events.push({ type: 'cushion', time: now, ball: id, part: edge.type, normal });
        }
      }
      change(track, after);
      predict((t) => t === track);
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
