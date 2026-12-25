import { withMotion, type Ball } from './ball';
import type { CueConfig } from './config';

/** Everything a player controls. */
export interface Shot {
  /** Cue heading, radians, anticlockwise from +x. */
  readonly direction: number;
  /** Cue speed at impact, m/s. */
  readonly power: number;
  /** Tip offset / R, + = right-hand side. */
  readonly side: number;
  /** Tip offset / R, + = above centre (topspin), - = screw. */
  readonly follow: number;
}

/** Offsets this close to the limit are on it: a shot aimed exactly there must not miscue. */
const ROUNDING = 1e-12;

export function isMiscue(shot: Shot, cue: CueConfig): boolean {
  return Math.hypot(shot.side, shot.follow) > cue.miscueLimit + ROUNDING;
}

/** PHY-11: angle by which side spin turns the ball. Positive is anticlockwise (right-hand side). */
export function squirtAngle(side: number, ballMass: number, cue: CueConfig): number {
  const c = 1 - side * side;
  return Math.atan((2.5 * side * Math.sqrt(c)) / (1 + ballMass / cue.tipEndMass + 2.5 * c));
}

/** PHY-11, PHY-12: set a stationary ball moving with a level cue. */
export function strike(ball: Ball, shot: Shot, cue: CueConfig): Ball {
  const offset = Math.hypot(shot.side, shot.follow);
  let { side, follow } = shot;
  let retained = 1;
  let glance = 0;
  if (isMiscue(shot, cue)) {
    // The tip grips only as far out as the limit, then skids off. Relative to the cue, the push
    // turns by the extra slope of the ball's surface; only its sideways part matters on the bed.
    side *= cue.miscueLimit / offset;
    follow *= cue.miscueLimit / offset;
    retained = cue.miscueRetention;
    const extraSlope = Math.asin(Math.min(1, offset)) - Math.asin(cue.miscueLimit);
    glance = (extraSlope * shot.side) / offset;
  }

  const speed =
    (retained * 2 * shot.power) /
    (1 + ball.mass / cue.mass + 2.5 * (side * side + follow * follow));
  const topspin = (2.5 * speed * follow) / ball.radius;
  const heading = { x: Math.cos(shot.direction), y: Math.sin(shot.direction) };
  const launch = shot.direction + squirtAngle(side, ball.mass, cue) + glance;
  return withMotion({
    ...ball,
    velocity: { x: speed * Math.cos(launch), y: speed * Math.sin(launch) },
    // Squirt turns the path but not the spin axis, which stays square to the cue.
    spin: {
      x: -topspin * heading.y,
      y: topspin * heading.x,
      z: (2.5 * speed * side) / ball.radius,
    },
  });
}
