/**
 * SPEC §4 as a table of situations, each played with the real physics, judged, and checked against
 * the ruling written here. It also writes docs/RULINGS.md for the owner to read.
 */
import { describe, expect, test } from 'vitest';
import { ballAtRest, CUE_BALL, potted, type Vec2 } from '../physics/ball';
import { contactDistance } from '../physics/ballCollision';
import { DEFAULT_PHYSICS } from '../physics/config';
import { rack } from '../physics/rack';
import { run, simulate, type ShotResult } from '../physics/simulate';
import { reach } from '../physics/table';
import { moving, seeded } from '../physics/testing';
import {
  chooseBreak,
  concede,
  newFrame,
  stalemate,
  timeFoul,
  type Frame,
  type Group,
  type Outcome,
  type Placement,
  type Ruling,
} from './frame';
import { judge } from './judge';

const { table, cueBall, objectBall } = DEFAULT_PHYSICS;
const { length, width } = table;
const freshRack = () => [
  ballAtRest(CUE_BALL, cueBall, { x: 0.3, y: width / 2 }),
  ...rack(DEFAULT_PHYSICS, seeded(1)),
];

type At = readonly [x: number, y: number];
type Layout = Readonly<Record<string, At>>;

/** Every ball not placed has been potted. */
const layOut = (layout: Layout) =>
  freshRack().map((ball) => {
    const at = layout[ball.id];
    return at ? { ...ball, position: { x: at[0], y: at[1] } } : potted(ball);
  });

interface Play {
  readonly balls: Layout;
  readonly groups?: readonly [Group, Group];
  readonly call?: Group;
  readonly placement?: Placement;
  /** Towards a ball, or a heading in degrees. */
  readonly aim: string | number;
  readonly power: number;
  readonly follow?: number;
}

/** Player 1 plays a shot after the break. */
function play(shot: Play): Ruling {
  const balls = layOut(shot.balls);
  const frame: Frame = {
    ...newFrame(0, freshRack()),
    phase: 'play',
    placement: shot.placement ?? 'as it lies',
    groups: shot.groups,
    balls,
  };
  let direction: number;
  if (typeof shot.aim === 'number') direction = (shot.aim * Math.PI) / 180;
  else {
    const [from, to] = [shot.balls[CUE_BALL], shot.balls[shot.aim]];
    if (!from || !to) throw new Error('Aim from the cue ball at a ball on the table');
    direction = Math.atan2(to[1] - from[1], to[0] - from[0]);
  }
  const { power, follow = 0 } = shot;
  const result = simulate(DEFAULT_PHYSICS, balls, { direction, power, side: 0, follow });
  return judge(frame, result, shot.call, table);
}

/**
 * Player 1 breaks. Real breaks do as they like, so here each ball that matters starts alone and is
 * already moving, as if just hit.
 */
function breakWith(balls: Readonly<Record<string, readonly [At, At]>>, cue: At = [0.3, 0.45]) {
  const parked = freshRack().map((ball, i) => ({
    ...ball,
    // A line of still balls beyond the middle pockets, near one side.
    position: { x: 1.0 + 0.052 * (i % 8), y: 0.06 + 0.052 * Math.floor(i / 8) },
  }));
  const start = parked.map((ball) => {
    const [at, velocity] = balls[ball.id] ?? [];
    if (at && velocity) {
      const v: Vec2 = { x: velocity[0], y: velocity[1] };
      return moving(ball.id, ball, { x: at[0], y: at[1] }, v);
    }
    return ball.id === CUE_BALL ? { ...ball, position: { x: cue[0], y: cue[1] } } : ball;
  });
  const result: ShotResult = run(DEFAULT_PHYSICS, start);
  return judge({ ...newFrame(0, freshRack()), balls: start }, result, undefined, table);
}

