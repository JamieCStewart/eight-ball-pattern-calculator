import type { Ball, Vec2 } from './ball';
import type { PocketConfig, TableConfig } from './config';

/** Seen from the baulk end looking up the table, so "right" is y = 0. */
export type PocketId =
  'baulk-right' | 'middle-right' | 'top-right' | 'top-left' | 'middle-left' | 'baulk-left';

/** A straight cushion nose. It ends where the jaws start to curve away. */
export interface Nose {
  readonly from: Vec2;
  readonly to: Vec2;
  /** Unit vector pointing onto the table. */
  readonly normal: Vec2;
}

export interface Jaw {
  readonly centre: Vec2;
  /** Where the jaw meets the straight nose, which it continues without a corner. */
  readonly join: Vec2;
}

export interface Pocket {
  readonly id: PocketId;
  readonly jaws: readonly [Jaw, Jaw];
  readonly jawRadius: number;
  /** A ball is potted when its centre enters this circle. */
  readonly drop: { readonly centre: Vec2; readonly radius: number };
}

/** The parts of the table a ball can meet, in order anticlockwise from the baulk-right corner. */
export interface TableShape {
  readonly noses: readonly Nose[];
  readonly pockets: readonly Pocket[];
}

/** PHY-15: distance along the cushion line from the corner, or middle, to where the nose ends. */
export function noseEnd(kind: 'corner' | 'middle', { opening, jawRadius }: PocketConfig): number {
  // The opening is the narrowest gap between the jaws, whose centres lie a jaw radius behind the
  // nose lines.
  return kind === 'middle'
    ? opening / 2 + jawRadius
    : (opening + 2 * jawRadius) / Math.SQRT2 - jawRadius;
}

export function tableShape(table: TableConfig): TableShape {
  const { length: l, width: w, cornerPocket, middlePocket } = table;
  const c = noseEnd('corner', cornerPocket);
  const m = noseEnd('middle', middlePocket);
  /** `into` is the unit vector from the pocket onto the table. */
  const pocket = (
    id: PocketId,
    { jawRadius, dropOffset, dropRadius }: PocketConfig,
    at: Vec2,
    into: Vec2,
    jaws: readonly [Jaw, Jaw],
  ): Pocket => {
    const back = dropRadius - dropOffset;
    const centre = { x: at.x - into.x * back, y: at.y - into.y * back };
    return { id, jaws, jawRadius, drop: { centre, radius: dropRadius } };
  };
  const corner = (id: PocketId, x: number, y: number): Pocket => {
    const [sx, sy] = [x === 0 ? 1 : -1, y === 0 ? 1 : -1];
    const r = cornerPocket.jawRadius;
    return pocket(id, cornerPocket, { x, y }, { x: sx * Math.SQRT1_2, y: sy * Math.SQRT1_2 }, [
      { centre: { x: x - sx * r, y: y + sy * c }, join: { x, y: y + sy * c } },
      { centre: { x: x + sx * c, y: y - sy * r }, join: { x: x + sx * c, y } },
    ]);
  };
  const middle = (id: PocketId, y: number): Pocket => {
    const sy = y === 0 ? 1 : -1;
    const jaw = (x: number): Jaw => ({
      centre: { x, y: y - sy * middlePocket.jawRadius },
      join: { x, y },
    });
    return pocket(id, middlePocket, { x: l / 2, y }, { x: 0, y: sy }, [
      jaw(l / 2 - m),
      jaw(l / 2 + m),
    ]);
  };
  const nose = (x1: number, y1: number, x2: number, y2: number, x: number, y: number): Nose => ({
    from: { x: x1, y: y1 },
    to: { x: x2, y: y2 },
    normal: { x, y },
  });
  return {
    noses: [
      nose(c, 0, l / 2 - m, 0, 0, 1),
      nose(l / 2 + m, 0, l - c, 0, 0, 1),
      nose(l, c, l, w - c, -1, 0),
      nose(l - c, w, l / 2 + m, w, 0, -1),
      nose(l / 2 - m, w, c, w, 0, -1),
      nose(0, w - c, 0, c, 1, 0),
    ],
    pockets: [
      corner('baulk-right', 0, 0),
      middle('middle-right', 0),
      corner('top-right', l, 0),
      corner('top-left', l, w),
      middle('middle-left', w),
      corner('baulk-left', 0, w),
    ],
  };
}

/** Sine of the angle at which the line from the ball's centre up to the nose slopes. */
export function noseSlope(radius: number, noseHeight: number): number {
  const sine = (noseHeight - radius) / radius;
  if (!(Math.abs(sine) < 1)) throw new Error('The cushion nose does not reach the ball');
  return sine;
}

/**
 * PHY-14: seen from above, the distance from a ball's centre to the nose when they touch. The nose
 * is above the centre of the ball, so this is less than R.
 */
export const reach = (radius: number, noseHeight: number): number =>
  radius * Math.sqrt(1 - noseSlope(radius, noseHeight) ** 2);

const apart = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Closest a ball at `p` is to any cushion or jaw. Negative if it is inside one. */
export function cushionGap(p: Vec2, ballReach: number, shape: TableShape): number {
  let gap = Infinity;
  for (const { from, to, normal } of shape.noses) {
    const along = (p.x - from.x) * (to.x - from.x) + (p.y - from.y) * (to.y - from.y);
    if (along < 0 || along > apart(from, to) ** 2) continue;
    gap = Math.min(gap, (p.x - from.x) * normal.x + (p.y - from.y) * normal.y - ballReach);
  }
  for (const { jaws, jawRadius } of shape.pockets) {
    for (const { centre } of jaws) gap = Math.min(gap, apart(p, centre) - jawRadius - ballReach);
  }
  return gap;
}

/** How far `p` is outside the nearest drop edge. Negative if a ball there has been potted. */
export const dropGap = (p: Vec2, shape: TableShape): number =>
  Math.min(...shape.pockets.map(({ drop }) => apart(p, drop.centre) - drop.radius));

function insideConvex(p: Vec2, corners: readonly Vec2[]): boolean {
  let [left, right] = [false, false];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length] ?? a;
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross > 0) left = true;
    if (cross < 0) right = true;
  });
  return !(left && right);
}

/**
 * True if a ball's centre is somewhere it could have got to in play: clear of cushions and drop
 * edges to within `tolerance`, and either between the noses or in the mouth of a pocket.
 */
export function onTable(
  ball: Ball,
  table: TableConfig,
  shape: TableShape,
  tolerance: number,
): boolean {
  const p = ball.position;
  if (cushionGap(p, reach(ball.radius, table.noseHeight), shape) < -tolerance) return false;
  if (dropGap(p, shape) < -tolerance) return false;
  if (p.x >= 0 && p.x <= table.length && p.y >= 0 && p.y <= table.width) return true;
  // The sides of this outline from the jaws to the drop are covered by the jaws and the drop
  // circle, so no ball can cross them without bouncing or being potted.
  return shape.pockets.some(({ jaws: [a, b], drop }) =>
    insideConvex(p, [a.join, a.centre, drop.centre, b.centre, b.join]),
  );
}

/** True if a ball cannot slip between the jaws and the drop edge and so leave the table. */
export const isSealed = (shape: TableShape, ballReach: number): boolean =>
  shape.pockets.every(({ jaws, jawRadius, drop }) =>
    jaws.every(({ centre }) => apart(centre, drop.centre) < jawRadius + ballReach + drop.radius),
  );
