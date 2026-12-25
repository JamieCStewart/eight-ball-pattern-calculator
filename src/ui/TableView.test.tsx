import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { APOLLO_II } from '../physics/config';
import { cushions, RAIL_WIDTH, type Cushion } from './tableGeometry';
import { TableView } from './TableView';

/** Radius of each arc in an SVG path. */
const arcRadii = (path: string) => [...path.matchAll(/A (\S+) /g)].map((m) => Number(m[1]));

test('UI-1: pocket openings are drawn at their configured widths', () => {
  const all = cushions(APOLLO_II);
  // Cushions run round the table, so each gap between neighbours is one pocket. A jaw's centre is
  // one radius behind the end of the nose, on the side away from the table.
  const jawCentre = (cushion: Cushion | undefined, end: 'from' | 'to') => {
    if (!cushion) throw new Error('Missing cushion');
    const { from, to } = cushion;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const [first, last] = arcRadii(cushion.path);
    const radius = (end === 'to' ? first : last) ?? NaN;
    return {
      radius,
      x: cushion[end].x + (radius * (to.y - from.y)) / length,
      y: cushion[end].y - (radius * (to.x - from.x)) / length,
    };
  };
  const gaps = all.map((c, i) => {
    const [a, b] = [jawCentre(c, 'to'), jawCentre(all[(i + 1) % all.length], 'from')];
    return Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
  });
  const { cornerPocket, middlePocket } = APOLLO_II;
  const [corner, middle] = [cornerPocket.opening, middlePocket.opening];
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