// Places on the straight line into the top-left corner, nearest the pocket first.
const inLine = (back: number): At => [length - back, width - back];
const [NEAR, NEXT, FAR] = [inLine(0.09), inLine(0.16), inLine(0.4)];
/** Far enough from everything else to be left alone. */
const [ASIDE, ASIDE_2]: [At, At] = [
  [0.5, 0.15],
  [0.7, 0.15],
];
const RED_V_YELLOW = ['red', 'yellow'] as const;
const touch = contactDistance(
  ballAtRest('a', cueBall, { x: 0, y: 0 }),
  ballAtRest('b', objectBall, { x: 0, y: 0 }),
);
const onCushion = reach(objectBall.radius, table.noseHeight);
/** Two balls the cue ball meets together when played along x from the middle, the second late. */
const split = (late: number): readonly [At, At] => {
  const [apart, y] = [0.03, width / 2];
  const along = Math.sqrt(touch ** 2 - apart ** 2);
  return [
    [1 + along, y + apart],
    [1 + along + late, y - apart],
  ];
};

const IN_POCKET = {
  left: [
    [1.6, width - 0.2288],
    [1, 1],
  ],
  right: [
    [1.6, 0.2288],
    [1, -1],
  ],
} as const;
const overTheLine = (y: number) =>
  [
    [1.0, y],
    [-0.5, 0],
  ] as const;

interface Scenario {
  readonly rule: string;
  readonly situation: string;
  readonly ruling: () => Ruling;
  readonly outcome: Outcome;
  readonly clause: string;
  /** Who plays next or, once it is over, who won. */
  readonly next: 1 | 2;
  readonly placement?: Placement;
  /** Player 1's group afterwards. */
  readonly group?: Group;
}

