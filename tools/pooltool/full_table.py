"""Write tests/fixtures/pooltool-full-table.json: whole shots with several balls on our table.

Offline reference only (SPEC PHY-19); see README.md here for setup. The table has our cushions,
curved jaws and drop edges, and the balls are all alike, as pooltool requires. Positions and shots
are random but seeded, and none is left out: what the shots do is not chosen to suit us.
"""

import json
import math
from multiprocessing import Pool
from pathlib import Path

import attrs
import numpy as np
import pooltool as pt
from pooltool.events import EventType
from pooltool.evolution.engine import SimulationEngine
from pooltool.objects.table.components import (
    CircularCushionSegment, CushionSegments, LinearCushionSegment, Pocket,
)
from pooltool.objects.table.specs import TableType
from pooltool.physics.evolve import evolve_ball_motion
from pooltool.physics.resolve.ball_cushion.mathavan_2010.model import (
    Mathavan2010Circular, Mathavan2010Linear,
)
from pooltool.physics.resolve.resolver import Resolver

from ball_ball import FRICTION, MODEL, OBJECT, SPACER, ball
from ball_ball import DECAY, E as BALL_E, G, UR, US
from cushion import E, F, HEIGHT, LENGTH, STEPS, WIDTH, ours

R = OBJECT["R"]
CORNER = dict(opening=0.085, jaw=0.04, offset=0.01, drop=0.05)
MIDDLE = dict(opening=0.095, jaw=0.03, offset=-0.008, drop=0.05)
SPOT_X, BREAK_X, RACK_GAP = 1.3716, 0.36576, 0.0001
FRACTIONS = [0.02, 0.05, 0.1, 0.2, 0.4, 0.7, 1.0]
CONTACT = {EventType.BALL_BALL}
CUSHION = {EventType.BALL_LINEAR_CUSHION, EventType.BALL_CIRCULAR_CUSHION}


def theirs(x, y):
    """pooltool has the length along y."""
    return WIDTH - y, x


def table():
    linear, circular, pockets = {}, {}, {}

    def nose(x1, y1, x2, y2):
        name = f"n{len(linear)}"
        ends = [np.array([*theirs(x, y), HEIGHT]) for x, y in ((x1, y1), (x2, y2))]
        linear[name] = LinearCushionSegment(id=name, p1=ends[0], p2=ends[1], nose_radius=0)

    def jaw(x, y, r):
        name = f"j{len(circular)}"
        circular[name] = CircularCushionSegment(
            id=name, center=np.array([*theirs(x, y), HEIGHT]), radius=r, nose_radius=0,
            arc_start=0.0, arc_span=2 * math.pi,
        )

    def pocket(name, x, y, r):
        pockets[name] = Pocket(id=name, center=np.array([*theirs(x, y), 0.0]), radius=r)

    l, w = LENGTH, WIDTH
    rc, rm = CORNER["jaw"], MIDDLE["jaw"]
    c = (CORNER["opening"] + 2 * rc) / math.sqrt(2) - rc
    m = MIDDLE["opening"] / 2 + rm
    for y in (0, w):
        nose(c, y, l / 2 - m, y)
        nose(l / 2 + m, y, l - c, y)
    for x in (0, l):
        nose(x, c, x, w - c)
    back = (CORNER["drop"] - CORNER["offset"]) / math.sqrt(2)
    for x, sx, end in ((0, 1, "baulk"), (l, -1, "top")):
        for y, sy, side in ((0, 1, "right"), (w, -1, "left")):
            jaw(x - sx * rc, y + sy * c, rc)
            jaw(x + sx * c, y - sy * rc, rc)
            pocket(f"{end}-{side}", x - sx * back, y - sy * back, CORNER["drop"])
    for y, sy, side in ((0, 1, "right"), (w, -1, "left")):
        jaw(l / 2 - m, y - sy * rm, rm)
        jaw(l / 2 + m, y - sy * rm, rm)
        pocket(f"middle-{side}", l / 2, y - sy * (MIDDLE["drop"] - MIDDLE["offset"]), MIDDLE["drop"])
    return pt.Table(CushionSegments(linear, circular), pockets, TableType.POCKET)


def spread(rng, count):
    """Balls well clear of each other, the cushions and the pockets."""
    placed = []
    while len(placed) < count:
        p = np.array([rng.uniform(0.1, LENGTH - 0.1), rng.uniform(0.1, WIDTH - 0.1)])
        if all(np.hypot(*(p - q)) > 3 * R for q in placed):
            placed.append(p)
    return placed


def rack(rng):
    pitch = 2 * R + RACK_GAP
    balls = []
    for i in range(5):
        for j in range(i + 1):
            nudge, a = RACK_GAP / 2 * math.sqrt(rng.uniform()), rng.uniform(0, 2 * math.pi)
            balls.append(np.array([
                SPOT_X + (i - 2) * pitch * math.sqrt(0.75) + nudge * math.cos(a),
                WIDTH / 2 + (i / 2 - j) * pitch + nudge * math.sin(a),
            ]))
    return balls


