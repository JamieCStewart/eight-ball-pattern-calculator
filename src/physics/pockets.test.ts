import { expect, test } from 'vitest';
import { ballAtRest, CUE_BALL, type Ball, type Vec2 } from './ball';
import { gapBetween } from './ballCollision';
import { APOLLO_II, DEFAULT_PHYSICS } from './config';
import type { Shot } from './cueStrike';
import { run, simulate, type ShotResult } from './simulate';
import { onTable, reach, tableShape } from './table';
import { between, moving, seeded, violations } from './testing';

const { cueBall, objectBall } = DEFAULT_PHYSICS;
const { length, width } = APOLLO_II;
const shape = tableShape(APOLLO_II);
const pots = (result: ShotResult) => result.events.filter((e) => e.type === 'pot');
const cushions = (result: ShotResult) => result.events.filter((e) => e.type === 'cushion');
const play = (start: Vec2, shot: Partial<Shot>) =>
  simulate(DEFAULT_PHYSICS, [ballAtRest(CUE_BALL, cueBall, start)], {
    direction: 0,
    power: 1,
    side: 0,
    follow: 0,
    ...shot,
  });

test('PHY-15: a ball played straight into the heart of each pocket drops without a touch', () => {
  const centre = { x: length / 2, y: width / 2 };
  for (const { id, drop } of shape.pockets) {
    // Along the pocket's axis: square to the table for the middles, at 45° for the corners.
    const away = {
      x: Math.sign(Math.round((centre.x - drop.centre.x) * 1e6)),
      y: Math.sign(centre.y - drop.centre.y),
    };
    const start = { x: drop.centre.x + 0.4 * away.x, y: drop.centre.y + 0.4 * away.y };
    const direction = Math.atan2(-away.y, -away.x);
    const result = play(start, { direction, power: 2 });
    expect(result.events.map((e) => e.type)).toContain('pot');
    expect(cushions(result)).toHaveLength(0);
    expect(pots(result)[0]).toMatchObject({ ball: CUE_BALL, pocket: id });
    // Potted exactly as its centre reaches the drop edge.
    const [ball] = result.finalBalls;
    const { x, y } = ball?.position ?? { x: NaN, y: NaN };
    expect(Math.hypot(x - drop.centre.x, y - drop.centre.y)).toBeCloseTo(drop.radius, 12);
  }
});

test('PHY-15: just short of the drop edge, a ball hangs over the pocket', () => {
  // Roll towards the middle pocket at the speed that runs out 1 mm short of the edge, then 1 mm past.
  const edge = APOLLO_II.middlePocket.dropOffset;
  const from = 0.3;
  const roll = (stop: number) => {
    const { cloth, gravity } = DEFAULT_PHYSICS;
    const v = Math.sqrt(2 * cloth.rollingResistance * gravity * (from - stop));
    const spin = { x: v / objectBall.radius, y: 0, z: 0 };
    return run(DEFAULT_PHYSICS, [
      moving('1', objectBall, { x: length / 2, y: from }, { x: 0, y: -v }, spin),
    ]);
  };
  expect(pots(roll(edge + 0.001))).toHaveLength(0);
  expect(pots(roll(edge - 0.001))).toHaveLength(1);
});

test('PHY-15: the same line at the jaws rattles out when hard and drops when soft', () => {
  const start = { x: 1.2, y: 0.0425 };
  const hard = play(start, { power: 3.6 });
  expect(pots(hard)).toHaveLength(0);
  const first = hard.events.findIndex((e) => e.type === 'cushion');
  const rattle = hard.events.slice(first, first + 4);
  expect(rattle.every((e) => e.type === 'cushion' && e.part === 'jaw')).toBe(true);
  expect((rattle[3]?.time ?? NaN) - (rattle[0]?.time ?? NaN)).toBeLessThan(0.2);
  expect(pots(play(start, { power: 0.48 }))).toHaveLength(1);
});

test('PHY-15: slow and fast balls over a grid of pocket entry points never escape', () => {
  let [potted, missed, most] = [0, 0, 0];
  for (const { drop, jaws } of shape.pockets.slice(0, 2)) {
    const [a, b] = [jaws[0].join, jaws[1].join];
    const mouth = Math.hypot(b.x - a.x, b.y - a.y);
    const across = { x: (b.x - a.x) / mouth, y: (b.y - a.y) / mouth };
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const inwards = Math.atan2(drop.centre.y - middle.y, drop.centre.x - middle.x);
    for (const spec of [cueBall, objectBall]) {
      for (let i = -6; i <= 6; i++) {
        for (let j = -4; j <= 4; j++) {
          for (const v of [0.05, 0.3, 1, 3, 10]) {
            for (const spin of [-1, 0, 1]) {
              // Aim through a point of the mouth, at an angle, from 15 cm away.
              const heading = inwards + (j / 4) * 1.4;
              const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
              const s = (i / 13) * mouth;
              const start = {
                x: middle.x + s * across.x - 0.15 * cos,
                y: middle.y + s * across.y - 0.15 * sin,
              };
              const ball = moving(
                '1',
                spec,
                start,
                { x: v * cos, y: v * sin },
                { x: (-v * sin) / spec.radius, y: (v * cos) / spec.radius, z: (spin * v) / 0.024 },
              );
              if (!onTable(ball, APOLLO_II, shape, 0)) continue;
              const result = run(DEFAULT_PHYSICS, [ball]);
              expect(violations(DEFAULT_PHYSICS, result)).toEqual([]);
              most = Math.max(most, result.events.length);
              if (pots(result).length > 0) potted++;
              else missed++;
            }
          }
        }
      }
    }
  }
  expect(potted).toBeGreaterThan(500);
  expect(missed).toBeGreaterThan(500);
  // PHY-18: and none of them gets stuck in a storm of tiny bounces.
  expect(most).toBeLessThan(1000);
});