const PARTS: Readonly<Record<string, readonly Scenario[]>> = {
  Break: [
    {
      rule: 'RUL-5',
      situation: 'Two balls pass the centre line and none is potted',
      ruling: () => breakWith({ 'red-1': overTheLine(0.3), 'red-2': overTheLine(0.5) }),
      outcome: 'illegal break',
      clause: '4f, 4g',
      next: 2,
    },
    {
      rule: 'RUL-5',
      situation: 'Three balls pass the centre line and none is potted',
      ruling: () =>
        breakWith({
          'red-1': overTheLine(0.3),
          'red-2': overTheLine(0.5),
          black: overTheLine(0.7),
        }),
      outcome: 'loss of turn',
      clause: '4h',
      next: 2,
    },
    {
      rule: 'RUL-7',
      situation: 'A red is potted and two other balls pass the centre line',
      ruling: () =>
        breakWith({
          'red-1': IN_POCKET.left,
          'red-2': overTheLine(0.3),
          'yellow-1': overTheLine(0.5),
        }),
      outcome: 'continue',
      clause: '4h',
      next: 1,
    },
    {
      rule: 'RUL-8',
      situation: 'Only the black is potted, and two balls pass the centre line',
      ruling: () =>
        breakWith({
          black: IN_POCKET.left,
          'red-2': overTheLine(0.3),
          'yellow-1': overTheLine(0.5),
        }),
      outcome: 'loss of turn',
      clause: '4i',
      next: 2,
    },
    {
      rule: 'RUL-8',
      situation: 'The black and a red are potted, and one ball passes the centre line',
      ruling: () =>
        breakWith({
          black: IN_POCKET.left,
          'red-1': IN_POCKET.right,
          'yellow-1': overTheLine(0.5),
        }),
      outcome: 'continue',
      clause: '4h, 4i',
      next: 1,
    },
    {
      rule: 'RUL-6',
      situation: 'The black is potted, but the break scores only 1 point',
      ruling: () => breakWith({ black: IN_POCKET.left }),
      outcome: 'illegal break',
      clause: '4f, 4g',
      next: 2,
    },
    {
      rule: 'RUL-9',
      situation: 'In-off on a legal break, with a red potted as well',
      ruling: () =>
        breakWith({
          [CUE_BALL]: [
            [0.2, 0.2],
            [-1, -1],
          ],
          'red-1': IN_POCKET.left,
          'red-2': overTheLine(0.3),
          'yellow-1': overTheLine(0.5),
        }),
      outcome: 'loss of turn',
      clause: '4j(1)',
      next: 2,
      placement: 'baulk',
    },
    {
      rule: 'RUL-6',
      situation: 'In-off on a break that scores fewer than 3 points',
      ruling: () =>
        breakWith({
          [CUE_BALL]: [
            [0.2, 0.2],
            [-1, -1],
          ],
        }),
      outcome: 'illegal break',
      clause: '4f, 4g',
      next: 2,
    },
    {
      rule: 'RUL-4',
      situation: 'A break scoring 3 points, played with the cue ball beyond the break line',
      ruling: () =>
        breakWith(
          {
            'red-1': overTheLine(0.3),
            'red-2': overTheLine(0.5),
            'red-3': overTheLine(0.7),
          },
          [0.4, 0.1],
        ),
      outcome: 'standard foul',
      clause: '6e',
      next: 2,
      placement: 'anywhere',
    },
  ],
  'Open table': [
    {
      rule: 'RUL-12',
      situation: 'Red called, red hit first and potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEAR, 'red-2': ASIDE, 'yellow-1': ASIDE_2 },
          call: 'red',
          aim: 'red-1',
          power: 1.5,
        }),
      outcome: 'continue',
      clause: '6a',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-12',
      situation: 'Red called and hit first; red and yellow both potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': inLine(0.2), 'red-2': ASIDE, 'yellow-1': inLine(0.08) },
          call: 'red',
          aim: 'red-1',
          power: 3,
          follow: 0.4,
        }),
      outcome: 'continue',
      clause: '6a',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-12',
      situation: 'Red called and hit first; only a yellow potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEXT, 'yellow-1': NEAR },
          call: 'red',
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6a',
      next: 2,
    },
    {
      rule: 'RUL-12',
      situation: 'Red called and hit first; nothing potted, but a ball reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1, 0.3], 'red-1': [1.3, 0.3], 'yellow-1': ASIDE },
          call: 'red',
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6a',
      next: 2,
    },
    {
      rule: 'RUL-12',
      situation: 'Red called, but yellow hit first and potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'yellow-1': NEAR, 'red-1': ASIDE },
          call: 'red',
          aim: 'yellow-1',
          power: 1.5,
        }),
      outcome: 'loss of turn',
      clause: '6a',
      next: 2,
    },
    {
      rule: 'RUL-13',
      situation: 'Red called, hit first and potted, but the cue ball follows it in',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEAR, 'red-2': ASIDE, 'yellow-1': ASIDE_2 },
          call: 'red',
          aim: 'red-1',
          power: 2.5,
          follow: 0.45,
        }),
      outcome: 'standard foul',
      clause: '6e',
      next: 2,
      placement: 'anywhere',
    },
    {
      rule: 'RUL-14',
      situation: 'The black is hit first on an open table',
      ruling: () =>
        play({
          balls: { cue: [1, 0.3], black: [1.3, 0.3], 'red-1': ASIDE, 'yellow-1': ASIDE_2 },
          call: 'red',
          aim: 'black',
          power: 1,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
    },
    {
      rule: 'RUL-22',
      situation: 'The black is potted on an open table, off a red',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEXT, black: NEAR, 'yellow-1': ASIDE },
          call: 'red',
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of frame',
      clause: "6f, owner's ruling",
      next: 2,
    },
    {
      rule: 'RUL-14',
      situation: 'The table is still open but only the black is left, and it is potted',
      ruling: () => play({ balls: { cue: FAR, black: NEAR }, aim: 'black', power: 1.5 }),
      outcome: 'win',
      clause: '3',
      next: 1,
    },
  ],
  'Groups decided: player 1 is on red': [
    {
      rule: 'RUL-19',
      situation: 'A red is potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEAR, 'red-2': ASIDE },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1.5,
        }),
      outcome: 'continue',
      clause: '6b',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-19',
      situation: 'A red is hit first; a red and a yellow are potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': inLine(0.2), 'red-2': ASIDE, 'yellow-1': inLine(0.08) },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 3,
          follow: 0.4,
        }),
      outcome: 'continue',
      clause: '6c',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-19',
      situation: 'A red is hit first; only a yellow is potted',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEXT, 'yellow-1': NEAR },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-20',
      situation: 'A red is hit first; nothing is potted, but a ball reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1, 0.3], 'red-1': [1.3, 0.3] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-15',
      situation: 'A red is hit first; nothing is potted and no ball reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1, 0.45], 'red-1': [1.1, 0.45] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 0.15,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-15',
      situation: 'The cue ball touches a cushion before hitting a red, and nothing does after',
      ruling: () =>
        play({
          balls: { cue: [1.2, 0.1], 'red-1': [1.2, 0.4] },
          groups: RED_V_YELLOW,
          aim: -90,
          power: 0.4,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-14',
      situation: 'A yellow is hit first and a red is potted off it',
      ruling: () =>
        play({
          balls: { cue: FAR, 'yellow-1': NEXT, 'red-1': NEAR },
          groups: RED_V_YELLOW,
          aim: 'yellow-1',
          power: 1,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-21',
      situation: 'No ball is hit',
      ruling: () =>
        play({
          balls: { cue: [1, 0.45], 'red-1': ASIDE },
          groups: RED_V_YELLOW,
          aim: 0,
          power: 1,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-21',
      situation: 'A red is potted and the cue ball follows it in',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEAR, 'red-2': ASIDE },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 2.5,
          follow: 0.45,
        }),
      outcome: 'standard foul',
      clause: '6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-21',
      situation: 'In hand in baulk after an in-off break, but played from outside baulk',
      ruling: () =>
        play({
          balls: { cue: [0.4, 0.3], 'red-1': [1.3, 0.3] },
          groups: RED_V_YELLOW,
          placement: 'baulk',
          aim: 'red-1',
          power: 2,
        }),
      outcome: 'standard foul',
      clause: '6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
  ],
  'Cushions, split hits and touching balls: player 1 is on red': [
    {
      rule: 'RUL-16',
      situation: 'A red resting against a cushion is pushed straight into it; nothing else happens',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.2], 'red-1': [1.3, onCushion] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 0.2,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-16',
      situation: 'A red resting against a cushion is sent along it to another cushion',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.08], 'red-1': [1.5, onCushion] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1.5,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-16',
      situation: 'The cue ball starts against a cushion, hits a red and comes back to it',
      ruling: () =>
        play({
          balls: { cue: [reach(cueBall.radius, table.noseHeight), 0.45], 'red-1': [0.12, 0.45] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1,
          follow: -0.45,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-17',
      situation: 'A yellow and a red are hit at the same moment',
      ruling: () => {
        const [yellow, red] = split(0);
        return play({
          balls: { cue: [0.8, width / 2], 'yellow-1': yellow, 'red-1': red },
          groups: RED_V_YELLOW,
          aim: 0,
          power: 0.7,
        });
      },
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-17',
      situation: 'A yellow is hit first with the red 0.02 mm away: too close to tell apart',
      ruling: () => {
        const [yellow, red] = split(0.00002);
        return play({
          balls: { cue: [0.8, width / 2], 'yellow-1': yellow, 'red-1': red },
          groups: RED_V_YELLOW,
          aim: 0,
          power: 0.7,
        });
      },
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-17',
      situation: 'A yellow is hit first with the red still 1 mm away',
      ruling: () => {
        const [yellow, red] = split(0.00125);
        return play({
          balls: { cue: [0.8, width / 2], 'yellow-1': yellow, 'red-1': red },
          groups: RED_V_YELLOW,
          aim: 0,
          power: 0.7,
        });
      },
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching a red: the cue ball is played directly away and reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'red-1': [1.3 + touch, 0.45] },
          groups: RED_V_YELLOW,
          aim: 180,
          power: 1.5,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching a red: the cue ball is played at exactly 90° and reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'red-1': [1.3 + touch, 0.45] },
          groups: RED_V_YELLOW,
          aim: 90,
          power: 1.5,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching a red: the cue ball is played away but nothing reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'red-1': [1.3 + touch, 0.45] },
          groups: RED_V_YELLOW,
          aim: 180,
          power: 0.15,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching a red: the cue ball is played at 80°, moving the red',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'red-1': [1.3 + touch, 0.45] },
          groups: RED_V_YELLOW,
          aim: 80,
          power: 1.5,
        }),
      outcome: 'standard foul',
      clause: '6o, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching a red and a yellow: played away from the red but into the yellow',
      ruling: () =>
        play({
          balls: {
            cue: [1.3, 0.45],
            'red-1': [1.3 + touch, 0.45],
            'yellow-1': [1.3, 0.45 + touch],
          },
          groups: RED_V_YELLOW,
          aim: 135,
          power: 1.5,
        }),
      outcome: 'standard foul',
      clause: '6o, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching only a yellow: played away, reaching a cushion but hitting no red',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'yellow-1': [1.3 + touch, 0.45], 'red-1': ASIDE },
          groups: RED_V_YELLOW,
          aim: 100,
          power: 1,
        }),
      outcome: 'standard foul',
      clause: '6p, 6e',
      next: 2,
      placement: 'anywhere',
      group: 'red',
    },
    {
      rule: 'RUL-18',
      situation: 'Touching only a yellow: played away, hitting a red which reaches a cushion',
      ruling: () =>
        play({
          balls: { cue: [1.3, 0.45], 'yellow-1': [1.3 + touch, 0.45], 'red-1': [1.3, 0.65] },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
  ],
  'The black: player 1 is on red': [
    {
      rule: 'RUL-1',
      situation: 'No red was left before the shot; the black is potted',
      ruling: () =>
        play({
          balls: { cue: FAR, black: NEAR, 'yellow-1': ASIDE },
          groups: RED_V_YELLOW,
          aim: 'black',
          power: 1.5,
        }),
      outcome: 'win',
      clause: '3',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-23',
      situation: 'No red was left; the black is hit first, and it and a yellow are potted',
      ruling: () =>
        play({
          balls: { cue: FAR, black: inLine(0.2), 'yellow-1': inLine(0.08) },
          groups: RED_V_YELLOW,
          aim: 'black',
          power: 3,
          follow: 0.4,
        }),
      outcome: 'win',
      clause: '3',
      next: 1,
      group: 'red',
    },
    {
      rule: 'RUL-22',
      situation: 'No red was left; the black is potted and the cue ball follows it in',
      ruling: () =>
        play({
          balls: { cue: FAR, black: NEAR },
          groups: RED_V_YELLOW,
          aim: 'black',
          power: 2.5,
          follow: 0.45,
        }),
      outcome: 'loss of frame',
      clause: '6f',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-22',
      situation: 'No red was left; a yellow is hit first and the black is potted off it',
      ruling: () =>
        play({
          balls: { cue: FAR, 'yellow-1': NEXT, black: NEAR },
          groups: RED_V_YELLOW,
          aim: 'yellow-1',
          power: 1,
        }),
      outcome: 'loss of frame',
      clause: '6f',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-22',
      situation: 'The last red is hit first, and it and the black are potted together',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': inLine(0.2), black: inLine(0.08) },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 3,
          follow: 0.4,
        }),
      outcome: 'loss of frame',
      clause: '6f',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-22',
      situation: 'One red is still on the table; the black is potted off it',
      ruling: () =>
        play({
          balls: { cue: FAR, 'red-1': NEXT, black: NEAR },
          groups: RED_V_YELLOW,
          aim: 'red-1',
          power: 1,
        }),
      outcome: 'loss of frame',
      clause: '6f',
      next: 2,
      group: 'red',
    },
    {
      rule: 'RUL-14',
      situation: 'No red is left; the black is hit first and only a yellow is potted',
      ruling: () =>
        play({
          balls: { cue: FAR, black: NEXT, 'yellow-1': NEAR },
          groups: RED_V_YELLOW,
          aim: 'black',
          power: 1,
        }),
      outcome: 'loss of turn',
      clause: '6d',
      next: 2,
      group: 'red',
    },
  ],
  'Without a shot': [
    {
      rule: 'RUL-24',
      situation: 'Both players agree a stalemate; player 2 broke first, player 1 is to play',
      ruling: () =>
        stalemate({ ...newFrame(1, freshRack()), phase: 'play', player: 0 }, freshRack()),
      outcome: 're-rack',
      clause: '6g',
      next: 2,
      placement: 'baulk',
    },
    {
      rule: 'RUL-25',
      situation: 'Shot clock on: time runs out',
      ruling: () =>
        timeFoul({ ...newFrame(0, freshRack(), true), phase: 'play', placement: 'as it lies' }),
      outcome: 'standard foul',
      clause: '6j, 6e',
      next: 2,
      placement: 'anywhere',
    },
    {
      rule: 'RUL-25',
      situation: 'Shot clock on: time runs out before the break is played',
      ruling: () => timeFoul(newFrame(0, freshRack(), true)),
      outcome: 'illegal break',
      clause: '6j, 4g',
      next: 2,
    },
    {
      rule: '§4.5',
      situation: 'Player 1 concedes',
      ruling: () => concede(newFrame(0, freshRack()), 0),
      outcome: 'loss of frame',
      clause: 'SPEC §4.5',
      next: 2,
    },
  ],
};

