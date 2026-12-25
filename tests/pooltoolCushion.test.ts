import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ballAtRest, speed, withMotion, type Ball } from '../src/physics/ball';
import { DEFAULT_PHYSICS, type PhysicsConfig } from '../src/physics/config';
import { bounce } from '../src/physics/cushionCollision';
import { run } from '../src/physics/simulate';

interface Moving {
  velocity: [number, number];
  spin: [number, number, number];
}
interface Placed extends Moving {
  position: [number, number];
}
interface Spec {
  m: number;
  R: number;
}
interface Fixture {
  gravity: number;
  us: number;
  ur: number;
  decay: number;
  restitution: number;
  friction: number;
  noseHeight: number;
  length: number;
  width: number;
  impacts: (Spec & { kind: string; before: Moving; after: Moving })[];
  shots: (Spec & {
    name: string;
    start: Placed;
    cushions: number[];
    end: number;
    samples: (Placed & { t: number })[];
  })[];
}

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/pooltool-cushion.json', import.meta.url), 'utf8'),
) as Fixture;

const config: PhysicsConfig = {
  ...DEFAULT_PHYSICS,
  gravity: fixture.gravity,
  table: {
    ...DEFAULT_PHYSICS.table,
    length: fixture.length,
    width: fixture.width,
    noseHeight: fixture.noseHeight,
  },
  cloth: {
    slidingFriction: fixture.us,
    rollingResistance: fixture.ur,
    sideSpinDecay: fixture.decay,
  },
  cushion: { restitution: fixture.restitution, friction: fixture.friction },
};

const place = (spec: Spec, s: Moving, [x, y]: [number, number] = [0, 0]): Ball =>
  withMotion({
    ...ballAtRest('cue', { mass: spec.m, radius: spec.R }, { x, y }),
    velocity: { x: s.velocity[0], y: s.velocity[1] },
    spin: { x: s.spin[0], y: s.spin[1], z: s.spin[2] },
  });

/** Largest difference in velocity or surface speed. */
const difference = (ball: Ball, s: Moving): number =>
  Math.max(
    Math.hypot(ball.velocity.x - s.velocity[0], ball.velocity.y - s.velocity[1]),
    ball.radius *
      Math.hypot(ball.spin.x - s.spin[0], ball.spin.y - s.spin[1], ball.spin.z - s.spin[2]),
  );

describe('PHY-14: single cushion impacts agree with pooltool', () => {
  /** Differences relative to the fastest movement going in, in rising order. */
  const errors = (steps?: number) =>
    fixture.impacts
      .map((c) => {
        const { velocity: v, spin: w } = c.before;
        const scale = Math.max(Math.hypot(...v), c.R * Math.hypot(...w));
        return (
          difference(bounce(place(c, c.before), { x: 0, y: 1 }, config, steps), c.after) / scale
        );
      })
      .sort((a, b) => a - b);

  test('with many steps, the two agree closely', () => {
    expect(errors(4000).at(-1)).toBeLessThan(1e-4);
  });

  test('with the few steps used in play, nearly as closely', () => {
    const inPlay = errors();
    expect(inPlay).toHaveLength(80);
    expect(inPlay[71]).toBeLessThan(0.0005);
    expect(inPlay[79]).toBeLessThan(0.002);
  });
});

describe('PHY-19: whole shots off several cushions agree with pooltool', () => {
  test.each(fixture.shots)('$name', (shot) => {
    const result = run(config, [place(shot, shot.start, shot.start.position)]);
    const hits = result.events.filter((e) => e.type === 'cushion');
    expect(hits.every((e) => e.part === 'nose')).toBe(true);
    expect(hits).toHaveLength(shot.cushions.length);
    hits.forEach((e, i) => {
      // As a distance, since a crawling ball turns a tiny lag into a long wait.
      const late = Math.abs(e.time - (shot.cushions[i] ?? NaN));
      const [ball] = result.positionAt(e.time - 1e-9);
      expect(late * (ball ? speed(ball) : NaN)).toBeLessThan(0.001);
    });
    expect(Math.abs(result.duration - shot.end)).toBeLessThan(0.005);
    for (const sample of shot.samples) {
      const [ball] = result.positionAt(sample.t);
      if (!ball) throw new Error('There is one ball');
      const [x, y] = sample.position;
      const at = `at ${sample.t.toFixed(3)} s`;
      expect(Math.hypot(ball.position.x - x, ball.position.y - y), at).toBeLessThan(0.001);
      expect(difference(ball, sample), at).toBeLessThan(0.005);
    }
  });
});
