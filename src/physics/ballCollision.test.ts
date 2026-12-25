import { expect, test } from 'vitest';
import { ballAtRest, kineticEnergy, speed, type Ball, type Vec2 } from './ball';
import { collide, contactDistance, GENTLE, timeToContact } from './ballCollision';
import { DEFAULT_PHYSICS, type BallBallConfig, type BallSpec } from './config';
import { between, moving, seeded } from './testing';

const { cueBall, objectBall, ballBall } = DEFAULT_PHYSICS;
const IDEAL: BallBallConfig = { restitution: 1, friction: { floor: 0, extra: 0, decay: 1 } };
const DEGREES = 180 / Math.PI;

/** A cue ball travelling along +x meets a still ball whose centre lies at `cut` to its path. */
function meet(
  cue: BallSpec,
  object: BallSpec,
  cut: number,
  v: number,
  spin = { x: 0, y: 0, z: 0 },
) {
  const a = moving('cue', cue, { x: 0, y: 0 }, { x: v, y: 0 }, spin);
  const at = (b: Ball) => contactDistance(a, b);
  const still = ballAtRest('1', object, { x: 0, y: 0 });
  const position = { x: at(still) * Math.cos(cut), y: at(still) * Math.sin(cut) };
  return [a, { ...still, position }] as const;
}
const heading = (b: Ball) => Math.atan2(b.velocity.y, b.velocity.x);

test('PHY-7: unequal balls touch at 2√(R₁R₂), which is less than R₁ + R₂', () => {
  const [a, b] = meet(cueBall, objectBall, 0, 1);
  // Centres are R₁ + R₂ apart in space and R₂ − R₁ apart in height.
  const { radius: r1 } = cueBall;
  const { radius: r2 } = objectBall;
  expect(contactDistance(a, b)).toBeCloseTo(Math.sqrt((r1 + r2) ** 2 - (r2 - r1) ** 2), 15);
  expect(contactDistance(b, b)).toBe(2 * r2);
});

test('PHY-19: a dead-straight stun shot rebounds at 6.9% with the default balls', () => {
  const [cue, object] = collide(...meet(cueBall, objectBall, 0, 2), ballBall);
  expect(cue.velocity.x / 2).toBeCloseTo(-0.069, 3);
  expect(object.velocity.x / 2).toBeCloseTo((1.95 * 0.0984) / (0.0984 + 0.1195), 12);
});

test('PHY-19: a dead-straight stun shot with equal balls creeps forward at 2.5%', () => {
  const [cue] = collide(...meet(objectBall, objectBall, 0, 2), ballBall);
  expect(cue.velocity.x / 2).toBeCloseTo(0.025, 12);
});

test.each([10, 30, 45, 60, 80])(
  'PHY-19: ideal equal balls separate at 90° from a %d° cut',
  (cut) => {
    const [cue, object] = collide(...meet(objectBall, objectBall, cut / DEGREES, 3), IDEAL);
    expect((heading(object) - heading(cue)) * DEGREES).toBeCloseTo(90, 9);
  },
);

test.each([10, 30, 45, 60])(
  'PHY-19: real unequal balls do not separate at 90° from a %d° cut',
  (cut) => {
    for (const config of [IDEAL, ballBall]) {
      const [cue, object] = collide(...meet(cueBall, objectBall, cut / DEGREES, 3), config);
      // The light cue ball bounces back off the heavier one, so the angle is wider.
      expect((heading(object) - heading(cue)) * DEGREES).toBeGreaterThan(91);
    }
  },
);

test('PHY-13: a cut throws the object ball forwards, along the cue ball’s path', () => {
  const cut = 30 / DEGREES;
  const [cue, object] = collide(...meet(cueBall, objectBall, cut, 1), ballBall);
  const thrown = (cut - heading(object)) * DEGREES;
  expect(thrown).toBeGreaterThan(1);
  expect(thrown).toBeLessThan(6);
  // Friction also gives both balls side spin, turning the same way like gears slipping.
  expect(object.spin.z).toBeGreaterThan(0);
  expect(cue.spin.z).toBeGreaterThan(0);
});

