import type { Ball } from '../physics/ball';
import type { TableConfig } from '../physics/config';
import type { Colour } from '../physics/rack';
import type { ShotResult } from '../physics/simulate';
import {
  awaitsShot,
  BLACK,
  breakChoice,
  colourOf,
  coloursOn,
  CUE,
  left,
  needsCall,
  opponent,
  ruling,
  type Frame,
  type Group,
  type Ruling,
} from './frame';
import { furthest, inPlay, isTouching, respot, TOUCHING } from './geometry';

/** RUL-5: points a break must score. */
export const BREAK_POINTS = 3;

/** Rounding error allowed in a position (m) or in the cosine of an angle. */
const ROUNDING = 1e-9;

/** Object balls potted by a shot, in order. */
const pottedBy = (result: ShotResult): string[] =>
  result.events.flatMap((e) => (e.type === 'pot' && e.ball !== CUE ? [e.ball] : []));

const pathOf = (result: ShotResult, id: string) => {
  const path = result.paths.find((p) => p[0]?.ball.id === id);
  const first = path?.[0];
  if (!path || !first) throw new Error(`Ball ${id} has no path`);
  return { path, start: first.ball };
};

/**
 * RUL-5: the balls that scored on a break: those potted, and others whose centre passed the line
 * between the middle pockets, towards baulk, at any time.
 */
export function breakPoints(
  result: ShotResult,
  table: TableConfig,
): { readonly potted: readonly string[]; readonly crossed: readonly string[] } {
  const potted = pottedBy(result);
  const crossed = result.paths.flatMap((path) => {
    const id = path[0]?.ball.id;
    if (id === undefined || id === CUE || potted.includes(id)) return [];
    return furthest(path, { x: -1, y: 0 }) > -table.length / 2 ? [id] : [];
  });
  return { potted, crossed };
}

/** What the cue ball met first. */
interface FirstContact {
  readonly colours: readonly Colour[];
  readonly time: number;
  /** Events from here on came after it. */
  readonly index: number;
}

/** RUL-18: the object balls touching the cue ball before the shot. */
const touchingBalls = (cue: Ball, balls: readonly Ball[]): Ball[] =>
  balls.filter((b) => b.id !== CUE && inPlay(b) && isTouching(cue, cue.position, b));

function firstContact(
  frame: Frame,
  result: ShotResult,
  touching: readonly Ball[],
  on: readonly Colour[],
): FirstContact | undefined {
  // Played at 90° to a touching ball, the cue ball may graze it at once through rounding. Whether it
  // was played away is judged separately, by its direction.
  const grazes = (id: string, time: number) =>
    time <= ROUNDING && touching.some((b) => b.id === id);
  const index = result.events.findIndex(
    (e) =>
      e.type === 'contact' && e.balls.includes(CUE) && !e.balls.some((id) => grazes(id, e.time)),
  );
  const event = result.events[index];
  let hit: FirstContact | undefined;
  if (event?.type === 'contact') {
    const { path } = pathOf(result, CUE);
    const cue = path.findLast((s) => s.start <= event.time)?.ball;
    // RUL-17: no other ball has moved yet, so any now touching the cue ball was hit with it.
    const met = frame.balls.filter(
      (b) => event.balls.includes(b.id) || (cue && inPlay(b) && isTouching(cue, cue.position, b)),
    );
    hit = { colours: met.flatMap((b) => colourOf(b.id) ?? []), time: event.time, index };
  }
  // RUL-18: a touching ball that is on has already been hit. Whatever is hit next counts too, so
  // that on an open table a player touching one group may still play the other.
  const already = touching.flatMap((b) => colourOf(b.id) ?? []).filter((c) => on.includes(c));
  if (already.length === 0) return hit;
  return { colours: [...already, ...(hit?.colours ?? [])], time: 0, index: 0 };
}

/**
 * RUL-15, RUL-16: whether some ball reached a cushion after the first contact. One that was already
 * against that cushion must leave it first.
 */
const reachesCushion = (result: ShotResult, { time, index }: FirstContact): boolean =>
  result.events.some((e, i) => {
    if (i < index || e.type !== 'cushion') return false;
    const { path } = pathOf(result, e.ball);
    const at = path.findLast((s) => s.start <= e.time)?.ball.position;
    if (!at) return false;
    const away = furthest(path, e.normal, time, e.time);
    return away - (at.x * e.normal.x + at.y * e.normal.y) > TOUCHING;
  });