for (const [part, scenarios] of Object.entries(PARTS)) {
  describe(part, () => {
    test.each(scenarios)('$rule: $situation', (s) => {
      const { outcome, clause, reason, frame } = s.ruling();
      expect({ outcome, clause }, reason).toEqual({ outcome: s.outcome, clause: s.clause });
      expect(reason).toContain(`[${clause}]`);
      expect(frame.groups?.[0]).toBe(s.group);
      if (frame.phase === 'over') expect(frame.winner).toBe(s.next - 1);
      else {
        expect(frame.winner).toBeUndefined();
        expect(frame.player).toBe(s.next - 1);
      }
      if (frame.phase === 'play' || frame.phase === 'break') {
        expect(frame.placement).toBe(s.placement ?? 'as it lies');
      }
      expect(frame.phase === 'break choice').toBe(outcome === 'illegal break');
    });
  });
}

test('The scenarios with two balls potted together really pot both', () => {
  const both = PARTS['Open table']?.find((s) => s.situation.includes('red and yellow both potted'));
  const { balls } = both?.ruling().frame ?? { balls: [] };
  for (const id of ['red-1', 'yellow-1']) {
    expect(balls.find((b) => b.id === id)?.motion).toBe('potted');
  }
});

test('RUL-6: the opponent may break or hand it back', () => {
  const { frame } = breakWith({});
  expect(chooseBreak(frame, 'break', freshRack())).toMatchObject({ player: 1, phase: 'break' });
  const back = chooseBreak(frame, 'hand back', freshRack());
  expect(back).toMatchObject({ player: 0, phase: 'break', firstBreaker: 0, placement: 'baulk' });
});

