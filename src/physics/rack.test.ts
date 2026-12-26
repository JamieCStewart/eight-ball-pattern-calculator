import { expect, test } from 'vitest';
import { speed } from './ball';
import { contactDistance, gapBetween } from './ballCollision';
import { DEFAULT_PHYSICS } from './config';
import { strike } from './cueStrike';
import { aimAt, breakPosition, colourOf, EIGHT_BALL, rack, scatter } from './rack';
import { run } from './simulate';
import { onTable, tableShape } from './table';
import { ENDLESS, seeded } from './testing';

const { table, objectBall, rackGap } = DEFAULT_PHYSICS;

test('RUL-2: the rack has the agreed colours, with the black on its spot and the apex to baulk', () => {
  const balls = rack(DEFAULT_PHYSICS, seeded(1));
  const rows: string[] = [];
  // Nearest baulk first, then from the breaker's left, which is high y.
  const pitch = 2 * objectBall.radius * Math.sqrt(0.75);
  const rowOf = (x: number) => Math.round((x - table.eightBallSpotX) / pitch) + 2;
  for (const b of balls.toSorted((a, b) => b.position.y - a.position.y)) {
    const row = rowOf(b.position.x);
    rows[row] = (rows[row] ?? '') + (colourOf(b.id)?.[0] ?? '?');
  }
  expect(rows).toEqual(['r', 'yr', 'rby', 'yryr', 'ryyry']);
  expect(balls.find((b) => b.id === EIGHT_BALL)?.position).toEqual({
    x: table.eightBallSpotX,
    y: table.width / 2,
  });
});

test('RUL-1: a rack is seven reds, seven yellows and the black, each with its own id', () => {
  const ids = rack(DEFAULT_PHYSICS, seeded(1)).map((b) => b.id);
  expect(new Set(ids).size).toBe(15);
  const count = (colour: string) => ids.filter((id) => colourOf(id) === colour).length;
  expect([count('red'), count('yellow'), count('black')]).toEqual([7, 7, 1]);
  expect(colourOf('cue')).toBeUndefined();
});

test('Neighbours in a rack have tiny random gaps and never overlap', () => {
  let [least, most, total, pairs] = [Infinity, 0, 0, 0];
  for (let seed = 0; seed < 1000; seed++) {
    const balls = rack(DEFAULT_PHYSICS, seeded(seed));
    balls.forEach((a, i) => {
      for (const b of balls.slice(i + 1)) {
        const gap = gapBetween(a, b);
        if (gap > objectBall.radius / 2) continue;
        least = Math.min(least, gap);
        most = Math.max(most, gap);
        total += gap;
        pairs++;
      }
    });
  }
  expect(pairs).toBe(30 * 1000);
  expect(least).toBeGreaterThanOrEqual(0);
  expect(most).toBeLessThanOrEqual(2 * rackGap + 1e-12);
  expect(Math.abs(total / pairs / rackGap - 1)).toBeLessThan(0.01);
});

test('PHY-17: the same seed gives the same rack, and another seed another', () => {
  const make = (seed: number) => breakPosition(DEFAULT_PHYSICS, { x: 0.3, y: 0.4 }, seeded(seed));
  expect(make(5)).toStrictEqual(make(5));
  expect(make(6)).not.toEqual(make(5));
});

test('Scattered balls are on the table and clear of each other', () => {
  const shape = tableShape(table);
  for (let seed = 0; seed < 50; seed++) {
    const balls = scatter(DEFAULT_PHYSICS, 15, seeded(seed));
    expect(balls).toHaveLength(16);
    expect(balls.every((b) => onTable(b, table, shape, 0))).toBe(true);
    balls.forEach((a, i) => {
      for (const b of balls.slice(i + 1)) expect(gapBetween(a, b)).toBeGreaterThan(0);
    });
  }
});

test('Aiming at a cut meets the object ball at that cut', () => {
  const [cue, target] = scatter(DEFAULT_PHYSICS, 1, seeded(3));
  if (!cue || !target) throw new Error('Two balls were asked for');
  for (const cut of [-0.9, -0.3, 0, 0.5, 0.9]) {
    const direction = aimAt(cue, target, cut);
    const shot = { direction, power: 3, side: 0, follow: 0 };
    const result = run(ENDLESS, [strike(cue, shot, DEFAULT_PHYSICS.cue), target]);
    const contact = result.events.find((e) => e.type === 'contact');
    const [a, b] = result.positionAt(contact?.time ?? NaN);
    if (!a || !b || speed(b) === 0) throw new Error('They should have met');
    // The offset of the target from the line of aim.
    const [dx, dy] = [b.position.x - a.position.x, b.position.y - a.position.y];
    const offset = dx * Math.sin(direction) - dy * Math.cos(direction);
    expect(offset / contactDistance(a, b)).toBeCloseTo(cut, 9);
  }
});
