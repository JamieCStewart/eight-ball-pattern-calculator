import { describe, expect, test } from 'vitest';
import { ballAtRest, CUE_BALL, potted, type Ball } from '../physics/ball';
import * as physics from '../physics/ballCollision';
import { DEFAULT_PHYSICS } from '../physics/config';
import * as physicsRack from '../physics/rack';
import { simulate } from '../physics/simulate';
import { onTable, tableShape } from '../physics/table';
import { moving, seeded } from '../physics/testing';
import { freePath } from '../physics/motion';
import {
  BLACK,
  canExtend,
  chooseBreak,
  colourOf,
  coloursOn,
  concede,
  extendTime,
  needsCall,
  newFrame,
  nextBreaker,
  placeCueBall,
  randomBreaker,
  stalemate,
  timeAllowed,
  timeFoul,
  type Frame,
} from './frame';
import { contactDistance, furthest, respot } from './geometry';
import { breakPoints, judge } from './judge';

const { table, cueBall, objectBall } = DEFAULT_PHYSICS;
const freshRack = () => physicsRack.breakPosition(DEFAULT_PHYSICS, { x: 0.3, y: 0.45 }, seeded(1));
const keepOnly = (...ids: string[]) => freshRack().map((b) => (ids.includes(b.id) ? b : potted(b)));

test('The rules agree with the physics about ball ids and contact distance', () => {
  for (const { id } of freshRack()) expect(colourOf(id)).toBe(physicsRack.colourOf(id));
  const [a, b] = freshRack();
  if (!a || !b) throw new Error('A rack has sixteen balls');
  expect(contactDistance(a, b)).toBe(physics.contactDistance(a, b));
});

test('RUL-1: a frame needs all sixteen balls', () => {
  expect(() => newFrame(0, freshRack().slice(1))).toThrow();
  expect(() => newFrame(0, keepOnly(CUE_BALL, BLACK))).toThrow();
});

test('RUL-2, RUL-4: a frame starts racked, with the cue ball in hand in baulk', () => {
  const balls = freshRack();
  expect(newFrame(1, balls)).toMatchObject({
    phase: 'break',
    player: 1,
    placement: 'baulk',
    balls,
  });
});

test('RUL-3: the first breaker is random, then breaks alternate, whoever broke after a re-rack', () => {
  const random = seeded(1);
  const picks = Array.from({ length: 1000 }, () => randomBreaker(random));
  const ones = picks.filter((p) => p === 1).length;
  expect(Math.abs(ones - 500)).toBeLessThan(50);

  const frame = newFrame(0, freshRack());
  expect(nextBreaker(frame)).toBe(1);
  const rebroken = chooseBreak(
    { ...frame, phase: 'break choice', player: 1 },
    'break',
    freshRack(),
  );
  expect(rebroken.player).toBe(1);
  expect(nextBreaker(rebroken)).toBe(1);
});

test('RUL-4: the cue ball may be on the break line but not beyond it', () => {
  const outcome = (x: number) => {
    const frame = placeCueBall(newFrame(0, freshRack()), { x, y: table.width / 2 });
    for (let seed = 0; ; seed++) {
      // The first break to score enough, so that only the placement is in question.
      const direction = 0.001 * seed;
      const shot = { direction, power: 7, side: 0, follow: 0 };
      const result = simulate(DEFAULT_PHYSICS, frame.balls, shot);
      const ruling = judge(frame, result, undefined, table);
      if (ruling.outcome !== 'illegal break') return ruling.outcome;
    }
  };
  expect(outcome(table.breakLineX)).not.toBe('standard foul');
  expect(outcome(table.breakLineX + 0.001)).toBe('standard foul');
});