def setup(kind, seed):
    rng = np.random.default_rng(seed)
    if kind == "break":
        places = [np.array([BREAK_X, rng.uniform(0.3, 0.6)]), *rack(rng)]
        cut, speed, roll, side = rng.uniform(-0.1, 0.1), 9.5, 0, 0
    else:
        places = spread(rng, int(rng.integers(3, 9)))
        cut, speed = rng.uniform(-0.8, 0.8), rng.uniform(0.8, 4)
        roll, side = rng.uniform(-1, 1), rng.uniform(-0.8, 0.8)
    d = places[1] - places[0]
    heading = math.atan2(d[1], d[0]) + math.asin(cut * 2 * R / np.hypot(*d))
    v = speed * np.array([math.cos(heading), math.sin(heading)])
    turn = speed / R
    spin = [-roll * turn * math.sin(heading), roll * turn * math.cos(heading), side * turn]
    return places, v, spin


def shot(args):
    kind, seed = args
    places, v, spin = setup(kind, seed)
    balls = [
        ball("cue" if i == 0 else str(i), OBJECT, theirs(*p),
             (-v[1], v[0]) if i == 0 else (0, 0),
             (-spin[1], spin[0], spin[2]) if i == 0 else (0, 0, 0))
        for i, p in enumerate(places)
    ]
    # `ball` leaves the cushion's coefficients, which pooltool keeps with the ball, at its defaults.
    for b in balls:
        b.params = attrs.evolve(b.params, e_c=E, f_c=F)
    start = [ours(b.state.rvw.copy()) for b in balls]
    system = pt.System(
        cue=pt.Cue(cue_ball_id="cue"), table=table(), balls={b.id: b for b in balls}
    )
    resolver = Resolver.default(is_3d=False)
    resolver.ball_ball = MODEL
    resolver.ball_linear_cushion = Mathavan2010Linear(**STEPS)
    resolver.ball_circular_cushion = Mathavan2010Circular(**STEPS)
    done = pt.simulate(system, engine=SimulationEngine(is_3d=False, resolver=resolver))
    end = float(done.events[-1].time)
    events, potted = [], {}
    for e in done.events:
        t = float(e.time)
        if e.event_type in CONTACT:
            events.append(dict(t=t, type="contact", balls=sorted(e.ids)))
        elif e.event_type in CUSHION:
            events.append(dict(t=t, type="cushion", balls=[e.ids[0]]))
        elif e.event_type == EventType.BALL_POCKET:
            events.append(dict(t=t, type="pot", balls=[e.ids[0]], pocket=e.ids[1]))
            potted[e.ids[0]] = t
    samples = []
    for t in (f * end for f in FRACTIONS):
        states = []
        for b in done.balls.values():
            if potted.get(b.id, math.inf) <= t:
                states.append(None)
                continue
            s = [s for s in b.history if s.t <= t][-1]
            p = b.params
            rvw, _ = evolve_ball_motion(
                s.s, s.rvw.copy(), p.R, p.m, p.u_s, p.u_sp, p.u_r, p.g, t - s.t
            )
            states.append(listed(ours(rvw)))
        samples.append(dict(t=t, balls=states))
    return dict(name=f"{kind} {seed}", balls=[listed(s) for s in start], events=events, end=end,
                samples=samples)


def listed(state):
    return {k: [float(x) for x in v] for k, v in state.items()}


if __name__ == "__main__":
    jobs = [("shot", seed) for seed in range(12)] + [("break", seed) for seed in range(3)]
    with Pool(3) as pool:
        shots = pool.map(shot, jobs, chunksize=1)
    head = json.dumps(dict(
        source=f"pooltool {pt.__version__}", gravity=G, us=US, ur=UR, decay=DECAY,
        ballRestitution=BALL_E, ballFriction=FRICTION, ball=OBJECT, cushionRestitution=E,
        cushionFriction=F, noseHeight=HEIGHT, length=LENGTH, width=WIDTH, corner=CORNER,
        middle=MIDDLE, spacer=SPACER,
    ))
    rows = ",\n".join(json.dumps(s) for s in shots)
    out = Path(__file__).parents[2] / "tests/fixtures/pooltool-full-table.json"
    out.write_text(f'{head[:-1]}, "shots": [\n{rows}\n]}}\n')
    for s in shots:
        count = lambda kind: sum(e["type"] == kind for e in s["events"])
        print(f"  {s['name']}: {len(s['balls'])} balls, {count('contact')} contacts, "
              f"{count('cushion')} cushions, {count('pot')} pots, {s['end']:.2f} s")