/** A cue ball and up to seven others anywhere on the table, one of them frozen to a cushion. */
function scatter(random: () => number): { balls: Ball[]; shot: Shot } {
  const frozen = {
    x: between(random, 0.2, 0.7),
    y: reach(objectBall.radius, APOLLO_II.noseHeight),
  };
  const balls = [ballAtRest('1', objectBall, frozen)];
  while (balls.length < 8) {
    const p = { x: between(random, 0, length), y: between(random, 0, width) };
    const [id, spec] =
      balls.length === 1 ? [CUE_BALL, cueBall] : [String(balls.length), objectBall];
    const ball = ballAtRest(id, spec, p);
    if (!onTable(ball, APOLLO_II, shape, 0)) continue;
    if (balls.every((b) => gapBetween(b, ball) > 0)) balls.push(ball);
  }
  const angle = between(random, 0, 2 * Math.PI);
  const offset = 0.5 * Math.sqrt(random());
  const shot = {
    direction: between(random, -Math.PI, Math.PI),
    power: between(random, 0.3, 6),
    side: offset * Math.cos(angle),
    follow: offset * Math.sin(angle),
  };
  return { balls, shot };
}

test('PHY-19: 200 random shots with balls all over the table stay legal', () => {
  const random = seeded(15);
  let [potted, bounced] = [0, 0];
  for (let i = 0; i < 200; i++) {
    const { balls, shot } = scatter(random);
    const result = simulate(DEFAULT_PHYSICS, balls, shot);
    expect(violations(DEFAULT_PHYSICS, result)).toEqual([]);
    potted += pots(result).length;
    bounced += cushions(result).length;
  }
  expect(potted).toBeGreaterThan(50);
  expect(bounced).toBeGreaterThan(500);
});

test('PHY-19: mirroring a shot off cushions and jaws mirrors the result', () => {
  const random = seeded(16);
  for (let i = 0; i < 200; i++) {
    const start = { x: between(random, 0.1, 1.7), y: between(random, 0.1, 0.8) };
    const shot = {
      direction: between(random, -Math.PI, Math.PI),
      power: between(random, 0.3, 3),
      side: between(random, -0.3, 0.3),
      follow: between(random, -0.3, 0.3),
    };
    const plain = play(start, shot);
    const other = play(
      { x: start.x, y: width - start.y },
      { ...shot, direction: -shot.direction, side: -shot.side },
    );
    expect(other.events.map((e) => e.type)).toEqual(plain.events.map((e) => e.type));
    // The two are not computed identically, and each jaw magnifies the rounding.
    const [a, b] = [plain.finalBalls[0], other.finalBalls[0]];
    expect(Math.abs((b?.position.x ?? NaN) - (a?.position.x ?? NaN))).toBeLessThan(1e-9);
    expect(Math.abs((b?.position.y ?? NaN) + (a?.position.y ?? NaN) - width)).toBeLessThan(1e-9);
  }
});

test('PHY-18: a ball driven steadily into a cushion settles', () => {
  const y = reach(cueBall.radius, APOLLO_II.noseHeight);
  // Spinning towards the right-hand cushion it is touching.
  const ball = moving(CUE_BALL, cueBall, { x: 0.5, y }, { x: 0, y: 0 }, { x: 200, y: 0, z: 40 });
  const result = run(DEFAULT_PHYSICS, [ball]);
  expect(violations(DEFAULT_PHYSICS, result)).toEqual([]);
  expect(cushions(result).length).toBeGreaterThan(5);
  expect(result.events.length).toBeLessThan(5000);
});

test('PHY-15: a potted ball stays potted and is out of the way of the next shot', () => {
  const [gone] = play(
    { x: 1.5, y: width / 2 },
    {
      direction: Math.atan2(-width / 2 - 0.028, length + 0.028 - 1.5),
    },
  ).finalBalls;
  expect(gone?.motion).toBe('potted');
  if (!gone) return;
  const shot = { direction: 0, power: 1, side: 0, follow: 0 };
  expect(() => simulate(DEFAULT_PHYSICS, [gone], shot)).toThrow(/no cue ball/);
  const other = { ...gone, id: '1' };
  const cue = ballAtRest(CUE_BALL, cueBall, { x: 0.5, y: 0.3 });
  const next = simulate(DEFAULT_PHYSICS, [cue, other, { ...other, id: '2' }], shot);
  expect(next.finalBalls.slice(1)).toEqual([other, { ...other, id: '2' }]);
});

test('PHY-15: a ball placed in a cushion or off the table is refused', () => {
  expect(() => play({ x: 0.5, y: 0.01 }, {})).toThrow(/not on the table/);
  expect(() => play({ x: -1, y: 0.4 }, {})).toThrow(/not on the table/);
});
