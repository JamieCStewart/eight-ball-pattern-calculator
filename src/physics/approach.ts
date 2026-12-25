import { firstDescent } from './polynomial';

/** Gaps below this (m) are rounding error: the things are touching. Numerical, not physical. */
const TOUCHING = 1e-12;

/**
 * PHY-16: when something at (dx, dy), with steady acceleration (ax, ay), next comes within `target`
 * of the origin. Infinity if not within `horizon`.
 */
export function timeToDistance(
  dx: number,
  dy: number,
  vx: number,
  vy: number,
  ax: number,
  ay: number,
  target: number,
  horizon: number,
): number {
  const [hx, hy] = [0.5 * ax, 0.5 * ay];
  const v = Math.hypot(vx, vy);
  const halfA = Math.hypot(hx, hy);
  if (v === 0 && halfA === 0) return Infinity;
  const distance = Math.hypot(dx, dy);
  if (distance - target > (v + halfA * horizon) * horizon) return Infinity;
  const closing = dx * vx + dy * vy;
  const curvature = vx * vx + vy * vy + 2 * (dx * hx + dy * hy);
  let excess = (distance - target) * (distance + target);
  if (distance - target <= TOUCHING) {
    // Touching. If they are being pressed together they meet now; otherwise they part, and meet
    // again only on returning to their present distance.
    if (closing < 0 || (closing === 0 && curvature < 0)) return 0;
    excess = 0;
  }
  // (Distance)² − target², which is a quartic in time.
  return firstDescent(
    [excess, 2 * closing, curvature, 2 * (vx * hx + vy * hy), hx * hx + hy * hy],
    horizon,
  );
}

/** Further behind a line than this (m) is no rounding error: it is somewhere the line isn't. */
const BEHIND = 1e-9;

/**
 * The same for a straight line: when a gap, changing with steady acceleration, next closes to zero.
 * Something well behind the line, as a ball in the mouth of a pocket is behind the noses, can only
 * meet it after first coming out in front.
 */
export function timeToLine(gap: number, v: number, a: number, horizon: number): number {
  if (gap <= TOUCHING && gap > -BEHIND) {
    if (v < 0 || (v === 0 && a < 0)) return 0;
    gap = 0;
  }
  if (v >= 0 && a >= 0) return Infinity;
  return firstDescent([gap, v, 0.5 * a], horizon);
}
