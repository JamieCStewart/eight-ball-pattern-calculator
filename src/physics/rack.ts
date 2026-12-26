import { ballAtRest, CUE_BALL, type Ball, type Vec2 } from './ball';
import { contactDistance, gapBetween } from './ballCollision';
import type { PhysicsConfig } from './config';
import { between, type Random } from './random';
import { onTable, tableShape } from './table';

export const EIGHT_BALL = 'black';

export type Colour = 'red' | 'yellow' | 'black';

/** Rows from the apex, nearest baulk, to the back. Each runs left to right as the breaker sees it. */
const PATTERN = ['R', 'YR', 'RBY', 'YRYR', 'RYYRY'];
const COLOURS: Record<string, Colour> = { R: 'red', Y: 'yellow', B: 'black' };

/** The colour of an object ball, from an id such as `red-3`. Undefined for any other ball. */
export const colourOf = (id: string): Colour | undefined =>
  Object.values(COLOURS).find((c) => id === c || id.startsWith(`${c}-`));

/**
 * RUL-2: the fifteen object balls, with the black on its spot. A real rack is never perfectly
 * tight, so each other ball is nudged at random. The nudges are too small for any two to overlap.
 */
export function rack(config: PhysicsConfig, random: Random): Ball[] {
  const { table, objectBall, rackGap } = config;
  const pitch = 2 * objectBall.radius + rackGap;
  const count = { red: 0, yellow: 0 };
  return PATTERN.flatMap((row, i) =>
    [...row].map((letter, j) => {
      const colour = COLOURS[letter] ?? 'black';
      // The black is in the middle of the third row.
      let x = table.eightBallSpotX + (i - 2) * pitch * Math.sqrt(0.75);
      let y = table.width / 2 + (i / 2 - j) * pitch;
      if (colour === 'black') return ballAtRest(EIGHT_BALL, objectBall, { x, y });
      const nudge = (rackGap / 2) * Math.sqrt(random());
      const angle = between(random, 0, 2 * Math.PI);
      x += nudge * Math.cos(angle);
      y += nudge * Math.sin(angle);
      return ballAtRest(`${colour}-${++count[colour]}`, objectBall, { x, y });
    }),
  );
}

/** A full table ready to break, with the cue ball at `cue`. */
export const breakPosition = (config: PhysicsConfig, cue: Vec2, random: Random): Ball[] => [
  ballAtRest(CUE_BALL, config.cueBall, cue),
  ...rack(config, random),
];

/** How far from the side cushions a random break is taken, m. */
const BREAK_MARGIN = 0.2;
/** Most by which a random break is off the centre of the apex ball, as a cut. */
const BREAK_ERROR = 0.15;

/** A break from a random spot on the break line, aimed roughly at the apex ball. */
export function randomBreak(
  config: PhysicsConfig,
  random: Random,
): { readonly balls: Ball[]; readonly direction: number } {
  const { breakLineX, width } = config.table;
  const spot = { x: breakLineX, y: between(random, BREAK_MARGIN, width - BREAK_MARGIN) };
  const balls = breakPosition(config, spot, random);
  const [cue, apex] = balls;
  if (!cue || !apex) throw new Error('A break has sixteen balls');
  return { balls, direction: aimAt(cue, apex, between(random, -BREAK_ERROR, BREAK_ERROR)) };
}

/** The cue ball and the first `count` object balls of a rack, scattered anywhere they fit. */
export function scatter(config: PhysicsConfig, count: number, random: Random): Ball[] {
  const { table } = config;
  const shape = tableShape(table);
  const placed: Ball[] = [];
  for (const ball of breakPosition(config, { x: 0, y: 0 }, random).slice(0, count + 1)) {
    let next: Ball;
    do {
      const position = { x: between(random, 0, table.length), y: between(random, 0, table.width) };
      next = { ...ball, position };
    } while (!onTable(next, table, shape, 0) || placed.some((b) => gapBetween(b, next) <= 0));
    placed.push(next);
  }
  return placed;
}

/**
 * The heading that sends the cue ball to meet `target` at a given cut: 0 is full in the face, ±1 the
 * thinnest edge. Squirt and throw are not allowed for.
 */
export function aimAt(cue: Ball, target: Ball, cut = 0): number {
  const [dx, dy] = [target.position.x - cue.position.x, target.position.y - cue.position.y];
  return Math.atan2(dy, dx) + Math.asin((cut * contactDistance(cue, target)) / Math.hypot(dx, dy));
}