describe('RUL-5: a ball scores if its centre passes the centre line, wherever it stops', () => {
  const rolling = (x: number, v: number): Ball[] => [
    ballAtRest(CUE_BALL, cueBall, { x: 0.2, y: 0.2 }),
    moving('red-1', objectBall, { x, y: 0.45 }, { x: v, y: 0 }, { x: 0, y: v / 0.0254, z: 0 }),
  ];
  // Rolling at v, it stops after v² / 2μg.
  const speedFor = (distance: number) =>
    -Math.sqrt(2 * DEFAULT_PHYSICS.cloth.rollingResistance * DEFAULT_PHYSICS.gravity * distance);
  const crossed = (balls: Ball[]) => {
    const still = { direction: 0, power: 0, side: 0, follow: 0 };
    return breakPoints(simulate(DEFAULT_PHYSICS, balls, still), table).crossed;
  };
  const start = table.length / 2 + 0.2;

  test('its centre 1 mm past counts, though most of the ball is not', () => {
    expect(crossed(rolling(start, speedFor(0.201)))).toEqual(['red-1']);
  });
  test('its centre 1 mm short does not, though much of the ball is over', () => {
    expect(crossed(rolling(start, speedFor(0.199)))).toEqual([]);
  });
  test('it still counts after bouncing off the baulk cushion and going back over', () => {
    const balls = rolling(start, -3.5);
    const result = simulate(DEFAULT_PHYSICS, balls, { direction: 0, power: 0, side: 0, follow: 0 });
    expect(result.finalBalls[1]?.position.x).toBeGreaterThan(table.length / 2);
    expect(breakPoints(result, table).crossed).toEqual(['red-1']);
  });
  test('it counts if it crosses and curls back between events', () => {
    // Sliding with heavy reverse spin, it turns round on the cloth without touching anything.
    const ball = moving(
      'red-1',
      objectBall,
      { x: start, y: 0.45 },
      { x: -1, y: 0 },
      { x: 0, y: 150, z: 0 },
    );
    const path = freePath(ball, DEFAULT_PHYSICS);
    const most = furthest(path, { x: -1, y: 0 });
    // It stops going forward after v² / 2μg.
    expect(most).toBeCloseTo(-start + 1 / (2 * 0.2 * 9.81), 12);
    expect(-(path[1]?.ball.position.x ?? NaN)).toBeLessThan(most - 0.01);
  });
});

describe('RUL-10: re-spotting', () => {
  const black = potted(ballAtRest(BLACK, objectBall, { x: 0, y: 0 }));
  const at = (x: number, y = table.width / 2, id = `red-${x}`) =>
    ballAtRest(id, objectBall, { x, y });
  const spot = table.eightBallSpotX;
  const d = 2 * objectBall.radius;

  test('on the spot if there is room', () => {
    const ball = respot(black, [at(spot + d)], table);
    expect(ball).toMatchObject({ motion: 'stationary', position: { x: spot, y: table.width / 2 } });
  });
  test('else as near as possible towards the top cushion', () => {
    expect(respot(black, [at(spot - 0.01)], table).position.x).toBeCloseTo(spot - 0.01 + d, 12);
    const offLine = respot(black, [at(spot, table.width / 2 + 0.03)], table);
    expect(offLine.position.x).toBeCloseTo(spot + Math.sqrt(d ** 2 - 0.03 ** 2), 12);
  });
  test('else as near as possible towards the bottom cushion', () => {
    const wall = Array.from({ length: 9 }, (_, i) => at(spot + i * d));
    expect(respot(black, wall, table).position.x).toBeCloseTo(spot - d, 12);
  });
  test('potted balls are not in the way, the cue ball is', () => {
    expect(respot(black, [potted(at(spot))], table).position.x).toBe(spot);
    const cue = ballAtRest(CUE_BALL, cueBall, { x: spot, y: table.width / 2 });
    const { x } = respot(black, [cue], table).position;
    expect(x - spot).toBeCloseTo(physics.contactDistance(cue, black), 12);
  });
  test('always somewhere the physics accepts', () => {
    const shape = tableShape(table);
    for (let seed = 0; seed < 500; seed++) {
      const random = seeded(seed);
      const others = physicsRack.scatter(DEFAULT_PHYSICS, 15, random).filter((b) => b.id !== BLACK);
      const ball = respot(black, others, table);
      expect(onTable(ball, table, shape, 0)).toBe(true);
      for (const b of others) expect(physics.gapBetween(ball, b)).toBeGreaterThan(-1e-9);
    }
  });
});

