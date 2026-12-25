import { spinEnergy, withMotion, type Ball, type Vec2 } from './ball';
import { GENTLE } from './ballCollision';
import type { PhysicsConfig } from './config';
import { noseSlope } from './table';

export type CushionImpactConfig = Pick<PhysicsConfig, 'cushion' | 'cloth' | 'table'>;

// Numerical settings.

/** Steps in which the ball is brought to a halt against the cushion. */
const STEPS = 30;
/** Steps are this much finer while a surface is close to gripping, where most error arises. */
const FINER = 8;
/** "Close to gripping" is a slip of less than this many full steps' change of speed. */
const CLOSE = 3;
/** Friction fades out when slip is below this fraction of a step's change. */
const GRIP = 0.4;

/**
 * PHY-14: a ball meeting a cushion or jaw, after Mathavan, Jackson & Parkin (2010).
 *
 * The nose touches the ball above its centre, so it presses the ball into the cloth while pushing
 * it back. The ball rubs against both, and the directions in which it slips change during the
 * impact, so the impulse is applied little by little: first until the ball stops approaching, then
 * until the cushion has given back the fraction e² of the work done on it.
 *
 * `into` is the unit vector pointing squarely into the cushion. A ball that is moving away is
 * returned unchanged.
 */
export function bounce(
  ball: Ball,
  into: Vec2,
  { cushion, cloth, table }: CushionImpactConfig,
  steps = STEPS,
): Ball {
  const { velocity, spin, radius: r } = ball;
  const approach = velocity.x * into.x + velocity.y * into.y;
  if (approach < 0) return ball;
  const sin = noseSlope(r, table.noseHeight);
  const cos = Math.sqrt(1 - sin * sin);

  // Axes: x along the cushion, y into it, z up. Spins are held as surface speeds, R·ω.
  let vx = velocity.x * into.y - velocity.y * into.x;
  let vy = approach;
  let wx = r * (spin.x * into.y - spin.y * into.x);
  let wy = r * (spin.x * into.x + spin.y * into.y);
  let wz = r * spin.z;

  if (approach > 0) {
    // The approach speed falls steadily as impulse builds up, so it measures out the steps.
    const full = approach / steps;
    const fine = full / FINER;
    let fade = GRIP * full;
    let leastSlip = 0;
    // Changes per unit of normal impulse (per unit mass), found by `rates`.
    let [dvx, dvy, dwx, dwy, dwz] = [0, 0, 0, 0, 0];
    const rates = (vx: number, vy: number, wx: number, wy: number, wz: number) => {
      const noseX = vx + wy * sin - wz * cos;
      const noseY = wx - vy * sin;
      const clothX = vx - wy;
      const clothY = vy + wx;
      const noseSlip = Math.sqrt(noseX * noseX + noseY * noseY);
      const clothSlip = Math.sqrt(clothX * clothX + clothY * clothY);
      leastSlip = Math.min(noseSlip, clothSlip);
      // Full friction against the slip. It fades out when slip is tiny, which lets the surfaces
      // grip instead of jittering back and forth.
      const nose = cushion.friction / Math.max(fade, noseSlip);
      const fx = nose * noseX;
      const fy = nose * noseY;
      const press = Math.max(0, sin + fy * cos);
      const bed = (press * cloth.slidingFriction) / Math.max(fade, clothSlip);
      const gx = bed * clothX;
      const gy = bed * clothY;
      dvx = -fx - gx;
      dvy = -cos + sin * fy - gy;
      dwx = -2.5 * (fy + gy);
      dwy = -2.5 * (fx * sin - gx);
      dwz = 2.5 * fx * cos;
    };
    let stored = 0;
    let returned = false;
    while (!returned) {
      // Midpoint rule: rates halfway through the step, estimated from those at its start.
      rates(vx, vy, wx, wy, wz);
      const compressing = vy > 0;
      let step = full;
      if (leastSlip < CLOSE * full) {
        step = fine;
        fade = GRIP * fine;
        rates(vx, vy, wx, wy, wz);
      }
      if (compressing) step = Math.min(step, vy);
      const half = (-0.5 * step) / dvy;
      rates(vx + half * dvx, vy - 0.5 * step, wx + half * dwx, wy + half * dwy, wz + half * dwz);
      fade = GRIP * full;
      if (dvy >= 0) throw new Error('Friction too strong for a ball to leave the cushion');
      let impulse = -step / dvy;
      const work = impulse * cos * Math.abs(vy - 0.5 * step);
      if (compressing) {
        stored += work;
      } else if (work < stored) {
        stored -= work;
      } else {
        // Only part of this step: that which gives back the work remaining.
        const c = stored / (impulse * cos);
        impulse *= (2 * c) / (Math.sqrt(vy * vy + 2 * step * c) - vy);
        returned = true;
      }
      const stopped = compressing && step === vy;
      if (stopped) stored *= cushion.restitution ** 2;
      vx += impulse * dvx;
      vy = stopped ? 0 : vy + impulse * dvy;
      wx += impulse * dwx;
      wy += impulse * dwy;
      wz += impulse * dwz;
    }
  }

  let parting = -vy;
  let keep = 1;
  if (parting < GENTLE) {
    // PHY-18: as between balls, part at a minimum speed and pay for it out of spin.
    const spare = spinEnergy({ x: wx / r, y: wy / r, z: wz / r }, ball) / 2;
    const perSpeed = 0.5 * ball.mass;
    const boosted = Math.min(GENTLE, Math.sqrt(parting * parting + spare / perSpeed));
    if (spare > 0) keep = Math.sqrt(1 - (perSpeed * (boosted ** 2 - parting ** 2)) / (2 * spare));
    parting = boosted;
  }
  const k = keep / r;
  return withMotion({
    ...ball,
    velocity: { x: vx * into.y - parting * into.x, y: -vx * into.x - parting * into.y },
    spin: {
      x: k * (wx * into.y + wy * into.x),
      y: k * (wy * into.y - wx * into.x),
      z: k * wz,
    },
  });
}
