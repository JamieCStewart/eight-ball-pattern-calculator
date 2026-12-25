import { expect, test } from 'vitest';
import {
  ballAtRest,
  kineticEnergy,
  speed,
  withMotion,
  type Ball,
  type Vec2,
  type Vec3,
} from './ball';
import { DEFAULT_PHYSICS } from './config';
import { ballAt, freePath } from './motion';

const { cloth, gravity, cueBall } = DEFAULT_PHYSICS;
const moving = (velocity: Vec2, spin: Vec3 = { x: 0, y: 0, z: 0 }): Ball =>
  withMotion({ ...ballAtRest('cue', cueBall, { x: 0, y: 0 }), velocity, spin });

/** Relative agreement to rounding error. */
const expectClose = (actual: number, expected: number) => {
  expect(Math.abs(actual / expected - 1)).toBeLessThan(1e-12);
};

test.each([0.2, 1, 3, 9])('PHY-19: a %d m/s stun shot rolls at 5/7 of its speed', (v) => {
  const [slide, roll] = freePath(moving({ x: v, y: 0 }), DEFAULT_PHYSICS);
  expect(slide?.ball.motion).toBe('sliding');
  expect(roll?.ball.motion).toBe('rolling');
  expectClose(slide?.duration ?? 0, (2 * v) / (7 * cloth.slidingFriction * gravity));
  expectClose(roll ? speed(roll.ball) : 0, (5 / 7) * v);
});

test.each([0.2, 1, 3, 9])('PHY-19: a ball rolling at %d m/s travels v²/(2μr·g)', (v) => {
  const path = freePath(
    moving({ x: 0, y: v }, { x: -v / cueBall.radius, y: 0, z: 0 }),
    DEFAULT_PHYSICS,
  );
  expect(path.map((s) => s.ball.motion)).toEqual(['rolling', 'stationary']);
  expectClose(path[1]?.ball.position.y ?? 0, v ** 2 / (2 * cloth.rollingResistance * gravity));
});

test('PHY-10: side spin decays at the same rate while sliding, rolling and spinning', () => {
  const path = freePath(moving({ x: 0.3, y: 0 }, { x: 0, y: 0, z: -60 }), DEFAULT_PHYSICS);
  expect(path.map((s) => s.ball.motion)).toEqual(['sliding', 'rolling', 'spinning', 'stationary']);
  for (const { start, ball } of path) {
    expect(ball.spin.z).toBeCloseTo(-Math.max(0, 60 - cloth.sideSpinDecay * start), 9);
  }
});

test('PHY-10: side spin alone does not bend or slow the path', () => {
  const plain = freePath(moving({ x: 2, y: 0 }), DEFAULT_PHYSICS);
  const side = freePath(moving({ x: 2, y: 0 }, { x: 0, y: 0, z: 100 }), DEFAULT_PHYSICS);
  expect(side[2]?.ball.position).toEqual(plain[2]?.ball.position);
});

test('PHY-8: closed-form sliding agrees with stepping the forces numerically', () => {
  const start = moving({ x: 2, y: 0.5 }, { x: 40, y: -70, z: 20 });
  const path = freePath(start, DEFAULT_PHYSICS);
  const end = 0.8 * (path[0]?.duration ?? 0);
  const steps = 100_000;
  const dt = end / steps;
  const { radius: r, mass: m } = start;
  let [x, y, vx, vy, wx, wy] = [0, 0, 2, 0.5, 40, -70];
  for (let i = 0; i < steps; i++) {
    const ux = vx - r * wy;
    const uy = vy + r * wx;
    const force = (-cloth.slidingFriction * m * gravity) / Math.hypot(ux, uy);
    const [fx, fy] = [force * ux, force * uy];
    x += vx * dt + (0.5 * fx * dt * dt) / m;
    y += vy * dt + (0.5 * fy * dt * dt) / m;
    vx += (fx / m) * dt;
    vy += (fy / m) * dt;
    // Torque of the friction force about the centre, acting at (0, 0, -r).
    wx += ((r * fy) / (0.4 * m * r * r)) * dt;
    wy += ((-r * fx) / (0.4 * m * r * r)) * dt;
  }
  const exact = ballAt(path, end, DEFAULT_PHYSICS);
  expect(exact.position.x).toBeCloseTo(x, 8);
  expect(exact.position.y).toBeCloseTo(y, 8);
  expect(exact.spin.x).toBeCloseTo(wx, 6);
  expect(exact.spin.y).toBeCloseTo(wy, 6);
});

test('PHY-19: energy never increases and the path has no jumps', () => {
  const path = freePath(moving({ x: 1, y: 2 }, { x: 90, y: 60, z: -80 }), DEFAULT_PHYSICS);
  const end = path.at(-1)?.start ?? 0;
  const n = 5000;
  let previous = ballAt(path, 0, DEFAULT_PHYSICS);
  for (let i = 1; i <= n; i++) {
    const now = ballAt(path, (end * i) / n, DEFAULT_PHYSICS);
    expect(kineticEnergy(now)).toBeLessThanOrEqual(kineticEnergy(previous));
    const moved = Math.hypot(
      now.position.x - previous.position.x,
      now.position.y - previous.position.y,
    );
    // Friction can speed a ball up by at most μs·g.
    const fastest =
      Math.max(speed(now), speed(previous)) + (cloth.slidingFriction * gravity * end) / n;
    expect(moved).toBeLessThanOrEqual((fastest * end) / n + 1e-12);
    previous = now;
  }
  expect(previous.motion).toBe('stationary');
});
