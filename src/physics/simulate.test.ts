import { expect, test } from 'vitest';
import { ballAtRest, CUE_BALL, kineticEnergy, type Ball, type Vec2 } from './ball';
import { gapBetween } from './ballCollision';
import { DEFAULT_PHYSICS, type PhysicsConfig } from './config';
import { strike, type Shot } from './cueStrike';
import { freePath } from './motion';
import { MAX_EVENTS, run, simulate, type ShotResult } from './simulate';
import { between, moving, seeded } from './testing';

const { cueBall, objectBall } = DEFAULT_PHYSICS;
const cueAt = (x: number, y: number) => ballAtRest(CUE_BALL, cueBall, { x, y });
const objectAt = (id: string, x: number, y: number) => ballAtRest(id, objectBall, { x, y });

/** Up to 15 object balls scattered in front of the cue ball, some of them frozen together. */
function scatter(random: () => number): { balls: Ball[]; shot: Shot } {
  const balls = [cueAt(0, 0)];
  const wanted = 2 + Math.floor(random() * 14);
  for (let tries = 0; balls.length < wanted && tries < 1000; tries++) {
    const touching = balls.length > 1 && random() < 0.4 ? balls[balls.length - 1] : undefined;
    let position: Vec2 = { x: between(random, 0.1, 0.9), y: between(random, -0.3, 0.3) };
    if (touching) {
      const angle = between(random, -Math.PI, Math.PI);
      const d = 2 * objectBall.radius;
      position = {
        x: touching.position.x + d * Math.cos(angle),
        y: touching.position.y + d * Math.sin(angle),
      };
    }
    const ball = objectAt(String(balls.length), position.x, position.y);
    if (balls.every((b) => gapBetween(b, ball) > -1e-12)) balls.push(ball);
  }
  const angle = between(random, 0, 2 * Math.PI);
  const offset = 0.5 * Math.sqrt(random());
  const shot = {
    direction: between(random, -0.35, 0.35),
    power: between(random, 0.3, 6),
    side: offset * Math.cos(angle),
    follow: offset * Math.sin(angle),
  };
  return { balls, shot };
}

/** PHY-19: checks that hold for every shot, made at every event. */
function checkInvariants(result: ShotResult) {
  let energy = Infinity;
  let time = 0;
  for (const event of result.events) {
    expect(event.time).toBeGreaterThanOrEqual(time);
    time = event.time;
    const balls = result.positionAt(time);
    const total = balls.reduce((sum, b) => sum + kineticEnergy(b), 0);
    expect(total).toBeLessThanOrEqual(energy * (1 + 1e-12) + 1e-18);
    energy = total;
    balls.forEach((a, i) => {
      for (const b of balls.slice(i + 1)) expect(gapBetween(a, b)).toBeGreaterThan(-1e-9);
    });
  }
  expect(result.events.at(-1)).toEqual({ type: 'stop', time: result.duration });
  expect(result.finalBalls.every((b) => b.motion === 'stationary')).toBe(true);
}

test('PHY-19: 300 random shots into clusters never overlap, gain energy or run on', () => {
  const random = seeded(3);
  let contacts = 0;
  for (let i = 0; i < 300; i++) {
    const { balls, shot } = scatter(random);
    const result = simulate(DEFAULT_PHYSICS, balls, shot);
    checkInvariants(result);
    contacts += result.events.filter((e) => e.type === 'contact').length;
  }
  expect(contacts).toBeGreaterThan(500);
});

test('PHY-16: a shot that touches nothing follows its free path', () => {
  const shot = { direction: 2, power: 3, side: 0.2, follow: 0.3 };
  const cue = cueAt(0, 0);
  const result = simulate(DEFAULT_PHYSICS, [cue, objectAt('1', 0.5, 0)], shot);
  const path = freePath(strike(cue, shot, DEFAULT_PHYSICS.cue), DEFAULT_PHYSICS);
  expect(result.finalBalls[0]).toEqual(path.at(-1)?.ball);
  expect(result.events.map((e) => e.type)).toEqual([
    ...path.slice(1).map(() => 'transition'),
    'stop',
  ]);
});

