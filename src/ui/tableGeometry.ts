import type { Vec2 } from '../physics/ball';
import type { TableConfig } from '../physics/config';
import { tableShape } from '../physics/table';

/**
 * Shapes for drawing the table, in table coordinates (metres, y up). Noses, jaws and drop edges are
 * those the physics uses. The depth of the cushions and the rail behind them are decoration.
 */
export interface Cushion {
  /** The two ends of the straight nose. */
  readonly from: Vec2;
  readonly to: Vec2;
  /** SVG path of the whole cushion, jaws included. */
  readonly path: string;
}

export const CUSHION_DEPTH = 0.045;
export const RAIL_WIDTH = 0.115;

export function cushions(table: TableConfig): Cushion[] {
  const { noses, pockets } = tableShape(table);
  // Both run anticlockwise from the baulk-right pocket, so each cushion ends at the next pocket.
  return noses.map(({ from, to, normal }, i) => {
    const before = pockets[i]?.jawRadius ?? 0;
    const after = pockets[(i + 1) % pockets.length]?.jawRadius ?? 0;
    const along = { x: normal.y, y: -normal.x };
    const at = (origin: Vec2, alongBy: number, outBy: number) => {
      const x = origin.x + along.x * alongBy - normal.x * outBy;
      const y = origin.y + along.y * alongBy - normal.y * outBy;
      return `${x.toFixed(5)} ${y.toFixed(5)}`;
    };
    const path = [
      `M ${at(from, 0, 0)}`,
      `L ${at(to, 0, 0)}`,
      `A ${after} ${after} 0 0 0 ${at(to, after, after)}`,
      `L ${at(to, after, CUSHION_DEPTH)}`,
      `L ${at(from, -before, CUSHION_DEPTH)}`,
      `L ${at(from, -before, before)}`,
      `A ${before} ${before} 0 0 0 ${at(from, 0, 0)}`,
      'Z',
    ].join(' ');
    return { from, to, path };
  });
}