interface Foul {
  readonly why: string;
  readonly clause: string;
}

/** RUL-21: playing from outside baulk when the cue ball had to be in it. */
const placementFoul = (frame: Frame, result: ShotResult, table: TableConfig): Foul | undefined =>
  frame.placement === 'baulk' && pathOf(result, CUE).start.position.x > table.breakLineX + ROUNDING
    ? { why: 'The cue ball was played from outside baulk', clause: '6e' }
    : undefined;

/** RUL-21: the first thing wrong with a shot after the break, if anything. */
function findFoul(
  frame: Frame,
  result: ShotResult,
  table: TableConfig,
  touching: readonly Ball[],
  contact: FirstContact | undefined,
): Foul | undefined {
  const misplaced = placementFoul(frame, result, table);
  if (misplaced) return misplaced;
  // The first piece of the path begins just after the strike, so this is the true line, squirt
  // included.
  const { position: p, velocity: v } = pathOf(result, CUE).start;
  const speed = Math.hypot(v.x, v.y);
  for (const { position: q } of touching) {
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    if (v.x * dx + v.y * dy > ROUNDING * speed * Math.hypot(dx, dy)) {
      return { why: 'The cue ball was not played away from a touching ball', clause: '6o' };
    }
  }
  if (result.events.some((e) => e.type === 'pot' && e.ball === CUE)) {
    return { why: 'In-off: the cue ball was potted', clause: '6e' };
  }
  if (!contact) return { why: 'The cue ball hit nothing', clause: '6p' };
  const on = coloursOn(frame);
  if (!contact.colours.some((c) => on.includes(c))) {
    const why = `The first ball hit was ${contact.colours.join(' and ')}, not ${on.join(' or ')}`;
    return { why, clause: '6p' };
  }
  if (pottedBy(result).length === 0 && !reachesCushion(result, contact)) {
    return { why: 'Nothing was potted and no ball reached a cushion after contact', clause: '6p' };
  }
  return undefined;
}

function judgeBreak(frame: Frame, result: ShotResult, table: TableConfig): Ruling {
  const { potted, crossed } = breakPoints(result, table);
  const points = potted.length + crossed.length;
  const score = `${points} point${points === 1 ? '' : 's'} (${potted.length} potted, ${crossed.length} over the line)`;
  const { finalBalls: balls } = result;
  if (points < BREAK_POINTS) {
    const why = `Illegal break: ${score}, but ${BREAK_POINTS} are needed. The opponent chooses who breaks.`;
    return ruling('illegal break', why, '4f, 4g', breakChoice({ ...frame, balls }));
  }

  const blackPotted = potted.includes(BLACK);
  const next: Frame = {
    ...frame,
    phase: 'play',
    placement: 'as it lies',
    extended: false,
    balls: blackPotted ? balls.map((b) => (b.id === BLACK ? respot(b, balls, table) : b)) : balls,
  };
  const passed: Frame = { ...next, player: opponent(frame.player) };
  const respotted = blackPotted ? ' The black is re-spotted.' : '';
  const misplaced = placementFoul(frame, result, table);
  if (misplaced) {
    const why = `${misplaced.why}.${respotted} The opponent has one visit, with the cue ball anywhere.`;
    return ruling('standard foul', why, misplaced.clause, { ...passed, placement: 'anywhere' });
  }
  const legal = `Legal break: ${score}.${respotted}`;
  if (result.events.some((e) => e.type === 'pot' && e.ball === CUE)) {
    const why = `${legal} In-off, so the opponent plays from baulk.`;
    return ruling('loss of turn', why, '4j(1)', { ...passed, placement: 'baulk' });
  }
  if (potted.length === 0) {
    return ruling('loss of turn', `${legal} Nothing was potted.`, '4h', passed);
  }
  if (blackPotted && potted.length === 1) {
    return ruling('loss of turn', `${legal} No other ball was potted.`, '4i', passed);
  }
  const clause = blackPotted ? '4h, 4i' : '4h';
  return ruling('continue', `${legal} The breaker continues on an open table.`, clause, next);
}

