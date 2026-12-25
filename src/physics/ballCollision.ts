import { withMotion, type Ball, type Vec3 } from './ball';
import type { BallBallConfig } from './config';
import { acceleration, type MotionConfig } from './motion';
import { firstDescent } from './polynomial';

/**
 * PHY-7: distance between centres, seen from above, when two balls touch. Both rest on the bed,
 * so centres of unequal balls are at different heights and this is less than R₁ + R₂.
 */
export const contactDistance = (a: Ball, b: Ball): number => 2 * Math.sqrt(a.radius * b.radius);

/** Seen from above, the gap between two balls. Negative if they overlap. */
export const gapBetween = (a: Ball, b: Ball): number =>
  Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y) - contactDistance(a, b);

// Numerical settings, not physical constants (SPEC PHY-18).

/** Gaps below this (m) are rounding error: the balls are touching. */
const TOUCHING = 1e-12;
/**
 * Balls part at no less than this speed (m/s). One ball pushing steadily on another is really a
 * lasting contact, but here it is a series of impacts, and without a minimum they would come ever
 * faster and never end.
 */
export const GENTLE = 1e-3;

/**
 * PHY-16: time until two balls next meet, or Infinity if they don't within `horizon`, during which
 * neither may change its kind of motion.
 */
export function timeToContact(a: Ball, b: Ball, horizon: number, config: MotionConfig): number {
  const aa = acceleration(a, config);
  const ab = acceleration(b, config);
  const [dx, dy] = [b.position.x - a.position.x, b.position.y - a.position.y];
  const [vx, vy] = [b.velocity.x - a.velocity.x, b.velocity.y - a.velocity.y];
  const [ax, ay] = [0.5 * (ab.x - aa.x), 0.5 * (ab.y - aa.y)];
  const v = Math.hypot(vx, vy);
  const halfA = Math.hypot(ax, ay);
  if (v === 0 && halfA === 0) return Infinity;

  const distance = Math.hypot(dx, dy);
  const target = contactDistance(a, b);
  if (distance - target > (v + halfA * horizon) * horizon) return Infinity;
  const closing = dx * vx + dy * vy;
  const curvature = vx * vx + vy * vy + 2 * (dx * ax + dy * ay);
  let excess = (distance - target) * (distance + target);
  if (distance - target <= TOUCHING) {
    // Touching. If they are being pressed together they meet now; otherwise they part, and meet
    // again only on returning to their present distance.
    if (closing < 0 || (closing === 0 && curvature < 0)) return 0;
    excess = 0;
  }
  // (Distance between centres)² − target², which is a quartic in time.
  return firstDescent(
    [excess, 2 * closing, curvature, 2 * (vx * ax + vy * ay), ax * ax + ay * ay],
    horizon,
  );
}

/**
 * PHY-13: impact of two touching balls of any size and mass, with Coulomb friction between them.
 * Friction either opposes slip throughout, or stops it, whichever takes less.
 * The line of centres is treated as level, and any vertical motion is taken up by the bed (PHY-1).
 * Balls that are moving apart are returned unchanged.
 */
export function collide(a: Ball, b: Ball, config: BallBallConfig): readonly [Ball, Ball] {
  const [dx, dy] = [b.position.x - a.position.x, b.position.y - a.position.y];
  const distance = Math.hypot(dx, dy);
  const [nx, ny] = [dx / distance, dy / distance];
  const [vx, vy] = [a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y];
  const approach = vx * nx + vy * ny;
  if (approach < 0) return [a, b];

  const reducedMass = 1 / (1 / a.mass + 1 / b.mass);
  let parting = config.restitution * approach;

  // Slip of a's surface over b's: sideways (to the left of the normal) and upwards.
  const sideSlip = vy * nx - vx * ny + a.radius * a.spin.z + b.radius * b.spin.z;
  const upSlip =
    a.radius * (a.spin.x * ny - a.spin.y * nx) + b.radius * (b.spin.x * ny - b.spin.y * nx);
  const slip = Math.hypot(sideSlip, upSlip);
  const { floor, extra, decay } = config.friction;
  const friction = floor + extra * Math.exp(-decay * slip);
  const limit = friction * reducedMass * (approach + parting);
  const toStopSlip = (2 / 7) * reducedMass * slip;
  const perSlip = slip === 0 ? 0 : -Math.min(limit, toStopSlip) / slip;
  const side = perSlip * sideSlip;
  const up = perSlip * upSlip;
  // Friction turns both balls the same way, by the same angular impulse per unit radius.
  const spun = (ball: Ball): Vec3 => {
    const turn = 2.5 / (ball.mass * ball.radius);
    return {
      x: ball.spin.x + turn * up * ny,
      y: ball.spin.y - turn * up * nx,
      z: ball.spin.z + turn * side,
    };
  };
  const spins = [spun(a), spun(b)] as const;

  let keep = 1;
  if (parting < GENTLE) {
    // The extra parting speed is paid for from spin, so that energy never increases, and by no
    // more than half of it.
    const available = spinEnergy(a, spins[0]) + spinEnergy(b, spins[1]);
    const lossless = approach * approach;
    parting = Math.max(parting, Math.min(GENTLE, Math.sqrt(lossless + available / reducedMass)));
    const gained = 0.5 * reducedMass * (parting * parting - lossless);
    if (gained > 0) keep = Math.sqrt(1 - gained / available);
  }

  const normal = reducedMass * (approach + parting);
  const [jx, jy] = [-normal * nx - side * ny, -normal * ny + side * nx];
  const after = (ball: Ball, sign: 1 | -1, spin: Vec3): Ball =>
    withMotion({
      ...ball,
      velocity: {
        x: ball.velocity.x + (sign * jx) / ball.mass,
        y: ball.velocity.y + (sign * jy) / ball.mass,
      },
      spin: { x: keep * spin.x, y: keep * spin.y, z: keep * spin.z },
    });
  return [after(a, 1, spins[0]), after(b, -1, spins[1])];
}

const spinEnergy = (ball: Ball, w: Vec3): number =>
  0.2 * ball.mass * ball.radius ** 2 * (w.x ** 2 + w.y ** 2 + w.z ** 2);
