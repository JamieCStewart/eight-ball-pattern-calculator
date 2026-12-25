import { expect, test } from 'vitest';
import { speed } from '../physics/ball';
import { DEFAULT_PHYSICS } from '../physics/config';
import { ballAt } from '../physics/motion';
import { ENDLESS } from '../physics/testing';
import { overlaps, playLabShot, rollSpeed } from './labShot';

test('Lab readings match the physics of a stun shot', () => {
  const lab = playLabShot(
    ENDLESS,
    { x: 0, y: 0 },
    { direction: 0.5, power: 2, side: 0, follow: 0 },
  );
  const v = speed(lab.launch);
  const { slidingFriction, rollingResistance } = DEFAULT_PHYSICS.cloth;
  const g = DEFAULT_PHYSICS.gravity;
  expect(lab.slideDistance).toBeCloseTo((12 * v ** 2) / (49 * slidingFriction * g), 9);
  expect(lab.distance - lab.slideDistance).toBeCloseTo(
    lab.slideEndSpeed ** 2 / (2 * rollingResistance * g),
    9,
  );
  expect(lab.squirt).toBe(0);
  expect(rollSpeed(lab.launch)).toBeCloseTo(0, 12);
  const rolling = ballAt(lab.path, lab.slideTime + 0.1, DEFAULT_PHYSICS);
  expect(rollSpeed(rolling)).toBeCloseTo(speed(rolling), 12);
});

const straight = (follow: number) =>
  playLabShot(
    ENDLESS,
    { x: 0.6, y: 0.4572 },
    { direction: 0, power: 1.8, side: 0, follow },
    { x: 0.9, y: 0.4572 },
  );
/** How far the cue ball ends beyond the point where it hit the object ball. */
const beyond = (lab: ReturnType<typeof playLabShot>) =>
  lab.final.position.x - (lab.contact?.at.x ?? NaN);

test('PHY-13: the same straight shot stops nearly dead, runs through or comes back', () => {
  expect(Math.abs(beyond(straight(-0.06)))).toBeLessThan(0.15);
  expect(beyond(straight(0.4))).toBeGreaterThan(1);
  expect(beyond(straight(-0.45))).toBeLessThan(-1);
});

test('Lab contact readings describe a half-ball hit', () => {
  const { objectBall } = DEFAULT_PHYSICS;
  const rolling = { direction: 0, power: 1.8, side: 0, follow: 0.4 };
  const start = { x: 0.6, y: 0.4572 - objectBall.radius };
  const object = { x: 0.9, y: 0.4572 };
  const degrees = 180 / Math.PI;
  const real = playLabShot(ENDLESS, start, rolling, object).contact;
  expect((real?.cut ?? 0) * degrees).toBeCloseTo(31.1, 1);
  // The usual rule of thumb, 30–35°, is for equal balls. Our lighter cue ball turns further.
  const equal = playLabShot({ ...ENDLESS, cueBall: objectBall }, start, rolling, object).contact;
  expect((equal?.cut ?? 0) * degrees).toBeCloseTo(30, 9);
  expect((equal?.deflection ?? 0) * degrees).toBeGreaterThan(30);
  expect((equal?.deflection ?? 0) * degrees).toBeLessThan(35);
  expect((real?.deflection ?? 0) * degrees).toBeGreaterThan(37);
  expect((real?.deflection ?? 0) * degrees).toBeLessThan(40);
});

test('The Lab knows when the balls would be placed on top of each other', () => {
  expect(overlaps(DEFAULT_PHYSICS, { x: 0, y: 0 }, { x: 0.04, y: 0 })).toBe(true);
  expect(overlaps(DEFAULT_PHYSICS, { x: 0, y: 0 }, { x: 0.05, y: 0 })).toBe(false);
});

test('PHY-14: Lab cushion readings show side opening and closing the rebound', () => {
  const start = { x: 0.4, y: 0.3 };
  const play = (degrees: number, side: number) =>
    playLabShot(DEFAULT_PHYSICS, start, {
      direction: (degrees * Math.PI) / 180,
      power: 1.5,
      side,
      follow: 0,
    }).cushion;
  // 20° from square to the left-hand cushion, going up and to the right.
  const [left, none, right] = [-0.45, 0, 0.45].map((side) => {
    const c = play(70, side);
    expect(c?.part).toBe('nose');
    // Squirt turns the path by a couple of degrees.
    expect(Math.abs(((c?.angleIn ?? NaN) * 180) / Math.PI - 20)).toBeLessThan(3);
    return c?.angleOut ?? NaN;
  });
  // Here right side is running side and left is check side.
  const degree = Math.PI / 180;
  expect(right).toBeGreaterThan((none ?? NaN) + 5 * degree);
  expect(left).toBeLessThan((none ?? NaN) - 5 * degree);
  // The same shot aimed the other way along the cushion reads the same.
  expect(play(110, -0.45)?.angleOut).toBeCloseTo(right ?? NaN, 9);
});
