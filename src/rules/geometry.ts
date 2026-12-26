import type { Ball, Vec2 } from '../physics/ball';
import type { TableConfig } from '../physics/config';
import type { Segment } from '../physics/motion';

/**
 * Balls, or a ball and a cushion, closer than this (m) count as touching: a referee could see no
 * gap. A judgement, not physics.
 */
export const TOUCHING = 5e-5;

/** Overlaps smaller than this (m) are rounding error. */
const ROUNDING = 1e-12;

/** PHY-7: seen from above, the distance between the centres of two balls that touch. */
export const contactDistance = (a: Ball, b: Ball): number => 2 * Math.sqrt(a.radius * b.radius);

/** Whether two balls touch, with the first at `at`. */
export const isTouching = (a: Ball, at: Vec2, b: Ball): boolean =>
  Math.hypot(b.position.x - at.x, b.position.y - at.y) - contactDistance(a, b) <= TOUCHING;

export const inPlay = (ball: Ball): boolean => ball.motion !== 'potted';

/**
 * The furthest a ball gets in the direction of the unit vector `along` between two times, measured
 * from the origin. A path may curve back between events, so its ends are not enough.
 */
export function furthest(
  path: readonly Segment[],
  along: Vec2,
  from = -Infinity,
  to = Infinity,
): number {
  const measure = (v: Vec2) => v.x * along.x + v.y * along.y;
  let most = -Infinity;
  path.forEach(({ start, duration, ball }, i) => {
    const next = path[i + 1];
    if (start > to || start + duration <= from) return;
    const p = measure(ball.position);
    most = Math.max(most, p);
    // The last piece of any path is at rest, and one that starts as time runs out has no length.
    if (!next || start >= to || duration === 0) return;
    const end = measure(next.ball.position);
    most = Math.max(most, end);
    // Acceleration is constant within a piece, so its ends and first velocity say it all.
    const v = measure(ball.velocity);
    const a = (2 * (end - p - v * duration)) / duration ** 2;
    const turn = -v / a;
    if (a < 0 && turn > 0 && turn < duration) most = Math.max(most, p + (v * turn) / 2);
  });
  return most;
}

/**
 * RUL-10: put a ball on the eight-ball spot, else as near it as possible on the centre line towards
 * the top cushion, else towards the bottom cushion.
 */
export function respot(ball: Ball, others: readonly Ball[], table: TableConfig): Ball {
  const y = table.width / 2;
  const obstacles = others.filter(inPlay).flatMap((b) => {
    const half = contactDistance(ball, b) ** 2 - (b.position.y - y) ** 2;
    return half > 0 ? [{ x: b.position.x, reach: Math.sqrt(half) }] : [];
  });
  for (const way of [1, -1]) {
    let x = table.eightBallSpotX;
    for (;;) {
      const blocker = obstacles.find((o) => Math.abs(o.x - x) < o.reach - ROUNDING);
      if (!blocker) break;
      x = blocker.x + way * blocker.reach;
    }
    if (x < ball.radius || x > table.length - ball.radius) continue;
    return {
      ...ball,
      position: { x, y },
      velocity: { x: 0, y: 0 },
      spin: { x: 0, y: 0, z: 0 },
      motion: 'stationary',
    };
  }
  throw new Error('There is no room on the centre line to re-spot the ball');
}
