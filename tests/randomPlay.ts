/** RUL-26: whole frames of random legal play, shared by the four parts of the 1,000-frame test. */
import { expect } from 'vitest';
import type { Ball, Vec2 } from '../src/physics/ball';
import { gapBetween } from '../src/physics/ballCollision';
import { DEFAULT_PHYSICS } from '../src/physics/config';
import { aimAt, breakPosition, randomBreak } from '../src/physics/rack';
import { between, seeded, type Random } from '../src/physics/random';
import { simulate } from '../src/physics/simulate';
import { onTable, tableShape } from '../src/physics/table';
import {
  awaitsShot,
  chooseBreak,
  colourOf,
  coloursOn,
  CUE,
  left,
  needsCall,
  newFrame,
  placeCueBall,
  randomBreaker,
  type Frame,
  type Ruling,
} from '../src/rules/frame';
import { contactDistance, inPlay } from '../src/rules/geometry';
import { judge } from '../src/rules/judge';

const { table, cue } = DEFAULT_PHYSICS;
const shape = tableShape(table);
/** Frames in each part. The parts are separate files only so that they run at the same time. */
const FRAMES = 250;
/** Far more than any of these frames needs. */
const MAX_SHOTS = 2000;

const pick = <T>(random: Random, from: readonly T[]): T => {
  const item = from[Math.floor(random() * from.length)];
  if (item === undefined) throw new Error('Nothing to pick from');
  return item;
};

const cueOf = (frame: Frame): Ball => {
  const ball = frame.balls.find((b) => b.id === CUE);
  if (!ball) throw new Error('There is always a cue ball');
  return ball;
};

/** Anywhere legal for a cue ball in hand. */
function place(frame: Frame, random: Random): Frame {
  if (frame.placement === 'as it lies') return frame;
  const limit = frame.placement === 'baulk' ? table.breakLineX : table.length;
  for (;;) {
    const position: Vec2 = { x: between(random, 0, limit), y: between(random, 0, table.width) };
    const placed = placeCueBall(frame, position);
    const ball = cueOf(placed);
    const clear = placed.balls.every((b) => b.id === CUE || !inPlay(b) || gapBetween(ball, b) > 0);
    if (clear && onTable(ball, table, shape, 0)) return placed;
  }
}

/** Aim at a ball that is on, usually at the angle for a random pocket if that can be cut. */
function aim(frame: Frame, random: Random): number {
  const on = coloursOn(frame);
  const targets = frame.balls.filter((b) => {
    const colour = colourOf(b.id);
    return inPlay(b) && colour && on.includes(colour);
  });
  const [ball, target] = [cueOf(frame), pick(random, targets)];
  const { centre } = pick(random, shape.pockets).drop;
  const { x, y } = target.position;
  const back = contactDistance(ball, target) / Math.hypot(centre.x - x, centre.y - y);
  const [gx, gy] = [x - (centre.x - x) * back, y - (centre.y - y) * back];
  const [dx, dy] = [gx - ball.position.x, gy - ball.position.y];
  if (dx * (x - gx) + dy * (y - gy) > 0) return Math.atan2(dy, dx) + between(random, -0.01, 0.01);
  return aimAt(ball, target, between(random, -0.9, 0.9));
}

function shoot(frame: Frame, random: Random): { before: Frame; ruling: Ruling } {
  if (frame.phase === 'break') {
    const { balls, direction } = randomBreak(DEFAULT_PHYSICS, random);
    const before = { ...frame, balls };
    const shot = { direction, power: between(random, 4, cue.maxSpeed), side: 0, follow: 0 };
    const result = simulate(DEFAULT_PHYSICS, balls, shot);
    return { before, ruling: judge(before, result, undefined, table) };
  }
  const before = place(frame, random);
  const result = simulate(DEFAULT_PHYSICS, before.balls, {
    direction: aim(before, random),
    power: between(random, 0.3, 3),
    side: between(random, -0.3, 0.3),
    follow: between(random, -0.3, 0.3),
  });
  const groups = (['red', 'yellow'] as const).filter((g) => left(before, g) > 0);
  const call = needsCall(before) ? pick(random, groups) : undefined;
  return { before, ruling: judge(before, result, call, table) };
}

/** What must be true of any ruling, whatever the shot. */
function check(before: Frame, { outcome, reason, frame }: Ruling): void {
  const same = frame.player === before.player;
  const over = outcome === 'win' || outcome === 'loss of frame';
  const wrong: string[] = [];
  const must = (ok: boolean, what: string) => {
    if (!ok) wrong.push(what);
  };
  must((frame.phase === 'over') === over, 'over exactly when won or lost');
  must((frame.winner !== undefined) === over, 'a winner exactly when over');
  must(over || same === (outcome === 'continue'), 'the turn passes unless it continues');
  must((frame.phase === 'break choice') === (outcome === 'illegal break'), 'choice of break');
  must(outcome !== 'standard foul' || frame.placement === 'anywhere', 'in hand after a foul');
  must(!before.groups || frame.groups === before.groups, 'groups never change once decided');
  must(!frame.groups || outcome !== 'standard foul' || !!before.groups, 'not decided on a foul');
  must(/\[.+\]$/.test(reason), 'a reason citing a clause');
  must(frame.balls.length === 16, 'sixteen balls');
  const black = frame.balls.find((b) => colourOf(b.id) === 'black');
  if (frame.phase === 'play') {
    must(!!black && inPlay(black), 'the black is on the table while play goes on');
    must(inPlay(cueOf(frame)) || frame.placement !== 'as it lies', 'a cue ball to play');
    for (const [i, b] of before.balls.entries()) {
      const after = frame.balls[i];
      must(inPlay(b) || b.id === CUE || (!!after && !inPlay(after)), 'potted balls stay potted');
    }
  }
  if (wrong.length > 0) throw new Error(`${outcome}: ${reason}: ${wrong.join('; ')}`);
}

/** Play frames with seeds `part`·250 onwards, each to its end, and check every ruling. */
export function playFrames(part: number): void {
  const count: Record<string, number> = {};
  let shots = 0;
  for (let seed = part * FRAMES; seed < (part + 1) * FRAMES; seed++) {
    const random = seeded(seed);
    const rackUp = () => breakPosition(DEFAULT_PHYSICS, { x: 0.3, y: 0.45 }, random);
    let frame = newFrame(randomBreaker(random), rackUp());
    let played = 0;
    while (frame.phase !== 'over') {
      if (!awaitsShot(frame)) {
        frame = chooseBreak(frame, pick(random, ['break', 'hand back'] as const), rackUp());
        continue;
      }
      if (++played > MAX_SHOTS) throw new Error(`Frame ${seed} did not end`);
      const { before, ruling } = shoot(frame, random);
      check(before, ruling);
      count[ruling.outcome] = (count[ruling.outcome] ?? 0) + 1;
      frame = ruling.frame;
    }
    shots += played;
  }
  const { win = 0, 'loss of frame': lost = 0 } = count;
  expect(win + lost).toBe(FRAMES);
  // Every kind of ruling came up, and frames ended both ways.
  for (const outcome of ['continue', 'loss of turn', 'standard foul', 'illegal break']) {
    expect(count[outcome], outcome).toBeGreaterThan(10);
  }
  expect(win).toBeGreaterThan(10);
  expect(lost).toBeGreaterThan(10);
  expect(shots).toBeGreaterThan(10 * FRAMES);
}
