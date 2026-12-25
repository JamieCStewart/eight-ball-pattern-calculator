import type { TableConfig } from '../physics/config';
import { CUSHION_DEPTH, cushions, pocketHoles, RAIL_WIDTH } from './tableGeometry';

/** UI-1: top-down table to scale. One SVG user unit is one metre. */
export function TableView({ table }: { table: TableConfig }) {
  const { length, width } = table;
  return (
    <svg
      className="table"
      viewBox={`${-RAIL_WIDTH} ${-RAIL_WIDTH} ${length + 2 * RAIL_WIDTH} ${width + 2 * RAIL_WIDTH}`}
      role="img"
      aria-label="Empty pool table seen from above, baulk end on the left"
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
        {pocketHoles(table).map(({ centre, radius }) => (
          <circle
            key={`${centre.x},${centre.y}`}
            className="hole"
            cx={centre.x}
            cy={centre.y}
            r={radius}
          />
        ))}
        {cushions(table).map(({ path }) => (
          <path key={path} className="cushion" d={path} />
        ))}
      </g>
    </svg>
  );
}
