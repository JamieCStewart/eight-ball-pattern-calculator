import { expect, test } from 'vitest';
import { kineticEnergy, speed, type Ball } from './ball';
import { DEFAULT_PHYSICS } from './config';
import { bounce } from './cushionCollision';
import { between, moving, seeded } from './testing';

const { cueBall, objectBall } = DEFAULT_PHYSICS;
const INTO = { x: 0, y: 1 };
const DEGREES = 180 / Math.PI;

/** Angle of a ball's path from square to the cushion; positive towards +x. */
const fromSquare = (ball: Ball) => Math.atan2(ball.velocity.x, -ball.velocity.y) * DEGREES;

/** A cue ball rolling into the cushion, `angle` degrees off square, with side spin as a surface speed. */
function rebound(angle: number, side: number, speed = 1): Ball {
  const [x, y] = [speed * Math.sin(angle / DEGREES), speed * Math.cos(angle / DEGREES)];
  const r = cueBall.radius;
  const spin = { x: -y / r, y: x / r, z: side / r };
  return bounce(moving('cue', cueBall, { x: 0, y: 0 }, { x, y }, spin), INTO, DEFAULT_PHYSICS);
}

test('PHY-14: side spin turns the rebound, right side to the right', () => {
  expect(fromSquare(rebound(0, 0))).toBeCloseTo(0, 9);
  // Anticlockwise spin is right-hand side. Coming back, the player's right is +x.
  expect(fromSquare(rebound(0, 0.8))).toBeGreaterThan(5);
  expect(fromSquare(rebound(0, -0.8))).toBeCloseTo(-fromSquare(rebound(0, 0.8)), 9);
});

test('PHY-14: at an angle, running side opens the rebound and check side closes it', () => {
  const plain = fromSquare(rebound(35, 0));
  expect(fromSquare(rebound(35, 0.8))).toBeGreaterThan(plain + 5);
  expect(fromSquare(rebound(35, -0.8))).toBeLessThan(plain - 3);
});

test('PHY-14: the same impact at any speed scales exactly, and mirrors exactly', () => {
  const [slow, fast] = [rebound(35, 0.5), rebound(35, 1.5, 3)];
  expect(speed(fast) / speed(slow)).toBeCloseTo(3, 9);
  expect(fromSquare(fast)).toBeCloseTo(fromSquare(slow), 9);
  const [left, right] = [rebound(-35, -0.5), rebound(35, 0.5)];
  expect(left.velocity).toEqual({ x: -right.velocity.x, y: right.velocity.y });
  expect(left.spin.z).toBe(-right.spin.z);
});

test('PHY-14: the direction the cushion faces makes no difference', () => {
  const ball = moving('a', objectBall, { x: 0, y: 0 }, { x: 0.7, y: 1.1 }, { x: 9, y: -30, z: 25 });
  const plain = bounce(ball, INTO, DEFAULT_PHYSICS);
  // Everything turned by a quarter turn clockwise.
  const turned = bounce(
    moving('a', objectBall, { x: 0, y: 0 }, { x: 1.1, y: -0.7 }, { x: -30, y: -9, z: 25 }),
    { x: 1, y: 0 },
    DEFAULT_PHYSICS,
  );
  expect(turned.velocity.x).toBeCloseTo(plain.velocity.y, 12);
  expect(turned.velocity.y).toBeCloseTo(-plain.velocity.x, 12);
  expect(turned.spin.z).toBeCloseTo(plain.spin.z, 9);
});

test('PHY-19: no cushion impact gains energy, and every ball leaves the cushion', () => {
  const random = seeded(14);
  for (let i = 0; i < 5000; i++) {
    const scale = 10 ** between(random, -5, 1);
    const spec = random() < 0.5 ? cueBall : objectBall;
    const any = () => between(random, -1, 1) * scale;
    // Some impacts square, some almost along the cushion, some with next to no spin.
    const spinny = random() < 0.2 ? 1e-3 : 1 / spec.radius;
    const ball = moving(
      'a',
      spec,
      { x: 0, y: 0 },
      { x: any(), y: random() < 0.1 ? 0 : Math.abs(any()) * (random() < 0.3 ? 1e-4 : 1) },
      { x: any() * spinny, y: any() * spinny, z: any() * spinny },
    );
    const after = bounce(ball, INTO, DEFAULT_PHYSICS);
    expect(kineticEnergy(after)).toBeLessThanOrEqual(kineticEnergy(ball) * (1 + 1e-12));
    expect(after.velocity.y).toBeLessThanOrEqual(0);
  }
});

test('PHY-14: a ball moving away is left alone', () => {
  const ball = moving('a', cueBall, { x: 0, y: 0 }, { x: 1, y: -0.1 });
  expect(bounce(ball, INTO, DEFAULT_PHYSICS)).toBe(ball);
});
