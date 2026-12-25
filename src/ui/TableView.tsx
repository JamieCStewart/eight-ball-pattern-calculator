import type { ReactNode } from 'react';
import type { TableConfig } from '../physics/config';
import { tableShape } from '../physics/table';
import { CUSHION_DEPTH, cushions, RAIL_WIDTH } from './tableGeometry';

interface TableViewProps {
  table: TableConfig;
  label: string;
  /** Drawn on top, in table coordinates. */
  children?: ReactNode;
}

/** UI-1: top-down table to scale. One SVG user unit is one metre. */
export function TableView({ table, label, children }: TableViewProps) {
  const { length, width } = table;
  return (
    <svg
      className="table"
      viewBox={`${-RAIL_WIDTH} ${-RAIL_WIDTH} ${length + 2 * RAIL_WIDTH} ${width + 2 * RAIL_WIDTH}`}
      role="img"
      aria-label={label}
    >
      {/* Table coordinates have y up; SVG has y down. */}
      <g transform={`translate(0 ${width}) scale(1 -1)`}>
        <rect
          className="rail"
          x={-RAIL_WIDTH}
          y={-RAIL_WIDTH}
          width={length + 2 * RAIL_WIDTH}
          height={width + 2 * RAIL_WIDTH}
          rx={0.05}
        />
        <rect
          className="cloth"
          x={-CUSHION_DEPTH}
          y={-CUSHION_DEPTH}
          width={length + 2 * CUSHION_DEPTH}
          height={width + 2 * CUSHION_DEPTH}
        />
        <line className="marking" x1={table.breakLineX} x2={table.breakLineX} y1={0} y2={width} />
        <circle className="spot" cx={table.eightBallSpotX} cy={width / 2} r={0.005} />
        {tableShape(table).pockets.map(({ id, drop }) => (
          <circle key={id} className="hole" cx={drop.centre.x} cy={drop.centre.y} r={drop.radius} />
        ))}
        {cushions(table).map(({ path }) => (
          <path key={path} className="cushion" d={path} />
        ))}
        {children}
      </g>
    </svg>
  );
}