test('PHY-16: even the fastest thin hit cannot tunnel through', () => {
  // At 10 m/s the ball covers this 2 mm deep glance in under 2 ms.
  const y = 0.0472;
  const result = simulate(DEFAULT_PHYSICS, [cueAt(0, 0), objectAt('1', 1, y)], {
    direction: 0,
    power: 6,
    side: 0,
    follow: 0,
  });
  expect(result.events.filter((e) => e.type === 'contact')).toHaveLength(1);
});

test('PHY-17: the same shot gives bit-identical results', () => {
  const { balls, shot } = scatter(seeded(11));
  const [a, b] = [simulate(DEFAULT_PHYSICS, balls, shot), simulate(DEFAULT_PHYSICS, balls, shot)];
  expect(b.events).toStrictEqual(a.events);
  expect(b.finalBalls).toStrictEqual(a.finalBalls);
});

test('PHY-19: mirroring a shot mirrors the result', () => {
  const random = seeded(5);
  const flip = (b: Ball): Ball => ({
    ...b,
    position: { x: b.position.x, y: -b.position.y },
    velocity: { x: b.velocity.x, y: -b.velocity.y },
    spin: { x: -b.spin.x, y: b.spin.y, z: -b.spin.z },
  });
  for (let i = 0; i < 50; i++) {
    const { balls, shot } = scatter(random);
    const mirrored = { ...shot, direction: -shot.direction, side: -shot.side };
    const plain = simulate(DEFAULT_PHYSICS, balls, shot);
    const other = simulate(DEFAULT_PHYSICS, balls.map(flip), mirrored);
    expect(other.events).toEqual(plain.events);
    other.finalBalls.forEach((b, k) => {
      const a = plain.finalBalls[k];
      expect(b.position.x).toBe(a?.position.x);
      expect(b.position.y).toBe(-(a?.position.y ?? NaN));
    });
  }
});

test('PHY-18: a ball driven steadily into one it touches does not cause an event storm', () => {
  // Spinning on the spot, the cue ball pushes the other along: the worst case for an engine that
  // has only impacts.
  const cue = moving(CUE_BALL, cueBall, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 200, z: 0 });
  const d = 2 * Math.sqrt(cueBall.radius * objectBall.radius);
  for (const others of [1, 2, 3]) {
    const line = Array.from({ length: others }, (_, i) =>
      objectAt(String(i + 1), d + i * 2 * objectBall.radius, 0),
    );
    const result = run(DEFAULT_PHYSICS, [cue, ...line]);
    checkInvariants(result);
    expect(result.finalBalls.at(-1)?.position.x).toBeGreaterThan(d + 0.05);
    expect(result.events.length).toBeLessThan(MAX_EVENTS / 10);
  }
});

test('PHY-18: a frozen line passes the hit along and settles', () => {
  const line = Array.from({ length: 6 }, (_, i) =>
    objectAt(String(i + 1), 0.3 + i * 2 * objectBall.radius, 0),
  );
  const result = simulate(DEFAULT_PHYSICS, [cueAt(0, 0), ...line], {
    direction: 0,
    power: 3,
    side: 0,
    follow: 0,
  });
  checkInvariants(result);
  const x = result.finalBalls.map((b) => b.position.x);
  expect((x[6] ?? 0) - (line[5]?.position.x ?? 0)).toBeGreaterThan(
    5 * ((x[5] ?? 0) - (line[4]?.position.x ?? 0)),
  );
});

test('PHY-18: reaching the event cap fails loudly', () => {
  const { balls, shot } = scatter(seeded(1));
  const launched = balls.map((b) => (b.id === CUE_BALL ? strike(b, shot, DEFAULT_PHYSICS.cue) : b));
  expect(() => run(DEFAULT_PHYSICS, launched, 2)).toThrow(/within 2 events/);
});

test('PHY-18: impossible input is refused', () => {
  const shot = { direction: 0, power: 1, side: 0, follow: 0 };
  const play =
    (balls: Ball[], config: PhysicsConfig = DEFAULT_PHYSICS) =>
    () =>
      simulate(config, balls, shot);
  expect(play([cueAt(0, 0), objectAt('1', 0.04, 0)])).toThrow(/overlap/);
  expect(play([objectAt('1', 0, 0)])).toThrow(/no cue ball/);
  expect(play([cueAt(0, 0), objectAt('1', NaN, 0)])).toThrow(/finite/);
  expect(play([cueAt(0, 0), objectAt('1', 1, 0), objectAt('1', 2, 0)])).toThrow(/repeat/);
});