describe('Balls on', () => {
  const play = (groups: Frame['groups'], ...ids: string[]): Frame => ({
    ...newFrame(0, freshRack()),
    phase: 'play',
    placement: 'as it lies',
    groups,
    balls: keepOnly(CUE_BALL, BLACK, ...ids),
  });
  test('RUL-14: your group, then the black once it is cleared', () => {
    expect(coloursOn(play(['red', 'yellow'], 'red-1', 'yellow-1'))).toEqual(['red']);
    expect(coloursOn(play(['red', 'yellow'], 'yellow-1'))).toEqual(['black']);
  });
  test('RUL-14: either colour while the table is open', () => {
    expect(coloursOn(play(undefined, 'red-1', 'yellow-1'))).toEqual(['red', 'yellow']);
    expect(coloursOn(play(undefined, 'yellow-1'))).toEqual(['yellow']);
    expect(coloursOn(play(undefined))).toEqual(['black']);
  });
  test('RUL-11: an open table needs a call, of a group with balls left', () => {
    const frame = play(undefined, 'yellow-1');
    expect(needsCall(frame)).toBe(true);
    expect(needsCall(play(['red', 'yellow'], 'red-1'))).toBe(false);
    expect(needsCall(newFrame(0, freshRack()))).toBe(false);
    const shot = { direction: 0, power: 1, side: 0, follow: 0 };
    const result = simulate(DEFAULT_PHYSICS, frame.balls, shot);
    expect(() => judge(frame, result, undefined, table)).toThrow();
    expect(() => judge(frame, result, 'red', table)).toThrow();
    expect(() => judge(frame, result, 'yellow', table)).not.toThrow();
  });
});

test('RUL-24: a stalemate goes back to the original breaker, even after a re-rack', () => {
  const frame: Frame = { ...newFrame(0, freshRack()), phase: 'play', player: 1 };
  expect(stalemate(frame, freshRack()).frame).toMatchObject({ phase: 'break', player: 0 });
  expect(() => stalemate(newFrame(0, freshRack()), freshRack())).toThrow();
});

test('RUL-25: 45 s a shot, and one 15 s extension per player per frame', () => {
  const frame = newFrame(0, freshRack(), true);
  expect(timeAllowed(frame)).toBe(45);
  const longer = extendTime(frame);
  expect(timeAllowed(longer)).toBe(60);
  expect(canExtend(longer)).toBe(false);
  expect(() => extendTime(longer)).toThrow();
  // The opponent still has theirs, and the extra time lasts for one shot only.
  const { frame: next } = timeFoul({ ...longer, phase: 'play' });
  expect(timeAllowed(next)).toBe(45);
  expect(next.player).toBe(1);
  expect(canExtend(next)).toBe(true);
  // A re-rack is still the same frame.
  const again = stalemate({ ...next, phase: 'play' }, freshRack()).frame;
  expect(again).toMatchObject({ player: 0, extensionUsed: [true, false], clock: true });
});

test('RUL-25: the clock is off by default', () => {
  const frame = newFrame(0, freshRack());
  expect(timeAllowed(frame)).toBe(Infinity);
  expect(canExtend(frame)).toBe(false);
  expect(() => timeFoul(frame)).toThrow();
});

describe('RUL-26: the judge is pure and refuses misuse', () => {
  const frame = newFrame(0, freshRack());
  const shot = { direction: 0, power: 5, side: 0, follow: 0 };
  const result = simulate(DEFAULT_PHYSICS, frame.balls, shot);
  test('the same shot gets the same ruling and nothing passed in changes', () => {
    const before = structuredClone(frame);
    const first = judge(frame, result, undefined, table);
    expect(judge(frame, result, undefined, table)).toStrictEqual(first);
    expect(frame).toStrictEqual(before);
  });
  test('it will not judge a shot from another position, or once the frame is over', () => {
    const other = {
      ...frame,
      balls: freshRack().map((b) => ({ ...b, position: { x: 1, y: 0.1 } })),
    };
    expect(() => judge(other, result, undefined, table)).toThrow();
    const { frame: over } = concede(frame, 1);
    expect(over.winner).toBe(0);
    expect(() => judge(over, result, undefined, table)).toThrow();
    expect(() => concede(over, 0)).toThrow();
  });
  test('a cue ball that is not in hand cannot be moved', () => {
    const playing: Frame = { ...frame, phase: 'play', placement: 'as it lies' };
    expect(() => placeCueBall(playing, { x: 0.1, y: 0.1 })).toThrow();
  });
});
