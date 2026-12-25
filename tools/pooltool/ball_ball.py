"""Write tests/fixtures/pooltool-ball-ball.json: ball-ball impacts and whole shots from pooltool.

Offline reference only (SPEC PHY-19); see README.md here for setup.

* `impacts`: one collision at a time, for equal and unequal balls. `level` puts both centres at one
  height, which is our model (PHY-13); `tilted` rests both balls on the bed, so that the line of
  centres slopes, and shows what our simplification leaves out.
* `shots`: whole shots with several equal balls, on a table too big for them to reach a cushion.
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
from pooltool.physics.resolve.ball_ball import core
from pooltool.physics.resolve.ball_ball.friction import AlciatoreBallBallFriction
from pooltool.physics.resolve.ball_ball.frictional_inelastic import FrictionalInelastic2D
from pooltool.physics.resolve.resolver import Resolver

G, US, UR, DECAY, E = 9.81, 0.2, 0.01, 10.9, 0.95
FRICTION = dict(a=0.00995, b=0.108, c=1.088)
CUE = dict(m=0.0984, R=0.0238)
OBJECT = dict(m=0.1195, R=0.0254)
STATES = {0: "stationary", 1: "spinning", 2: "sliding", 3: "rolling"}
MODEL = FrictionalInelastic2D(friction=AlciatoreBallBallFriction(**FRICTION))

# pooltool leaves a gap of MIN_DIST (1 micron) between balls after each impact. We leave none, so
# shrink it, or the comparison would measure that gap instead of the physics.
SPACER = 1e-10
core.const.MIN_DIST = SPACER


def ball(name, spec, xy, velocity=(0, 0), spin=(0, 0, 0)):
    params = BallParams(
        m=spec["m"], R=spec["R"], u_s=US, u_r=UR, g=G, e_b=E,
        u_sp_proportionality=DECAY * 2 / (5 * G),
    )
    b = pt.Ball(name, params=params)
    b.state.rvw[0] = [*xy, spec["R"]]
    b.state.rvw[1] = [*velocity, 0]
    b.state.rvw[2] = spin
    still = not np.any(b.state.rvw[1:])
    b.state.s = 0 if still else 2
    return b


def flat(rvw):
    return dict(velocity=rvw[1, :2].tolist(), spin=rvw[2].tolist())


def impact(rng, kind, specs):
    phi = rng.uniform(-math.pi, math.pi)
    distance = 2 * math.sqrt(specs[0]["R"] * specs[1]["R"])
    normal = np.array([math.cos(phi), math.sin(phi)])
    # Half the cases hit a still ball. The rest have both moving, always approaching each other.
    scale = 10 ** rng.uniform(-1, 1)
    v = [rng.normal(size=2) * scale, rng.normal(size=2) * scale * rng.integers(0, 2)]
    w = [rng.normal(size=3) * scale / 0.025, rng.normal(size=3) * scale / 0.025]
    if not v[1].any():
        w[1][:] = 0
    if (v[0] - v[1]) @ normal < 0:
        v = [-v[0], -v[1]]
    balls = [
        ball("a", specs[0], (0.5, 0.4), v[0], w[0]),
        ball("b", specs[1], np.array([0.5, 0.4]) + distance * normal, v[1], w[1]),
    ]
    row = dict(kind=kind, balls=[
        dict(**s, position=b.state.rvw[0, :2].tolist(), **flat(b.state.rvw))
        for s, b in zip(specs, balls)
    ])
    for name in ("level", "tilted"):
        pair = [b.copy() for b in balls]
        if name == "level":
            pair[1].state.rvw[0, 2] = pair[0].state.rvw[0, 2]
        row[name] = [flat(b.state.rvw) for b in MODEL.solve(*pair)]
    return row


D = 2 * OBJECT["R"]
SHOTS = {
    # name: (cue velocity, cue spin, object ball positions relative to the cue ball)
    "straight stun": ((3, 0), (0, 0, 0), [(0.2, 0)]),
    "straight follow": ((3, 0), (0, 120, 0), [(0.5, 0)]),
    "straight screw": ((4, 0), (0, -250, 0), [(0.4, 0)]),
    "half ball, rolling": ((2, 0), (0, 2 / OBJECT["R"], 0), [(0.6, OBJECT["R"])]),
    "thin cut": ((2.5, 0), (0, 40, 0), [(0.7, 0.96 * D)]),
    "cut with left side": ((3, 0), (0, 30, -90), [(0.5, 0.02)]),
    "cut with right side": ((3, 0), (0, 30, 90), [(0.5, 0.02)]),
    "plant": ((4, 0.1), (0, 60, 20), [(0.4, 0.01), (0.7, 0.05), (1.1, 0.04)]),
    "spread cluster": (
        (7, 0.2), (10, 80, -30),
        [(0.5, 0.01), (0.56, 0.04), (0.565, -0.025), (0.62, 0.075), (0.63, 0.01), (0.625, -0.06)],
    ),
}
FRACTIONS = [0.02, 0.05, 0.1, 0.2, 0.4, 0.7, 1.0]


def shot(name):
    velocity, spin, others = SHOTS[name]
    start = np.array([200.0, 200.0])
    balls = [ball("cue", OBJECT, start, velocity, spin)]
    balls += [ball(str(i + 1), OBJECT, start + p) for i, p in enumerate(others)]
    specs = pt.objects.PocketTableSpecs(l=400, w=400)
    system = pt.System(
        cue=pt.Cue(cue_ball_id="cue"),
        table=pt.Table.from_table_specs(specs),
        balls={b.id: b for b in balls},
    )
    resolver = Resolver.default(is_3d=False)
    resolver.ball_ball = MODEL
    done = pt.simulate(system, engine=SimulationEngine(is_3d=False, resolver=resolver))
    contacts = [e for e in done.events if e.event_type == EventType.BALL_BALL]
    assert not any("cushion" in str(e.event_type) for e in done.events)
    end = float(done.events[-1].time)

    samples = []
    for t in (f * end for f in FRACTIONS):
        states = []
        for b in done.balls.values():
            s = [s for s in b.history if s.t <= t][-1]
            p = b.params
            rvw, motion = evolve_ball_motion(
                s.s, s.rvw.copy(), p.R, p.m, p.u_s, p.u_sp, p.u_r, p.g, t - s.t
            )
            states.append(dict(position=(rvw[0, :2] - start).tolist(), **flat(rvw)))
        samples.append(dict(t=t, balls=states))
    return dict(
        name=name,
        balls=[dict(position=(b.state.rvw[0, :2] - start).tolist(), **flat(b.state.rvw)) for b in balls],
        contacts=[dict(t=float(e.time), balls=list(e.ids)) for e in contacts],
        end=end,
        samples=samples,
    )


if __name__ == "__main__":
    rng = np.random.default_rng(2)
    kinds = {
        "equal": (OBJECT, OBJECT),
        "cue into object": (CUE, OBJECT),
        "object into cue": (OBJECT, CUE),
    }
    impacts = [impact(rng, k, s) for k, s in kinds.items() for _ in range(40)]
    shots = [shot(name) for name in SHOTS]
    head = json.dumps(dict(
        source=f"pooltool {pt.__version__}", gravity=G, us=US, ur=UR, decay=DECAY, restitution=E,
        friction=FRICTION, ball=OBJECT, spacer=SPACER,
    ))
    rows = lambda items: ",\n".join(json.dumps(i) for i in items)
    out = Path(__file__).parents[2] / "tests/fixtures/pooltool-ball-ball.json"
    out.write_text(
        f'{head[:-1]}, "impacts": [\n{rows(impacts)}\n], "shots": [\n{rows(shots)}\n]}}\n'
    )
    print(f"{len(impacts)} impacts, {len(shots)} shots -> {out}")
    for s in shots:
        print(f"  {s['name']}: {len(s['contacts'])} contacts, {s['end']:.2f} s")
