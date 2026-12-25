import { describe, expect, test } from 'vitest';
import { CUE_BALL } from './ball';
import { DEFAULT_PHYSICS } from './config';
import { aimAt, breakPosition, colourOf, scatter } from './rack';
import { simulate, type ShotResult } from './simulate';
import { between, seeded, violations } from './testing';

const { table, cue } = DEFAULT_PHYSICS;

/** Any strike, aimed anywhere, with all sixteen balls on the table. */
function anyShot(seed: number): ShotResult {
  const random = seeded(seed);
  const balls = scatter(DEFAULT_PHYSICS, 15, random);
  const angle = between(random, 0, 2 * Math.PI);
  const offset = cue.miscueLimit * Math.sqrt(random());
  return simulate(DEFAULT_PHYSICS, balls, {
    direction: between(random, -Math.PI, Math.PI),
    power: between(random, 0.2, cue.maxSpeed),
    side: offset * Math.cos(angle),
    follow: offset * Math.sin(angle),
  });
}

/** A break at the apex ball from somewhere on the break line. */
function breakShot(seed: number, power: number = cue.maxSpeed): ShotResult {
  const random = seeded(seed);
  const at = { x: table.breakLineX, y: between(random, 0.3, 0.6) };
  const balls = breakPosition(DEFAULT_PHYSICS, at, random);
  const [white, apex] = balls;
  if (!white || !apex) throw new Error('A break has sixteen balls');
  const direction = aimAt(white, apex, between(random, -0.1, 0.1));
  return simulate(DEFAULT_PHYSICS, balls, { direction, power, side: 0, follow: 0 });
}

const potted = (result: ShotResult) =>
  result.events.filter((e) => e.type === 'pot').map((e) => e.ball);

test('PHY-19: 1,000 random full-table shots finish with no overlap, escape or energy gain', () => {
  let [contacts, pots] = [0, 0];
  for (let seed = 0; seed < 1000; seed++) {
    const result = anyShot(seed);
    const wrong = violations(DEFAULT_PHYSICS, result);
    if (wrong.length > 0) throw new Error(`Shot ${seed}: ${wrong.join('; ')}`);
    contacts += result.events.filter((e) => e.type === 'contact').length;
    pots += potted(result).length;
  }
  // They did do something: several contacts each, though aimed anywhere and often soft.
  expect(contacts).toBeGreaterThan(3000);
  expect(pots).toBeGreaterThan(200);
}, 60_000);

test('PHY-19: 100 breaks, soft to hard, finish with no overlap, escape or energy gain', () => {
  for (let seed = 0; seed < 100; seed++) {
    const result = breakShot(seed, 1 + (seed % 6));
    const wrong = violations(DEFAULT_PHYSICS, result);
    if (wrong.length > 0) throw new Error(`Break ${seed}: ${wrong.join('; ')}`);
  }
}, 60_000);

test('PHY-17: a break is bit-identical when repeated', () => {
  const [a, b] = [breakShot(4), breakShot(4)];
  expect(b.events).toStrictEqual(a.events);
  expect(b.finalBalls).toStrictEqual(a.finalBalls);
});

describe('PHY-5: full-power breaks are plausible', () => {
  const COUNT = 200;
  const breaks = Array.from({ length: COUNT }, (_, seed) => breakShot(seed));
  const average = (value: (result: ShotResult) => number) =>
    breaks.reduce((sum, b) => sum + value(b), 0) / COUNT;

  test('the pack opens and most object balls reach a cushion', () => {
    const reached = average(
      (b) =>
        new Set(
          b.events.flatMap((e) => (e.type === 'cushion' && e.ball !== CUE_BALL ? [e.ball] : [])),
        ).size,
    );
    expect(reached).toBeGreaterThan(5);
    expect(reached).toBeLessThan(13);
  });

  test('a ball drops on some breaks but not on most', () => {
    const scoring = average((b) => Number(potted(b).some((id) => colourOf(id))));
    expect(scoring).toBeGreaterThan(0.1);
    expect(scoring).toBeLessThan(0.6);
  });

  test('everything is at rest within 4 to 20 seconds', () => {
    for (const { duration } of breaks) {
      expect(duration).toBeGreaterThan(4);
      expect(duration).toBeLessThan(20);
    }
  });
});
