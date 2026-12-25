import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ballAtRest } from '../src/physics/ball';
import { DEFAULT_PHYSICS, type PhysicsConfig } from '../src/physics/config';
import { strike, type Shot } from '../src/physics/cueStrike';
import { ballAt, freePath } from '../src/physics/motion';

interface Setup {
  m: number;
  R: number;
  M: number;
  end: number;
  us: number;
  ur: number;
  decay: number;
}
interface Fixture {
  gravity: number;
  setups: Record<string, Setup>;
  cases: {
    setup: string;
    shot: Shot;
    samples: {
      t: number;
      motion: string;
      position: number[];
      velocity: number[];
      spin: number[];
    }[];
  }[];
}

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/pooltool-single-ball.json', import.meta.url), 'utf8'),
) as Fixture;

const configFor = (s: Setup): PhysicsConfig => ({
  ...DEFAULT_PHYSICS,
  cueBall: { radius: s.R, mass: s.m },
  cloth: { slidingFriction: s.us, rollingResistance: s.ur, sideSpinDecay: s.decay },
  cue: { ...DEFAULT_PHYSICS.cue, mass: s.M, tipEndMass: s.end },
  gravity: fixture.gravity,
});

describe('PHY-19: single-ball motion agrees with pooltool', () => {
  test('the fixture covers every kind of motion', () => {
    const seen = new Set(fixture.cases.flatMap((c) => c.samples.map((s) => s.motion)));
    expect([...seen].sort()).toEqual(['rolling', 'sliding', 'spinning', 'stationary']);
  });

  test.each(fixture.cases)('$setup ball, $shot', ({ setup, shot, samples }) => {
    const params = fixture.setups[setup];
    if (!params) throw new Error(`No setup called ${setup}`);
    const config = configFor(params);
    const ball = ballAtRest('cue', config.cueBall, { x: 0.4, y: 0.3 });
    const path = freePath(strike(ball, shot, config.cue), config);
    for (const sample of samples) {
      const ours = ballAt(path, sample.t, config);
      const at = `t = ${sample.t.toFixed(3)} s`;
      expect(ours.motion, at).toBe(sample.motion);
      const pairs = [
        [ours.position.x, sample.position[0]],
        [ours.position.y, sample.position[1]],
        [ours.velocity.x, sample.velocity[0]],
        [ours.velocity.y, sample.velocity[1]],
        [ours.spin.x, sample.spin[0]],
        [ours.spin.y, sample.spin[1]],
        [ours.spin.z, sample.spin[2]],
      ];
      for (const [actual, expected] of pairs) {
        expect(Math.abs((actual ?? NaN) - (expected ?? NaN)), at).toBeLessThan(1e-9);
      }
    }
  });
});
