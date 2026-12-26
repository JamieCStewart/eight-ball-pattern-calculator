import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ballAtRest, withMotion } from '../src/physics/ball';
import type { PhysicsConfig, PocketConfig } from '../src/physics/config';
import { DEFAULT_PHYSICS } from '../src/physics/config';
import { run, type ShotEvent, type ShotResult } from '../src/physics/simulate';

interface Placed {
  position: [number, number];
  velocity: [number, number];
  spin: [number, number, number];
}
interface Pocket {
  opening: number;
  jaw: number;
  offset: number;
  drop: number;
}
interface TheirEvent {
  t: number;
  type: 'contact' | 'cushion' | 'pot';
  balls: string[];
  pocket?: string;
}
interface Shot {
  name: string;
  balls: Placed[];
  events: TheirEvent[];
  end: number;
  samples: { t: number; balls: (Placed | null)[] }[];
}
interface Fixture {
  gravity: number;
  us: number;
  ur: number;
  decay: number;
  ballRestitution: number;
  ballFriction: { a: number; b: number; c: number };
  ball: { m: number; R: number };
  cushionRestitution: number;
  cushionFriction: number;
  noseHeight: number;
  length: number;
  width: number;
  corner: Pocket;
  middle: Pocket;
  shots: Shot[];
}

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/pooltool-full-table.json', import.meta.url), 'utf8'),
) as Fixture;

const pocket = ({ opening, jaw, offset, drop }: Pocket): PocketConfig => ({
  opening,
  jawRadius: jaw,
  dropOffset: offset,
  dropRadius: drop,
});
const ball = { radius: fixture.ball.R, mass: fixture.ball.m };
const config: PhysicsConfig = {
  ...DEFAULT_PHYSICS,
  gravity: fixture.gravity,
  cueBall: ball,
  objectBall: ball,
  table: {
    ...DEFAULT_PHYSICS.table,
    length: fixture.length,
    width: fixture.width,
    noseHeight: fixture.noseHeight,
    cornerPocket: pocket(fixture.corner),
    middlePocket: pocket(fixture.middle),
  },
  cloth: {
    slidingFriction: fixture.us,
    rollingResistance: fixture.ur,
    sideSpinDecay: fixture.decay,
  },
  ballBall: {
    restitution: fixture.ballRestitution,
    friction: {
      floor: fixture.ballFriction.a,
      extra: fixture.ballFriction.b,
      decay: fixture.ballFriction.c,
    },
  },
  cushion: { restitution: fixture.cushionRestitution, friction: fixture.cushionFriction },
};

const play = (shot: Shot): ShotResult =>
  run(
    config,
    shot.balls.map(({ position, velocity, spin }, i) =>
      withMotion({
        ...ballAtRest(i === 0 ? 'cue' : String(i), ball, { x: position[0], y: position[1] }),
        velocity: { x: velocity[0], y: velocity[1] },
        spin: { x: spin[0], y: spin[1], z: spin[2] },
      }),
    ),
  );

/** What hit what, in order, in words. */
const described = (event: ShotEvent): string[] => {
  if (event.type === 'contact') return [`contact ${[...event.balls].sort().join(' ')}`];
  if (event.type === 'cushion') return [`cushion ${event.ball}`];
  if (event.type === 'pot') return [`pot ${event.ball} ${event.pocket}`];
  return [];
};
const ours = (result: ShotResult) => result.events.flatMap(described);
const theirs = (shot: Shot) =>
  shot.events.map((e) => [e.type, ...e.balls, ...(e.pocket ? [e.pocket] : [])].join(' '));

/** The furthest any ball still up is from where pooltool has it. */
const furthest = (result: ShotResult, { t, balls }: Shot['samples'][number]) =>
  Math.max(
    0,
    ...result.positionAt(t).flatMap(({ position }, i) => {
      const other = balls[i];
      return other
        ? [Math.hypot(position.x - other.position[0], position.y - other.position[1])]
        : [];
    }),
  );

// We add up a cushion impact in 30 steps and pooltool here in a great many. That error, a small
// fraction of 1% of the speed, grows several times over at each later collision. With 3,000 steps
// instead, every ordinary shot below agrees to 0.1 mm but shot 7, to 5 mm.
const MOST = 0.002;
const SENSITIVE: Record<string, number> = { 'shot 7': 0.05 };

describe('PHY-19: whole shots with several balls, cushions and pockets agree with pooltool', () => {
  const shots = fixture.shots.filter((s) => s.name.startsWith('shot'));

  test('there are twelve, and some pot balls', () => {
    expect(shots).toHaveLength(12);
    expect(shots.filter((s) => s.events.some((e) => e.type === 'pot'))).toHaveLength(3);
  });

  test.each(shots)('$name', (shot) => {
    const result = play(shot);
    expect(ours(result)).toEqual(theirs(shot));
    expect(Math.abs(result.duration - shot.end)).toBeLessThan(0.01);
    for (const sample of shot.samples) {
      expect(furthest(result, sample)).toBeLessThan(SENSITIVE[shot.name] ?? MOST);
    }
  });
});

describe('PHY-19: breaks agree with pooltool until tiny differences have grown', () => {
  // Every collision in a pack magnifies differences, so no two engines agree to the end.
  const COMPARED = 45;
  test.each(fixture.shots.filter((s) => s.name.startsWith('break')))('$name', (shot) => {
    const result = play(shot);
    expect(shot.balls).toHaveLength(16);
    expect(ours(result).slice(0, COMPARED)).toEqual(theirs(shot).slice(0, COMPARED));
    for (const sample of shot.samples.filter((s) => s.t < 0.7)) {
      expect(furthest(result, sample)).toBeLessThan(MOST);
    }
  });
});
