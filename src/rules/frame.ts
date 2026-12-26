import type { Ball, CUE_BALL, Vec2 } from '../physics/ball';
import type { Colour, EIGHT_BALL } from '../physics/rack';
import type { Random } from '../physics/random';
import { inPlay } from './geometry';

// This folder may import only types from physics (SPEC §2). These types make a mismatch an error.
export const CUE: typeof CUE_BALL = 'cue';
export const BLACK: typeof EIGHT_BALL = 'black';

export type Player = 0 | 1;
export type Group = Exclude<Colour, 'black'>;

/** Where the cue ball may be played from: where it lies, or in hand in baulk or anywhere. */
export type Placement = 'as it lies' | 'baulk' | 'anywhere';

/** Everything about a frame that the rules depend on. Never changed, only replaced. */
export interface Frame {
  /**
   * `break choice` follows an illegal break: `player` says who breaks next. `play` covers every
   * shot after a legal break.
   */
  readonly phase: 'break' | 'break choice' | 'play' | 'over';
  /** Who is to play, or to choose. Once the frame is over, who played last. */
  readonly player: Player;
  /** Who was first due to break this frame. */
  readonly firstBreaker: Player;
  /** Each player's group. Undefined while the table is open. */
  readonly groups: readonly [Group, Group] | undefined;
  readonly placement: Placement;
  /** All sixteen balls, including those potted. */
  readonly balls: readonly Ball[];
  readonly winner: Player | undefined;
  /** RUL-25: whether shots are timed. */
  readonly clock: boolean;
  /** Which players have used their extension this frame. */
  readonly extensionUsed: readonly [boolean, boolean];
  /** Whether the shot now being timed has been extended. */
  readonly extended: boolean;
}

export type Outcome =
  /** The same player plays again. */
  | 'continue'
  /** RUL-20: the opponent plays from where the cue ball lies (from baulk after an in-off break). */
  | 'loss of turn'
  /** RUL-21: the opponent has one visit with the cue ball in hand. */
  | 'standard foul'
  /** RUL-6: the opponent chooses who breaks. */
  | 'illegal break'
  | 're-rack'
  | 'win'
  | 'loss of frame';

export interface Ruling {
  readonly outcome: Outcome;
  /** Plain English, ending with the clause. */
  readonly reason: string;
  /** Clause of International Eightball Pool Rules v2b, as cited in SPEC §4. */
  readonly clause: string;
  readonly frame: Frame;
}

export const ruling = (outcome: Outcome, why: string, clause: string, frame: Frame): Ruling => ({
  outcome,
  reason: `${why} [${clause}]`,
  clause,
  frame,
});

export const opponent = (player: Player): Player => (player === 0 ? 1 : 0);

export function colourOf(id: string): Colour | undefined {
  if (id === BLACK) return 'black';
  if (id.startsWith('red-')) return 'red';
  return id.startsWith('yellow-') ? 'yellow' : undefined;
}

/** How many balls of a colour are still on the table. */
export const left = (frame: Frame, colour: Colour): number =>
  frame.balls.filter((b) => inPlay(b) && colourOf(b.id) === colour).length;

/** RUL-14: the colours the player may hit first. */
export function coloursOn(frame: Frame): readonly Colour[] {
  const mine = frame.groups ? [frame.groups[frame.player]] : (['red', 'yellow'] as const);
  const remaining = mine.filter((group) => left(frame, group) > 0);
  return remaining.length > 0 ? remaining : ['black'];
}

/** RUL-11: whether the next shot must carry a called group. */
export const needsCall = (frame: Frame): boolean =>
  frame.phase === 'play' && !frame.groups && !coloursOn(frame).includes('black');

/** RUL-3: a random first breaker, in place of the lag. */
export const randomBreaker = (random: Random): Player => (random() < 0.5 ? 0 : 1);

/** RUL-3: breaks alternate from frame to frame, whoever ended up breaking after a re-rack. */
export const nextBreaker = (last: Frame): Player => opponent(last.firstBreaker);

/** RUL-1: seven reds, seven yellows, the black and the cue ball, all on the table. */
function checkRack(balls: readonly Ball[]): void {
  const count = (colour: Colour | undefined) =>
    balls.filter((b) => inPlay(b) && colourOf(b.id) === colour).length;
  const cues = balls.filter((b) => b.id === CUE).length;
  if (
    balls.length !== 16 ||
    count('red') !== 7 ||
    count('yellow') !== 7 ||
    count('black') !== 1 ||
    cues !== 1
  ) {
    throw new Error('A frame starts with seven reds, seven yellows, the black and the cue ball');
  }
}