test('PHY-13: side spin throws the object ball the opposite way, and passes on opposite side', () => {
  for (const side of [1, -1]) {
    // Right-hand side is anticlockwise (+z), and throws the object ball to the left (+y).
    const [, object] = collide(
      ...meet(cueBall, objectBall, 0, 1, { x: 0, y: 0, z: side * 40 }),
      ballBall,
    );
    expect(Math.sign(heading(object))).toBe(side);
    expect(Math.sign(object.spin.z)).toBe(-side);
  }
});

test('PHY-13: running side can cancel the throw of a cut', () => {
  const cut = 30 / DEGREES;
  // The contact point is still when Rω equals the sideways speed of the ball.
  const gearing = (1 * Math.sin(cut)) / cueBall.radius;
  const [, object] = collide(
    ...meet(cueBall, objectBall, cut, 1, { x: 0, y: 0, z: gearing }),
    ballBall,
  );
  expect(heading(object)).toBeCloseTo(cut, 12);
});

test('PHY-13: friction stops the slip but never reverses it', () => {
  // A very sticky pair always ends without slip; a very slippery one keeps nearly all of it.
  const pair = meet(cueBall, objectBall, 0.4, 2, { x: 10, y: 50, z: 20 });
  const slipAfter = ([a, b]: readonly [Ball, Ball]) => {
    const [nx, ny] = [Math.cos(0.4), Math.sin(0.4)];
    const [vx, vy] = [a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y];
    return vy * nx - vx * ny + a.radius * a.spin.z + b.radius * b.spin.z;
  };
  const friction = (floor: number) => ({
    restitution: 0.95,
    friction: { floor, extra: 0, decay: 1 },
  });
  expect(slipAfter(collide(...pair, friction(0.001)))).toBeCloseTo(slipAfter(pair), 1);
  const slippery = Math.abs(slipAfter(collide(...pair, friction(0.001))));
  expect(slippery).toBeLessThan(Math.abs(slipAfter(pair)));
  expect(slipAfter(collide(...pair, friction(10)))).toBeCloseTo(0, 12);
});

test('PHY-19: impacts conserve momentum, never add energy, and separate the balls', () => {
  const random = seeded(1);
  const any = (size: number) => between(random, -size, size);
  let impacts = 0;
  for (let i = 0; i < 5000; i++) {
    const [ra, rb] = [random() < 0.5 ? cueBall : objectBall, random() < 0.5 ? cueBall : objectBall];
    const size = 10 ** between(random, -4, 1);
    const state = (): [Vec2, { x: number; y: number; z: number }] => [
      { x: any(size), y: any(size) },
      { x: any(size * 40), y: any(size * 40), z: any(size * 40) },
    ];
    const angle = any(Math.PI);
    const a = moving('a', ra, { x: 0, y: 0 }, ...state());
    const d = 2 * Math.sqrt(ra.radius * rb.radius);
    const n = { x: Math.cos(angle), y: Math.sin(angle) };
    const b = moving('b', rb, { x: d * n.x, y: d * n.y }, ...state());
    const [a2, b2] = collide(a, b, ballBall);
    if (a2 === a) continue;
    impacts++;
    for (const axis of ['x', 'y'] as const) {
      const before = a.mass * a.velocity[axis] + b.mass * b.velocity[axis];
      const after = a2.mass * a2.velocity[axis] + b2.mass * b2.velocity[axis];
      expect(Math.abs(after - before)).toBeLessThan(1e-14 * Math.max(1, size));
    }
    const energy = kineticEnergy(a) + kineticEnergy(b);
    expect(kineticEnergy(a2) + kineticEnergy(b2)).toBeLessThanOrEqual(energy * (1 + 1e-14));
    const closing = (p: Ball, q: Ball) =>
      (p.velocity.x - q.velocity.x) * n.x + (p.velocity.y - q.velocity.y) * n.y;
    const expected = Math.max(GENTLE, ballBall.restitution * closing(a, b));
    if (closing(a, b) > 0.01) expect(-closing(a2, b2)).toBeCloseTo(expected, 12);
    else expect(-closing(a2, b2)).toBeLessThan(expected + 1e-12);
    expect(closing(a2, b2)).toBeLessThan(0);
  }
  expect(impacts).toBeGreaterThan(2000);
});

