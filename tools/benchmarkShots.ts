/** The shots that `benchmark.mjs` times. */
import type { Ball } from '../src/physics/ball';
import { DEFAULT_PHYSICS as config } from '../src/physics/config';
import type { Shot } from '../src/physics/cueStrike';
import { aimAt, breakPosition, scatter } from '../src/physics/rack';
import { between, seeded, type Random } from '../src/physics/random';
import { simulate } from '../src/physics/simulate';

interface Setup {
  balls: Ball[];
  shot: Shot;
}

/** Some of the balls left, and a shot at one of them with the power and spin of normal play. */
function aimed(random: Random, count: number): Setup {
  const balls = scatter(config, count, random);
  const [cue, target] = balls;
  if (!cue || !target) throw new Error('There are always two balls');
  const angle = between(random, 0, 2 * Math.PI);
  const offset = 0.4 * Math.sqrt(random());
  return {
    balls,
    shot: {
      direction: aimAt(cue, target, between(random, -0.8, 0.8)),
      power: between(random, 0.5, 2.5),
      side: offset * Math.cos(angle),
      follow: offset * Math.sin(angle),
    },
  };
}

/** Each makes a set-up from a seed. The first is what PHY-20 means by an ordinary shot. */
export const SETS: Record<string, (seed: number) => Setup> = {
  'Ordinary: 1–15 object balls, 0.5–2.5 m/s': (seed) => {
    const random = seeded(seed);
    return aimed(random, 1 + Math.floor(random() * 15));
  },
  'Endgame: 1–4 object balls, 0.5–2.5 m/s': (seed) => {
    const random = seeded(seed);
    return aimed(random, 1 + Math.floor(random() * 4));
  },
  'Full table: 15 object balls, 0.5–2.5 m/s': (seed) => aimed(seeded(seed), 15),
  'Full table, full power (6 m/s)': (seed) => {
    const { balls, shot } = aimed(seeded(seed), 15);
    return { balls, shot: { ...shot, power: config.cue.maxSpeed } };
  },
  'Break (6 m/s)': (seed) => {
    const random = seeded(seed);
    const at = { x: config.table.breakLineX, y: between(random, 0.3, 0.6) };
    const balls = breakPosition(config, at, random);
    const [cue, apex] = balls;
    if (!cue || !apex) throw new Error('There are always two balls');
    const shot = { direction: aimAt(cue, apex), power: config.cue.maxSpeed, side: 0, follow: 0 };
    return { balls, shot };
  },
};

export const play = ({ balls, shot }: Setup) => simulate(config, balls, shot);
