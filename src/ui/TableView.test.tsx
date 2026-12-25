import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { APOLLO_II } from '../physics/config';
import { cushions, RAIL_WIDTH, type Point } from './tableGeometry';
import { TableView } from './TableView';

const distance = (a?: Point, b?: Point) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Number.NaN);

test('UI-1: pocket openings are drawn at their configured widths', () => {
  const all = cushions(APOLLO_II);
  // Cushions run round the table, so each gap between neighbours is one pocket.
  const gaps = all.map((c, i) => distance(c.to, all[(i + 1) % all.length]?.from));
  const { cornerPocketOpening: corner, middlePocketOpening: middle } = APOLLO_II;
  const expected = [middle, corner, corner, middle, corner, corner];
  expect(gaps).toHaveLength(expected.length);
  gaps.forEach((gap, i) => {
    expect(gap).toBeCloseTo(expected[i] ?? Number.NaN, 9);
  });
});

test('UI-1: the drawing uses one scale for both axes and shows the whole table', () => {
  const svg = renderToStaticMarkup(<TableView table={APOLLO_II} label="Table" />);
  const [x, y, width, height] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ').map(Number);
  expect(x).toBeCloseTo(-RAIL_WIDTH, 9);
  expect(y).toBeCloseTo(-RAIL_WIDTH, 9);
  expect(width).toBeCloseTo(APOLLO_II.length + 2 * RAIL_WIDTH, 9);
  expect(height).toBeCloseTo(APOLLO_II.width + 2 * RAIL_WIDTH, 9);
  expect(svg).not.toContain('preserveAspectRatio');
});