test('PHY-13: balls that are not approaching are left alone', () => {
  const [a, b] = meet(cueBall, objectBall, 0, -1);
  const after = collide(a, b, ballBall);
  expect(after[0]).toBe(a);
  expect(after[1]).toBe(b);
});

test.each([1e-3, 1e-6, 1e-9, 1e-12])(
  'PHY-16: a graze by %d m hits, and a miss by as much misses',
  (by) => {
    // Both balls slide on curved paths, so the full quartic is in play.
    const cue = moving('cue', cueBall, { x: 0, y: 0 }, { x: 2, y: 0.3 }, { x: 60, y: -40, z: 5 });
    const target = (x: number, y: number) =>
      moving('1', objectBall, { x, y }, { x: -0.2, y: -0.5 });
    // Balls are closest when their separation is square to their relative velocity. Choose where the
    // target starts so that this happens at `closest`, with exactly the gap wanted.
    const closest = 0.12;
    const h = 1e-3;
    const shift = ballsAt(cue, target(0, 0), closest);
    const [p, q] = [closest - h, closest + h].map((t) => ballsAt(cue, target(0, 0), t));
    if (!p || !q) throw new Error('unreachable');
    const along = Math.atan2(q.y - p.y, q.x - p.x); // Exact: the paths are quadratic in time.
    for (const side of [1, -1]) {
      const place = (gap: number) => {
        const d = side * (contactDistance(cue, target(0, 0)) + gap);
        return target(-d * Math.sin(along) - shift.x, d * Math.cos(along) - shift.y);
      };
      const hit = timeToContact(cue, place(-by), 0.2, DEFAULT_PHYSICS);
      expect(hit).toBeLessThan(closest);
      expect(hit).toBeGreaterThan(closest - 0.02);
      expect(timeToContact(cue, place(by), 0.2, DEFAULT_PHYSICS)).toBe(Infinity);
    }
  },
);

/** Separation of two sliding balls after `t`, written out independently of the engine. */
function ballsAt(a: Ball, b: Ball, t: number): Vec2 {
  const at = (ball: Ball) => {
    const u = {
      x: ball.velocity.x - ball.radius * ball.spin.y,
      y: ball.velocity.y + ball.radius * ball.spin.x,
    };
    const k =
      (0.5 * DEFAULT_PHYSICS.cloth.slidingFriction * DEFAULT_PHYSICS.gravity * t * t) /
      Math.hypot(u.x, u.y);
    return {
      x: ball.position.x + ball.velocity.x * t - k * u.x,
      y: ball.position.y + ball.velocity.y * t - k * u.y,
    };
  };
  const [p, q] = [at(a), at(b)];
  return { x: q.x - p.x, y: q.y - p.y };
}

test('PHY-16: contact is found to within rounding error of touching', () => {
  const random = seeded(7);
  let hits = 0;
  for (let i = 0; i < 2000; i++) {
    const any = (size: number) => between(random, -size, size);
    const a = moving(
      'a',
      cueBall,
      { x: 0, y: 0 },
      { x: any(5), y: any(5) },
      { x: any(200), y: any(200), z: 0 },
    );
    const b = moving(
      'b',
      objectBall,
      { x: 0.3, y: any(0.1) },
      { x: any(2), y: any(2) },
      { x: any(50), y: any(50), z: 0 },
    );
    const t = timeToContact(a, b, 0.2, DEFAULT_PHYSICS);
    // Scan finely: the balls must not touch any earlier.
    const gap = (s: number) => {
      const p = ballsAt(a, b, s);
      return Math.hypot(p.x, p.y) - contactDistance(a, b);
    };
    const end = Math.min(t, 0.2);
    for (let k = 0; k < 200; k++) expect(gap((end * k) / 200)).toBeGreaterThan(0);
    if (t === Infinity) continue;
    hits++;
    expect(Math.abs(gap(t))).toBeLessThan(1e-14);
  }
  expect(hits).toBeGreaterThan(50);
});

test('PHY-13: throw shrinks as the shot gets faster', () => {
  const thrown = (v: number) => {
    const [, object] = collide(...meet(cueBall, objectBall, 0.5, v), ballBall);
    expect(speed(object)).toBeGreaterThan(0);
    return 0.5 - heading(object);
  };
  expect(thrown(1)).toBeGreaterThan(thrown(4));
});
