"""Write tests/fixtures/pooltool-single-ball.json: cue strikes and free motion from pooltool.

Offline reference only (SPEC PHY-19); see README.md here for setup. Values are written in this
project's conventions: radians, and positive side = right-hand side (pooltool uses the opposite).
"""

import json
import math
from pathlib import Path

import numpy as np
import pooltool as pt
from pooltool.objects.ball.params import BallParams
from pooltool.objects.cue.datatypes import CueSpecs
from pooltool.physics.evolve import evolve_ball_motion
from pooltool.physics.resolve.stick_ball.instantaneous_point import InstantaneousPoint3D

G = 9.81
STATES = {0: "stationary", 1: "spinning", 2: "sliding", 3: "rolling"}
SETUPS = {
    # Our cue ball, and pooltool's own pool ball as a check that nothing depends on ours.
    "english": dict(m=0.0984, R=0.0238, M=0.51, end=0.00567, us=0.2, ur=0.01, decay=10.9),
    "pool": dict(m=0.170097, R=0.028575, M=0.567, end=0.0056699, us=0.25, ur=0.008, decay=9.0),
    # Side spin that outlasts the roll, which never happens with the realistic values above.
    "slow-spin-decay": dict(m=0.0984, R=0.0238, M=0.51, end=0.00567, us=0.2, ur=0.01, decay=2.0),
}
# direction (degrees), cue speed, side, follow
SHOTS = [
    (0, 1.0, 0, 0), (0, 0.3, 0, 0), (37, 5.0, 0, 0), (0, 2.0, 0, 0.4), (90, 2.0, 0, 0.5),
    (211, 3.0, 0, -0.5), (300, 0.5, 0, -0.3), (15, 2.0, 0.5, 0), (15, 2.0, -0.5, 0),
    (140, 0.2, 0.45, 0.1), (75, 4.0, 0.3, 0.35), (260, 4.0, -0.35, -0.3), (330, 1.5, 0.2, -0.4),
]
FRACTIONS = [0, 0.004, 0.01, 0.02, 0.05, 0.2, 0.5, 0.8, 0.97, 1.1]


def case(name, shot):
    s = SETUPS[name]
    degrees, power, side, follow = shot
    params = BallParams(
        m=s["m"], R=s["R"], u_s=s["us"], u_r=s["ur"], g=G,
        u_sp_proportionality=s["decay"] * 2 / (5 * G),
    )
    ball = pt.Ball("cue", params=params)
    ball.state.rvw[0] = [0.4, 0.3, s["R"]]
    base = pt.Cue.default().specs
    specs = CueSpecs(
        brand="fixture", M=s["M"], length=base.length, tip_radius=base.tip_radius,
        shaft_radius_at_tip=base.shaft_radius_at_tip,
        shaft_radius_at_butt=base.shaft_radius_at_butt, end_mass=s["end"],
    )
    cue = pt.Cue(cue_ball_id="cue", V0=power, phi=degrees, theta=0, a=-side, b=follow, specs=specs)
    _, struck = InstantaneousPoint3D().resolve(cue, ball)
    rvw, state = struck.state.rvw, struck.state.s

    # Sample times spread over the ball's whole life, denser early on where it slides.
    longest = 1.1 * np.linalg.norm(rvw[1]) / (s["ur"] * G) + abs(rvw[2, 2]) / s["decay"]
    samples = []
    for fraction in FRACTIONS:
        t = float(fraction * longest)
        r, end = evolve_ball_motion(
            state, rvw, params.R, params.m, params.u_s, params.u_sp, params.u_r, G, t
        )
        samples.append(dict(
            t=t, motion=STATES[int(end)], position=r[0, :2].tolist(),
            velocity=r[1, :2].tolist(), spin=r[2].tolist(),
        ))
    return dict(
        setup=name,
        shot=dict(direction=math.radians(degrees), power=power, side=side, follow=follow),
        samples=samples,
    )


out = Path(__file__).parents[2] / "tests/fixtures/pooltool-single-ball.json"
cases = [case(name, shot) for name in SETUPS for shot in SHOTS]
rows = ",\n".join(json.dumps(c) for c in cases)
head = json.dumps(dict(source=f"pooltool {pt.__version__}", gravity=G, setups=SETUPS))
out.write_text(f'{head[:-1]}, "cases": [\n{rows}\n]}}\n')
print(f"{len(cases)} cases -> {out}")
