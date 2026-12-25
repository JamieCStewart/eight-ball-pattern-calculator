"""Write tests/fixtures/pooltool-cushion.json: cushion impacts and whole shots from pooltool.

Offline reference only (SPEC PHY-14, PHY-19); see README.md here for setup.

* `impacts`: one ball meeting a straight cushion, for both our balls. The cushion runs along x and
  the ball approaches it in the +y direction.
* `shots`: one ball bouncing round our playing surface, but without pockets. The shots are chosen
  to stay clear of where our pockets are. pooltool's cushions are given a sharp nose, like ours.

pooltool adds up the impulse of a cushion impact in simple steps. Many are used here so that the
error this makes is well below the tolerance of our tests.
"""

import json
import math
from pathlib import Path

import numpy as np
import pooltool as pt
from pooltool.events import EventType
from pooltool.evolution.engine import SimulationEngine
from pooltool.objects.ball.params import BallParams
from pooltool.physics.evolve import evolve_ball_motion
from pooltool.physics.resolve.ball_cushion import core
from pooltool.physics.resolve.ball_cushion.mathavan_2010.model import Mathavan2010Linear, solve
from pooltool.physics.resolve.resolver import Resolver

G, US, UR, DECAY = 9.81, 0.2, 0.01, 10.9
E, F, HEIGHT = 0.98, 0.14, 0.036
CUE = dict(m=0.0984, R=0.0238)
OBJECT = dict(m=0.1195, R=0.0254)
LENGTH, WIDTH = 1.8288, 0.9144
# At least this impulse (N·s) a step; a 1 m/s impact adds up to about 0.2 N·s.
STEPS = dict(max_steps=1_000_000, delta_p=2e-7)

# As in ball_ball.py: we leave no gap after an impact.
SPACER = 1e-10
core.const.MIN_DIST = SPACER


def impact(rng, kind, spec):
    speed = 10 ** rng.uniform(-1, 1)
    angle = rng.uniform(0.02, math.pi - 0.02)
    v = [speed * math.cos(angle), speed * math.sin(angle)]
    w = (rng.normal(size=3) * speed / spec["R"]).tolist()
    out = solve(spec["m"], spec["R"], HEIGHT, E, US, F, *v, *w,
                max_steps=1_000_000, delta_p=spec["m"] * v[1] / 1_000_000)
    return dict(kind=kind, **spec, before=dict(velocity=v, spin=w),
                after=dict(velocity=list(out[:2]), spin=list(out[2:])))


SHOTS = {
    # name: (spec, start, speed, heading in degrees, spin about the axes across and along the
    # heading and vertically, as multiples of speed / R)
    "straight up and down, rolling": (OBJECT, (0.4, 0.35), 2, 0, (1, 0, 0)),
    "across, stun": (OBJECT, (0.45, 0.3), 1.5, 90, (0, 0, 0)),
    "across, right side": (CUE, (0.4, 0.3), 1.5, 90, (0.5, 0, 0.8)),
    "across, left side": (CUE, (1.4, 0.3), 1.5, 90, (0.5, 0, -0.8)),
    "one cushion, rolling": (OBJECT, (0.3, 0.3), 1.0, -50, (1, 0, 0)),
    "one cushion, screw": (CUE, (0.3, 0.6), 1.8, -50, (-1, 0, 0)),
    "round the table": (CUE, (0.35, 0.25), 3.5, 40, (1, 0, -0.5)),
}
FRACTIONS = [0.02, 0.05, 0.1, 0.2, 0.4, 0.7, 1.0]


def ours(rvw):
    """pooltool has the length along y. Turn the table so that it is along x."""
    r, v, w = rvw
    return dict(position=[r[1], WIDTH - r[0]], velocity=[v[1], -v[0]], spin=[w[1], -w[0], w[2]])


def shot(name):
    spec, (x, y), speed, degrees, (roll, swerve, side) = SHOTS[name]
    a = math.radians(degrees)
    along, across = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
    turn = (roll * across + swerve * along) * speed / spec["R"]
    ball = pt.Ball("cue", params=BallParams(
        m=spec["m"], R=spec["R"], u_s=US, u_r=UR, g=G, e_c=E, f_c=F,
        u_sp_proportionality=DECAY * 2 / (5 * G),
    ))
    v = speed * along
    ball.state.rvw[0] = [WIDTH - y, x, spec["R"]]
    ball.state.rvw[1] = [-v[1], v[0], 0]
    ball.state.rvw[2] = [-turn[1], turn[0], side * speed / spec["R"]]
    ball.state.s = 2
    start = ours(ball.state.rvw.copy())
    specs = pt.objects.BilliardTableSpecs(
        l=LENGTH, w=WIDTH, cushion_height=HEIGHT, cushion_nose_radius=0
    )
    system = pt.System(
        cue=pt.Cue(cue_ball_id="cue"), table=pt.Table.from_table_specs(specs), balls={"cue": ball}
    )
    resolver = Resolver.default(is_3d=False)
    resolver.ball_linear_cushion = Mathavan2010Linear(**STEPS)
    done = pt.simulate(system, engine=SimulationEngine(is_3d=False, resolver=resolver))
    end = float(done.events[-1].time)
    hits = [float(e.time) for e in done.events if e.event_type == EventType.BALL_LINEAR_CUSHION]
    b = done.balls["cue"]
    samples = []
    for t in (f * end for f in FRACTIONS):
        s = [s for s in b.history if s.t <= t][-1]
        p = b.params
        rvw, _ = evolve_ball_motion(
            s.s, s.rvw.copy(), p.R, p.m, p.u_s, p.u_sp, p.u_r, p.g, t - s.t
        )
        samples.append(dict(t=t, **{k: list(map(float, v)) for k, v in ours(rvw).items()}))
    start = {k: list(map(float, v)) for k, v in start.items()}
    return dict(name=name, **spec, start=start, cushions=hits, end=end, samples=samples)


if __name__ == "__main__":
    rng = np.random.default_rng(3)
    impacts = [impact(rng, k, s) for k, s in (("cue", CUE), ("object", OBJECT)) for _ in range(40)]
    shots = [shot(name) for name in SHOTS]
    head = json.dumps(dict(
        source=f"pooltool {pt.__version__}", gravity=G, us=US, ur=UR, decay=DECAY, restitution=E,
        friction=F, noseHeight=HEIGHT, length=LENGTH, width=WIDTH, spacer=SPACER,
    ))
    rows = lambda items: ",\n".join(json.dumps(i) for i in items)
    out = Path(__file__).parents[2] / "tests/fixtures/pooltool-cushion.json"
    out.write_text(
        f'{head[:-1]}, "impacts": [\n{rows(impacts)}\n], "shots": [\n{rows(shots)}\n]}}\n'
    )
    print(f"{len(impacts)} impacts, {len(shots)} shots -> {out}")
    for s in shots:
        print(f"  {s['name']}: {len(s['cushions'])} cushions, {s['end']:.2f} s")