/** Start a frame. `balls` is a fresh rack with the cue ball, which the breaker may still move. */
export function newFrame(breaker: Player, balls: readonly Ball[], clock = false): Frame {
  checkRack(balls);
  return {
    phase: 'break',
    player: breaker,
    firstBreaker: breaker,
    groups: undefined,
    placement: 'baulk',
    balls,
    winner: undefined,
    clock,
    extensionUsed: [false, false],
    extended: false,
  };
}

/** The same frame again from the break. Extensions already used stay used: they are per frame. */
const rerack = (frame: Frame, breaker: Player, balls: readonly Ball[]): Frame => ({
  ...newFrame(breaker, balls, frame.clock),
  firstBreaker: frame.firstBreaker,
  extensionUsed: frame.extensionUsed,
});

/** RUL-6: after an illegal break, the opponent breaks or hands it back. `balls` is a fresh rack. */
export function chooseBreak(
  frame: Frame,
  choice: 'break' | 'hand back',
  balls: readonly Ball[],
): Frame {
  if (frame.phase !== 'break choice') throw new Error('There is no break to choose');
  return rerack(frame, choice === 'break' ? frame.player : opponent(frame.player), balls);
}

/** Put a cue ball in hand somewhere. Whether that was allowed is judged once the shot is played. */
export function placeCueBall(frame: Frame, position: Vec2): Frame {
  if (!awaitsShot(frame) || frame.placement === 'as it lies') {
    throw new Error('The cue ball is not in hand');
  }
  return {
    ...frame,
    balls: frame.balls.map((b) => (b.id === CUE ? { ...b, position, motion: 'stationary' } : b)),
  };
}

export const awaitsShot = (frame: Frame): boolean =>
  frame.phase === 'break' || frame.phase === 'play';

/** The opponent chooses who breaks. The balls stay as they are until then. */
export const breakChoice = (frame: Frame): Frame => ({
  ...frame,
  phase: 'break choice',
  player: opponent(frame.player),
  extended: false,
});

/** RUL-24: both players agree that neither can make progress. `balls` is a fresh rack. */
export function stalemate(frame: Frame, balls: readonly Ball[]): Ruling {
  if (frame.phase !== 'play') throw new Error('There is no play to abandon');
  const why = 'Stalemate agreed: re-rack, and the original breaker breaks again.';
  return ruling('re-rack', why, '6g', rerack(frame, frame.firstBreaker, balls));
}

/** SPEC §4.5: either player may give up the frame at any time. */
export function concede(frame: Frame, player: Player): Ruling {
  if (frame.phase === 'over') throw new Error('The frame is over');
  const over: Frame = { ...frame, phase: 'over', player, winner: opponent(player) };
  return ruling('loss of frame', 'The frame was conceded.', 'SPEC §4.5', over);
}

/** RUL-25, in seconds. */
export const SHOT_CLOCK = { limit: 45, extension: 15 } as const;

/** Seconds allowed for the shot about to be played. */
export const timeAllowed = (frame: Frame): number =>
  frame.clock ? SHOT_CLOCK.limit + (frame.extended ? SHOT_CLOCK.extension : 0) : Infinity;

export const canExtend = (frame: Frame): boolean =>
  frame.clock && awaitsShot(frame) && !frame.extensionUsed[frame.player];

/** RUL-25: spend the player's one extension of the frame on this shot. */
export function extendTime(frame: Frame): Frame {
  if (!canExtend(frame)) throw new Error('There is no extension to use');
  const [first, second] = frame.extensionUsed;
  return {
    ...frame,
    extended: true,
    extensionUsed: frame.player === 0 ? [true, second] : [first, true],
  };
}

/** RUL-21, RUL-25: the clock ran out before the shot was played. */
export function timeFoul(frame: Frame): Ruling {
  if (!frame.clock || !awaitsShot(frame)) throw new Error('No shot is being timed');
  if (frame.phase === 'break') {
    // One visit in hand means nothing before the break, so it counts as failing to break legally.
    const why = 'Out of time on the break: the opponent chooses who breaks.';
    return ruling('illegal break', why, '6j, 4g', breakChoice(frame));
  }
  const next = { ...frame, player: opponent(frame.player), extended: false };
  const why = 'Out of time: the opponent has one visit, with the cue ball anywhere.';
  return ruling('standard foul', why, '6j, 6e', { ...next, placement: 'anywhere' });
}
