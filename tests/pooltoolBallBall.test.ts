import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ballAtRest, speed, withMotion, type Ball } from '../src/physics/ball';
import { collide, GENTLE } from '../src/physics/ballCollision';
import { DEFAULT_PHYSICS, type PhysicsConfig } from '../src/physics/config';
import { run } from '../src/physics/simulate';

interface Moving {
  velocity: [number, number];
  spin: [number, number, number];
}
interface Placed extends Moving {
  position: [number, number];
}
interface Fixture {
  gravity: number;
  us: number;
  ur: number;
  decay: number;
  restitution: number;
  friction: { a: number; b: number; c: number };
  ball: { m: number; R: number };
  impacts: {
    kind: string;
    balls: [Placed & { m: number; R: number }, Placed & { m: number; R: number }];
    level: [Moving, Moving];
    tilted: [Moving, Moving];
  }[];
  shots: {
    name: string;
    balls: Placed[];
    contacts: { t: number; balls: [string, string] }[];
    end: number;
    samples: { t: number; balls: Placed[] }[];
  }[];
}

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/pooltool-ball-ball.json', import.meta.url), 'utf8'),
) as Fixture;

const config: PhysicsConfig = {
  ...DEFAULT_PHYSICS,
  endless: true,
  gravity: fixture.gravity,
  cloth: {
    slidingFriction: fixture.us,
    rollingResistance: fixture.ur,
    sideSpinDecay: fixture.decay,
  },
  ballBall: {
    restitution: fixture.restitution,
    friction: { floor: fixture.friction.a, extra: fixture.friction.b, decay: fixture.friction.c },
  },
};

const place = (id: string, spec: { m: number; R: number }, s: Placed): Ball =>
  withMotion({
    ...ballAtRest(id, { mass: spec.m, radius: spec.R }, { x: s.position[0], y: s.position[1] }),
    velocity: { x: s.velocity[0], y: s.velocity[1] },
    spin: { x: s.spin[0], y: s.spin[1], z: s.spin[2] },
  });

const velocityError = (ball: Ball, s: Moving): number =>
  Math.hypot(ball.velocity.x - s.velocity[0], ball.velocity.y - s.velocity[1]);
/** As a surface speed, m/s. */
const spinError = (ball: Ball, s: Moving): number =>
  ball.radius *
  Math.hypot(ball.spin.x - s.spin[0], ball.spin.y - s.spin[1], ball.spin.z - s.spin[2]);
const difference = (ball: Ball, s: Moving): number =>
  Math.max(velocityError(ball, s), spinError(ball, s));

const approachSpeed = (a: Ball, b: Ball): number => {
  const [dx, dy] = [b.position.x - a.position.x, b.position.y - a.position.y];
  const [vx, vy] = [a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y];
  return (vx * dx + vy * dy) / Math.hypot(dx, dy);
};

describe('PHY-19: single impacts agree with pooltool', () => {
  const cases = fixture.impacts.map((c) => {
    const before = [
      place('a', c.balls[0], c.balls[0]),
      place('b', c.balls[1], c.balls[1]),
    ] as const;
    return { ...c, before, after: collide(...before, config.ballBall) };
  });

  test.each(['equal', 'cue into object', 'object into cue'])('%s', (kind) => {
    const chosen = cases.filter((c) => c.kind === kind);
    expect(chosen).toHaveLength(40);
    for (const { before, after, level } of chosen) {
      // Balls never part more slowly than GENTLE (PHY-18). pooltool has no such rule, so in the
      // gentlest impacts we may differ by up to that speed.
      const approach = approachSpeed(...before);
      const allowed = approach * fixture.restitution < GENTLE ? GENTLE : 1e-9;
      expect(difference(after[0], level[0])).toBeLessThan(allowed);
      expect(difference(after[1], level[1])).toBeLessThan(allowed);
    }
  });

  test('PHY-13: treating the line of centres as level changes little', () => {
    // Our balls really meet along a line sloping by 1.9°. Compare with pooltool's sloping impact,
    // relative to the fastest movement going in.
    let velocity = 0;
    let spin = 0;
    for (const { before, after, tilted } of cases) {
      const scale = Math.max(
        ...before.map((b) =>
          Math.max(speed(b), b.radius * Math.hypot(b.spin.x, b.spin.y, b.spin.z)),
        ),
      );
      velocity = Math.max(
        velocity,
        ...tilted.map((s, i) => velocityError(after[i as 0 | 1], s) / scale),
      );
      spin = Math.max(spin, ...tilted.map((s, i) => spinError(after[i as 0 | 1], s) / scale));
    }
    expect(velocity).toBeLessThan(0.006);
    expect(spin).toBeLessThan(0.025);
  });
});

describe('PHY-19: whole shots with equal balls agree with pooltool', () => {
  test.each(fixture.shots)('$name', (shot) => {
    const ids = shot.balls.map((_, i) => (i === 0 ? 'cue' : String(i)));
    const result = run(
      config,
      shot.balls.map((b, i) => place(ids[i] ?? '', fixture.ball, b)),
    );
    const contacts = result.events.filter((e) => e.type === 'contact');
    expect(contacts.map((c) => [...c.balls].sort())).toEqual(
      shot.contacts.map((c) => [...c.balls].sort()),
    );
    contacts.forEach((c, i) => {
      expect(Math.abs(c.time - (shot.contacts[i]?.t ?? NaN))).toBeLessThan(1e-6);
    });
    expect(Math.abs(result.duration - shot.end)).toBeLessThan(1e-6);
    for (const sample of shot.samples) {
      result.positionAt(sample.t).forEach((ball, i) => {
        const theirs = sample.balls[i];
        if (!theirs) throw new Error('Fixture is missing a ball');
        const [x, y] = theirs.position;
        const at = `${ball.id} at ${sample.t.toFixed(3)} s`;
        expect(Math.hypot(ball.position.x - x, ball.position.y - y), at).toBeLessThan(1e-6);
        expect(difference(ball, theirs), at).toBeLessThan(1e-6);
      });
    }
  });
});
