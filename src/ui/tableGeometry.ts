import type { TableConfig } from '../physics/config';

/**
 * Shapes for drawing the table, in table coordinates (metres, y up).
 * The nose lines and jaw tips are to scale. Everything behind them is decoration:
 * the real jaw curves and drop edges arrive with the pocket model in Stage 3.
 */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Cushion {
  /** Jaw tips: the two ends of the straight nose. */
  readonly from: Point;
  readonly to: Point;
  /** SVG path of the whole cushion. */
  readonly path: string;
}

export const CUSHION_DEPTH = 0.045;
export const RAIL_WIDTH = 0.115;

type PocketKind = 'corner' | 'middle';

/** How far a jaw recedes along the cushion line by the back of the cushion, and its bulge. */
const JAW = {
  corner: { back: 1.05, bend: 0.65 },
  middle: { back: 0.2, bend: 0.2 },
};

function cushion(from: Point, to: Point, fromKind: PocketKind, toKind: PocketKind): Cushion {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  // Cushions run anticlockwise round the table, so "outwards" is to the right of travel.
  const out = { x: along.y, y: -along.x };
  const at = (origin: Point, alongBy: number, outBy: number) => {
    const x = origin.x + CUSHION_DEPTH * (along.x * alongBy + out.x * outBy);
    const y = origin.y + CUSHION_DEPTH * (along.y * alongBy + out.y * outBy);
    return `${x.toFixed(5)} ${y.toFixed(5)}`;
  };
  const start = JAW[fromKind];
  const end = JAW[toKind];
  const path = [
    `M ${at(from, 0, 0)}`,
    `L ${at(to, 0, 0)}`,
    `Q ${at(to, end.bend, 0.35)} ${at(to, end.back, 1)}`,
    `L ${at(from, -start.back, 1)}`,
    `Q ${at(from, -start.bend, 0.35)} ${at(from, 0, 0)}`,
    'Z',
  ].join(' ');
  return { from, to, path };
}

export function cushions(table: TableConfig): Cushion[] {
  const { length: l, width: w } = table;
  // A corner opening is measured diagonally between tips on the two cushions.
  const c = table.cornerPocketOpening / Math.SQRT2;
  const m = table.middlePocketOpening / 2;
  return [
    cushion({ x: c, y: 0 }, { x: l / 2 - m, y: 0 }, 'corner', 'middle'),
    cushion({ x: l / 2 + m, y: 0 }, { x: l - c, y: 0 }, 'middle', 'corner'),
    cushion({ x: l, y: c }, { x: l, y: w - c }, 'corner', 'corner'),
    cushion({ x: l - c, y: w }, { x: l / 2 + m, y: w }, 'corner', 'middle'),
    cushion({ x: l / 2 - m, y: w }, { x: c, y: w }, 'middle', 'corner'),
    cushion({ x: 0, y: w - c }, { x: 0, y: c }, 'corner', 'corner'),
  ];
}

export interface Hole {
  readonly centre: Point;
  readonly radius: number;
}

export function pocketHoles(table: TableConfig): Hole[] {
  const { length: l, width: w } = table;
  const corner = table.cornerPocketOpening * 0.58;
  const middle = table.middlePocketOpening * 0.54;
  const inset = 0.024;
  return [
    ...[
      { x: -inset, y: -inset },
      { x: l + inset, y: -inset },
      { x: l + inset, y: w + inset },
      { x: -inset, y: w + inset },
    ].map((centre) => ({ centre, radius: corner })),
    ...[
      { x: l / 2, y: -middle * 0.85 },
      { x: l / 2, y: w + middle * 0.85 },
    ].map((centre) => ({ centre, radius: middle })),
  ];
}
