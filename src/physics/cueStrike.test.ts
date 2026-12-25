import { expect, test } from 'vitest';
import { ballAtRest, kineticEnergy, speed } from './ball';
import { DEFAULT_PHYSICS } from './config';
import { isMiscue, squirtAngle, strike, type Shot } from './cueStrike';
import { freePath } from './motion';

const { cue, cueBall } = DEFAULT_PHYSICS;
const still = ballAtRest('cue', cueBall, { x: 0, y: 0 });
const shot = (part: Partial<Shot>): Shot => ({
  direction: 0,
  power: 2,
  side: 0,
  follow: 0,
  ...part,
});
const heading = (s: Shot) => {
  const { velocity } = strike(still, s, cue);
  return Math.atan2(velocity.y, velocity.x);
};

test.each([
  [0, 0],
  [0.5, 0],
  [0, -0.5],
  [-0.3, 0.4],
])('PHY-11: a strike at side %d, follow %d conserves momentum and energy', (side, follow) => {
  const ball = strike(still, shot({ side, follow }), cue);
  const cueAfter = 2 - (cueBall.mass * speed(ball)) / cue.mass;
  const after = kineticEnergy(ball) + 0.5 * cue.mass * cueAfter ** 2;
  expect(after).toBeCloseTo(0.5 * cue.mass * 2 ** 2, 12);
});

test('PHY-11: the ball rolls at once when struck 2/5 of the radius above centre', () => {
  expect(strike(still, shot({ follow: 0.4 }), cue).motion).toBe('rolling');
  expect(strike(still, shot({ follow: 0.39 }), cue).motion).toBe('sliding');
});

test('PHY-11: right-hand side spins the ball anticlockwise and squirts it left', () => {
  const right = strike(still, shot({ side: 0.4 }), cue);
  expect(right.spin.z).toBeGreaterThan(0);
  expect(right.velocity.y).toBeGreaterThan(0);
  expect(heading(shot({ side: 0.4 }))).toBeCloseTo(squirtAngle(0.4, cueBall.mass, cue), 12);
  expect(squirtAngle(0, cueBall.mass, cue)).toBe(0);
});

test('PHY-11: topspin gains speed after launch and screw loses most of it', () => {
  const rollingSpeed = (follow: number) => {
    const ball = strike(still, shot({ follow }), cue);
    const rolling = freePath(ball, DEFAULT_PHYSICS).find((s) => s.ball.motion === 'rolling');
    return (rolling ? speed(rolling.ball) : 0) / speed(ball);
  };
  expect(rollingSpeed(0.5)).toBeCloseTo((5 / 7) * 1.5, 12);
  expect(rollingSpeed(0)).toBeCloseTo(5 / 7, 12);
  expect(rollingSpeed(-0.5)).toBeCloseTo((5 / 7) * 0.5, 12);
});

test('PHY-12: beyond the limit the strike is weak and thrown away from the tip', () => {
  const limit = shot({ side: 0.5 });
  const beyond = shot({ side: 0.6 });
  expect(isMiscue(limit, cue)).toBe(false);
  expect(isMiscue(shot({ side: 0.3, follow: 0.4 }), cue)).toBe(false);
  expect(isMiscue(beyond, cue)).toBe(true);
  expect(speed(strike(still, beyond, cue))).toBeCloseTo(
    cue.miscueRetention * speed(strike(still, limit, cue)),
    12,
  );
  expect(heading(beyond)).toBeGreaterThan(heading(limit) + 0.1);
  expect(heading(shot({ side: -0.6 }))).toBeCloseTo(-heading(beyond), 12);
  // Execution noise can put the tip anywhere, even past the edge of the ball.
  const wild = strike(still, shot({ side: 1.3, follow: -0.4 }), cue);
  expect(Number.isFinite(speed(wild)) && Number.isFinite(wild.spin.z)).toBe(true);
});

test('PHY-19: mirroring a strike mirrors the whole path', () => {
  const rest = (s: Shot) => freePath(strike(still, s, cue), DEFAULT_PHYSICS).at(-1)?.ball.position;
  const a = rest({ direction: 0.7, power: 3, side: 0.3, follow: -0.35 });
  const b = rest({ direction: -0.7, power: 3, side: -0.3, follow: -0.35 });
  expect(b?.x).toBeCloseTo(a?.x ?? Number.NaN, 12);
  expect(b?.y).toBeCloseTo(-(a?.y ?? Number.NaN), 12);
});

test('PHY-17: the same shot gives bit-identical results', () => {
  const run = () =>
    freePath(strike(still, shot({ direction: 1.1, side: 0.2, follow: 0.3 }), cue), DEFAULT_PHYSICS);
  expect(run()).toStrictEqual(run());
});