test('RUL-26: docs/RULINGS.md lists every scenario with the ruling the judge gives', async () => {
  const lines = [
    '# Rulings',
    '',
    'Generated by `src/rules/scenarios.test.ts` from what the judge actually says; do not edit by',
    'hand. Player 1 plays every shot. Clauses are those of the rules cited in SPEC §4. After editing',
    'a scenario, run `npx vitest run src/rules/scenarios.test.ts -u` and review the changes.',
  ];
  let number = 0;
  for (const [part, scenarios] of Object.entries(PARTS)) {
    lines.push('', `## ${part}`, '', '| # | Situation | Ruling | Why | Then | Rule |');
    lines.push('|---|---|---|---|---|---|');
    for (const s of scenarios) {
      const { outcome, reason, frame } = s.ruling();
      const who = `player ${frame.player + 1}`;
      const then =
        frame.winner !== undefined
          ? `Player ${frame.winner + 1} wins`
          : frame.phase === 'break choice'
            ? `P${who.slice(1)} chooses who breaks`
            : frame.phase === 'break'
              ? `P${who.slice(1)} breaks`
              : `P${who.slice(1)}, cue ball ${frame.placement === 'baulk' ? 'in baulk' : frame.placement}`;
      const cells = [++number, s.situation, `**${outcome}**`, reason, then, s.rule];
      lines.push(`| ${cells.join(' | ')} |`);
    }
  }
  await expect(lines.join('\n') + '\n').toMatchFileSnapshot('../../docs/RULINGS.md');
});