function judgeShot(
  frame: Frame,
  result: ShotResult,
  call: Group | undefined,
  table: TableConfig,
): Ruling {
  const { player } = frame;
  const on = coloursOn(frame);
  const touching = touchingBalls(pathOf(result, CUE).start, frame.balls);
  const contact = firstContact(frame, result, touching, on);
  const foul = findFoul(frame, result, table, touching, contact);
  const colours = pottedBy(result).flatMap((id) => colourOf(id) ?? []);

  const next: Frame = {
    ...frame,
    placement: 'as it lies',
    extended: false,
    balls: result.finalBalls,
  };
  const passed: Frame = { ...next, player: opponent(player) };

  if (colours.includes('black')) {
    const lose = (why: string, clause: string) =>
      ruling('loss of frame', why, clause, { ...next, phase: 'over', winner: opponent(player) });
    if (!on.includes('black')) {
      return frame.groups
        ? lose(
            `The black was potted with ${left(frame, frame.groups[player])} ${on.join()} left.`,
            '6f',
          )
        : lose('The black was potted on an open table.', "6f, owner's ruling");
    }
    if (foul) return lose(`The black was potted on a foul. ${foul.why}.`, '6f');
    const won: Frame = { ...next, phase: 'over', winner: player };
    return ruling('win', 'The black was potted legally.', '3', won);
  }
  if (foul) {
    const why = `${foul.why}. The opponent has one visit, with the cue ball anywhere.`;
    const clause = foul.clause === '6e' ? '6e' : `${foul.clause}, 6e`;
    return ruling('standard foul', why, clause, { ...passed, placement: 'anywhere' });
  }

  if (call && needsCall(frame)) {
    // RUL-12.
    const called = call === 'red' ? 'Red' : 'Yellow';
    const stays = 'The table stays open.';
    if (!contact?.colours.includes(call)) {
      const why = `${called} was called but not hit first. ${stays}`;
      return ruling('loss of turn', why, '6a', passed);
    }
    if (!colours.includes(call)) {
      const what = colours.length > 0 ? 'only the other group was potted' : 'nothing was potted';
      return ruling('loss of turn', `${called} was called but ${what}. ${stays}`, '6a', passed);
    }
    const other: Group = call === 'red' ? 'yellow' : 'red';
    const groups = player === 0 ? ([call, other] as const) : ([other, call] as const);
    const why = `${called} was called and potted, so the player is on ${call} and continues.`;
    return ruling('continue', why, '6a', { ...next, groups });
  }

  // RUL-19.
  if (colours.length === 0) {
    return ruling('loss of turn', 'A legal shot, but nothing was potted.', '6d', passed);
  }
  if (!colours.some((c) => on.includes(c))) {
    return ruling('loss of turn', "Only the opponent's ball was potted.", '6d', passed);
  }
  return new Set(colours).size > 1
    ? ruling(
        'continue',
        "Balls of both groups were potted, including the player's own.",
        '6c',
        next,
      )
    : ruling('continue', "The player's own ball was potted.", '6b', next);
}

/** The shot must have been played from the frame it is judged against. */
function checkStart(frame: Frame, result: ShotResult): void {
  const same =
    frame.balls.length === result.paths.length &&
    frame.balls.every((ball, i) => {
      const start = result.paths[i]?.[0]?.ball;
      if (start?.id !== ball.id) return false;
      if (ball.id === CUE && frame.placement !== 'as it lies') return inPlay(start);
      return (
        inPlay(start) === inPlay(ball) &&
        start.position.x === ball.position.x &&
        start.position.y === ball.position.y
      );
    });
  if (!same) throw new Error('The shot was not played from this position');
}

/**
 * RUL-26: judge one shot. `call` is the group the player says they are playing, needed only when
 * `needsCall(frame)`. Errors are for misuse; every shot that can be played gets a ruling.
 */
export function judge(
  frame: Frame,
  result: ShotResult,
  call: Group | undefined,
  table: TableConfig,
): Ruling {
  if (!awaitsShot(frame)) throw new Error('No shot is due');
  checkStart(frame, result);
  if (frame.phase === 'break') return judgeBreak(frame, result, table);
  if (needsCall(frame) && !(call && left(frame, call) > 0)) {
    throw new Error('On an open table, a group with balls left must be called');
  }
  return judgeShot(frame, result, call, table);
}
