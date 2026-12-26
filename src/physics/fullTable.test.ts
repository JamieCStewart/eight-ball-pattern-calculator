import { describe, expect, test } from 'vitest';
import { CUE_BALL } from './ball';
import { DEFAULT_PHYSICS } from './config';
import { colourOf, randomBreak, scatter } from './rack';
import { simulate, type ShotResult } from './simulate';
import { between, seeded, violations } from './testing';

const { cue } = DEFAULT_PHYSICS;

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

function breakShot(seed: number, power: number = cue.maxSpeed): ShotResult {
  const { balls, direction } = randomBreak(DEFAULT_PHYSICS, seeded(seed));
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
    const result = breakShot(seed, 1 + (seed % 7));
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
  const COUNT = 800;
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

  test('about half of them pot a ball, as the owner judges right', () => {
    const scoring = average((b) => Number(potted(b).some((id) => colourOf(id))));
    // Counting 800 breaks is good to about 0.035 (two standard errors).
    expect(Math.abs(scoring - 0.5)).toBeLessThan(0.05);
  });

  test('everything is at rest within 4 to 20 seconds', () => {
    for (const { duration } of breaks) {
      expect(duration).toBeGreaterThan(4);
      expect(duration).toBeLessThan(20);
    }
  });
});
