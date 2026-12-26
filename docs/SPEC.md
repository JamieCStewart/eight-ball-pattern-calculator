# English Eight-Ball: Specification

Status: **draft v2.** This is the source of truth for *what* we build. [PLAN.md](PLAN.md) covers the order.
Requirement IDs (`PHY-3`, `RUL-12`, …) are cited in tests and commits. Items marked ⚠ are assumptions; they are collected in §8.

## 1. Purpose

1. **Simulate** English eight-ball pool accurately enough that shot outcomes, including spin and position, can be trusted.
2. **Play** it as a two-person, same-browser game.
3. **Find the best shot for a realistic player**, once human error in direction, power and spin is included, not the best shot for a perfect robot. What "best" means is **deliberately undecided** until the engine and front end are finished (§6.2).

Goal 3 is the point of the project. It drives two design constraints: the engine must be **fast** (thousands of simulations per decision) and **deterministic** (randomness is added to the shot, never inside the physics).

**Out of scope:** online multiplayer, accounts, 3D graphics, jump and massé shots, sound, mobile-first layout, WPA blackball or World Rules variants.

## 2. Architecture

TypeScript (strict) throughout, one package, Vite + React for the UI, Vitest for tests. One language lets the same engine run in the browser, in Web Workers for the AI, and in Node for tests. If the performance target (PHY-20) can't be met, port `physics/` alone to Rust/WASM behind the same interface.

| Folder | Responsibility | May import |
|---|---|---|
| `src/physics` | `simulate(config, balls, shot) → ShotResult` | nothing |
| `src/rules` | Judges a `ShotResult`, returns the next game state | `physics` types |
| `src/ai` | Execution noise, candidate shots, evaluation | `physics`, `rules` |
| `src/ui` | React app, rendering, input | all |

- **ARC-1** The app is a **static web page**: `npm run build` writes plain files to `dist/`, ready for Cloudflare Pages or any similar static host (build command `npm run build`, output directory `dist`). No server, database, API keys or network calls at run time; everything, AI included, runs in the browser.
- **ARC-2** No host-specific code or configuration. Asset paths are relative, so it works at a domain root or in a sub-folder, and it needs no special HTTP headers or redirect rules. That rules out `SharedArrayBuffer`; workers communicate by messages.
- **ARC-3** Supports current desktop Chrome, Edge, Firefox and Safari.

`physics`, `rules` and `ai` are pure: no DOM, no React, no clock, no `Math.random()`. Randomness comes from a seeded generator passed as an argument.

```ts
interface Shot {            // everything a player controls
  direction: number;        // cue heading, radians, anticlockwise from +x
  power: number;            // cue speed at impact, m/s
  side: number;             // tip offset / R, + = right-hand side
  follow: number;           // tip offset / R, + = above centre (topspin), - = screw
}
interface ShotResult {
  events: ShotEvent[];      // time-ordered: contacts, cushions, pots, transitions, stop
  finalBalls: Ball[];
  duration: number;         // until every ball is at rest
  paths: Segment[][];       // each ball's movement, as closed-form pieces
  positionAt(t: number): Ball[];   // exact, for animation
}
```

**Units and axes:** SI units and radians internally; degrees and percentages only in the UI. Origin at a baulk corner, `x` along the length away from baulk, `y` across the width, `z` up.

## 3. Physics

### 3.1 Simplifications

- **PHY-1** Balls stay on the bed. No jumps, no balls leaving the table.
- **PHY-2** The cue is level, so there is no swerve or massé. Squirt (deflection from side spin) **is** modelled.
- **PHY-3** Positions and velocities are 2D, but **spin is a full 3D vector**. Follow, screw, stun, side and throw all depend on it.
- **PHY-4** The cloth is uniform: no nap, slope or wear.
- **PHY-5** Collisions are instantaneous and pairwise. Clusters such as the break are resolved as a rapid sequence of pairs. This is an approximation; the break is judged on plausibility, not exact accuracy.

### 3.2 Table and balls

Reference table: **Rasson Apollo II, 7 ft**.

| Quantity | Value | Basis |
|---|---|---|
| Playing surface | 1828.8 × 914.4 mm (6 × 3 ft) | Retailers list 1.83 × 0.91 m |
| Object ball | 50.8 mm (2 in), 119.5 g | Size: retailer. Mass ⚠ scaled from a 170.1 g, 57.15 mm pool ball |
| Cue ball | 47.6 mm (1⅞ in), 98.4 g | Size: retailer. Mass ⚠ as above |
| Corner / middle pocket opening | 85 mm / 95 mm ⚠ | Narrowest gap between the jaws. Generic retail guide. **No published Apollo figure found**: measure (Q3) |
| Corner / middle jaw radius | 40 mm / 30 mm ⚠ | Rounded, English table style. Our guess |
| Drop edge | Radius 50 mm. Its front is 10 mm onto the table from where the cushion lines cross (corner), or 8 mm behind the cushion line (middle) ⚠ | Our guess. Changing the depth by 1 cm hardly affects what is potted |
| Cushion nose height | 36 mm ⚠ | Retailers list "cushion height" 36 mm; assumed to mean the nose, not the top of the rail (Q3) |
| Break line | 365.8 mm from the baulk cushion (⅕ length) | Rule 2 |
| Eight-ball spot | On the centre line, 1371.6 mm from the baulk cushion | Rule 2: intersection of the centre-to-corner diagonals |
| Gap between racked balls | 0.1 mm on average, random from 0 to 0.2 mm ⚠ | Our guess. Anything from 0.01 to 1 mm gives much the same breaks |

- **PHY-6** All of these, and the coefficients below, live in one typed config object. No physical constants elsewhere.
- **PHY-7** The cue ball is smaller and lighter than the object balls, and formulas must not assume equal balls. Seen from above, balls touch at a centre distance of `2√(R₁R₂)`, not `R₁+R₂`.

### 3.3 Coefficients

| Quantity | Default | Published range / source |
|---|---|---|
| Cloth sliding friction μs | 0.20 | 0.15–0.4 (Dr Dave) |
| Cloth rolling resistance μr | 0.010 | 0.005–0.015 (Dr Dave) |
| Side-spin decay | 10.9 rad/s² | 5–15 rad/s² (Dr Dave) |
| Ball–ball restitution | 0.98 | 0.92–0.98 (Dr Dave). Tuned in Stage 4, was 0.95 |
| Ball–ball friction | 0.00995 + 0.108·e^(−1.088·s), s = surface slip speed in m/s | Alciatore TP A-14, via pooltool |
| Cushion restitution / friction | 0.98 / 0.14 | Mathavan et al. 2010; snooker, valid to about 2.5 m/s normal speed ⚠ |
| Miscue limit | tip offset 0.5 R | Usual rule of thumb ⚠ |
| Miscue speed retained | 0.35 | Invented ⚠, see PHY-12 |
| Cue mass | 0.51 kg (18 oz) | Typical English cue ⚠ |
| Tip-end mass mₑ | 5.67 g | pooltool's default for a pool cue ⚠; a slim English cue is probably lighter, so squirts less |
| Full-power cue speed | 7 m/s | Gives a ball speed of about 11.7 m/s, a very hard break ⚠. Tuned in Stage 4, was 6 |

Most published values are for American pool or snooker equipment. They are starting points. Stage 4 tuned the two marked above so that about half of full-power breaks pot a ball, which is the owner's judgement of a real table; it was 27% before. Such a break is played from a random spot on the break line, aimed slightly off the centre of the apex ball at random.

### 3.4 Motion

A ball is *sliding*, *rolling*, *spinning on the spot*, *stationary* or *potted*. With contact-point velocity **u** = (vx − Rωy, vy + Rωx):

- **PHY-8** *Sliding* (**u** ≠ 0): constant deceleration μs·g opposite to **u**, with matching torque. Lasts 2|**u**| / (7μs·g).
- **PHY-9** *Rolling* (**u** = 0): constant deceleration μr·g along **v**. Lasts |**v**| / (μr·g).
- **PHY-10** Side spin ωz decays linearly and independently in every state.

Every state has an exact closed-form trajectory, so the paths of follow and screw shots curve correctly without time-stepping error.

### 3.5 Interactions

- **PHY-11 Cue strike.** For cue speed V, cue mass M and offsets a (side), b (follow) in metres:
  ball speed v = 2V / (1 + m/M + (5/2)(a² + b²)/R²); topspin (5/2)·v·b/R²; side spin ωz = (5/2)·v·a/R².
  The cue stays level, so the spin axis stays square to the cue while squirt turns the path; follow or screw with side therefore bends the path slightly.
  Squirt turns the ball away from the side applied: tan α = (5/2)·s·√(1−s²) / (1 + m/mₑ + (5/2)(1−s²)), with s = a/R and mₑ the effective tip-end mass.
- **PHY-12 Miscue.** A tip offset beyond the limit gives a weak, misdirected strike. The UI cannot select one, but execution noise can produce one. ⚠ No standard model exists, so ours is: the tip grips only as far out as the limit, so speed and spin are those of a strike at the limit in the same clock direction, times the retained fraction; and the ball is thrown away from the tip's side by the sideways part of asin(offset/R) − asin(limit). The Physics Lab may select one deliberately.
- **PHY-13 Ball–ball.** Inelastic normal impulse plus Coulomb friction, handling both slip and no-slip, for unequal balls. Must reproduce cut-induced and spin-induced throw. The line of centres is treated as level and the bed absorbs any vertical motion (PHY-1); the real slope between our unequal balls is 1.9°. Compared with pooltool's sloping impact, this changes velocities by under 0.6% and spin by under 2.5% of the incoming speed.
- **PHY-14 Ball–cushion.** The Mathavan 2010 impulse model, with contact above ball centre and friction at both cushion and cloth. Side spin must change the rebound angle. It takes about 10 µs an impact, so no lookup table is needed. Seen from above, a ball touches the nose at √(R² − (h − R)²) from its centre, h being the nose height, not at R. A ball leaves a cushion at 1 mm/s or more, on the terms of PHY-18.
- **PHY-15 Pockets.** Jaws are arcs that balls bounce off, so balls can rattle out. They continue the straight noses without a corner, and rebound by PHY-14. A ball is potted when its centre crosses the pocket's drop edge, a circle that overlaps the jaws so that there is no way out behind them.

### 3.6 Algorithm

- **PHY-16** Event-driven: compute the exact time of the next event, advance every ball to it, resolve it, repeat. Ball–ball times are roots of a quartic. No fixed time step, so balls cannot tunnel through each other.
- **PHY-17** Same inputs give bit-identical results within one JavaScript engine.
- **PHY-18** The simulation always ends: guard against event storms and fail loudly if the event cap is reached. A ball pushing steadily on another becomes a series of impacts, which without a limit would come ever faster and never end. So balls always part at 1 mm/s or more, and any speed this adds is paid for out of their spin, so energy never increases.

### 3.7 Accuracy acceptance

- **PHY-19** Tests must show:

| Check | Expected |
|---|---|
| Stun shot becoming a roll | Final speed 5/7 of initial; slide lasts 2v/(7μs·g) |
| Rolling distance | v²/(2μr·g) |
| Dead-straight stun, default balls | Cue ball rebounds at 8.6% of its speed. With equal balls it instead creeps **forward** at 1% |
| Frictionless elastic equal balls, cut stun shot | Balls separate at 90°. It must **not** be 90° with the real, unequal balls |
| Half-ball hit, cue ball rolling | Cue ball turns 30–35° with equal balls (the usual rule of thumb), but about 38–40° with our lighter cue ball |
| Conservation | Momentum conserved in ball–ball impacts; energy never increases |
| Symmetry | Mirroring a shot mirrors the result |
| No overlap | No two balls overlap beyond 1 nm at any event |
| Independent reference | Agreement with [pooltool](https://github.com/ekiefl/pooltool) fixtures (see below) |

  **pooltool** is an open-source Python engine (Apache-2.0) used only to generate fixture files offline; it is never a runtime dependency. Its full simulator requires all balls to have the same size and mass, so whole-shot fixtures use an equal-ball configuration and unequal-ball impacts are checked one collision at a time. Cushions are checked by single impacts and by one-ball shots round a table without pockets. Twelve random shots with several balls on our full table, pockets included, must agree event for event. Three full breaks are compared over their first 45 collisions only: each collision magnifies the small error of our 30-step cushion impact (PHY-14), so the two engines later part. Agreement is evidence of a correct implementation, not proof of realism.

- **PHY-20 Speed target:** median ordinary shot ≤ 2 ms on one core in Node. An ordinary shot is a cue speed of 0.5–2.5 m/s aimed at one of 1–15 object balls. Measured in Stage 4 at 0.3–0.4 ms on a 2.3 GHz Xeon; a full-power break takes about 4 ms. `npm run bench` repeats this.

## 4. Rules

Source: **International Eightball Pool Rules v2b**, supplied and confirmed by the owner. Numbers in brackets are its clauses. The text is paraphrased here because this repository is public. The EPA lists a later v2d; we are not following it.

### 4.1 Frame and break

- **RUL-1** Seven reds, seven yellows, one eight-ball, one cue ball. Clear your group, **then** pot the eight-ball in a separate shot to win [3].
- **RUL-2** Rack: triangle with the eight-ball (centre of the third row) on its spot, apex towards baulk [5]. Colours, from the apex back and each row from the breaker's left: R / Y R / R 8 Y / Y R Y R / R Y Y R Y. The source's diagram was not included; the owner confirmed this order.
- **RUL-3** The lag [4a–d] is replaced by a random or chosen first breaker. Breaks then alternate.
- **RUL-4** Break from anywhere in baulk; the cue ball's centre may be on but not beyond the break line [4e].
- **RUL-5** A legal break scores ≥ 3 points: 1 per object ball potted (eight-ball included), 1 per unpotted object ball, black included, whose **centre** passes the line between the middle pockets [4f]. Passing at any time counts, wherever the ball stops. This is the owner's ruling; the source asks for the whole ball to pass.
- **RUL-6** Illegal break: re-rack; the opponent chooses to break or hand it back [4g]. This applies whatever else happened on the break, in-off and a potted black included.
- **RUL-7** The table is always open after the break; balls potted on it do not decide groups [4h, 6a(2)].
- **RUL-8** Eight-ball potted on a legal break: re-spot it. If it was the only ball potted the turn passes, otherwise the breaker continues [4i].
- **RUL-9** In-off on a legal break: loss of turn, and the opponent plays from baulk in any direction [4j(1)].
- **RUL-10** Re-spotting: on the spot, else as near as possible towards the top cushion, else towards the bottom cushion [4i].

### 4.2 Groups

- **RUL-11** While the table is open, every shot carries a called group. The source only requires a call when the target is not obvious [6a(5)]; always calling removes that judgement. The UI pre-selects the group being aimed at.
- **RUL-12** Open-table outcomes, given no foul [6a]:

| First contact | Potted | Result |
|---|---|---|
| Called group | Called group, with or without the other | Group assigned, turn continues |
| Called group | Only the other group | Loss of turn, table stays open |
| Called group | Nothing | Turn passes, table stays open |
| Other group | Anything except the eight-ball | Loss of turn, table stays open |

- **RUL-13** Groups are never decided on a foul [6a(6)].

### 4.3 Legal shots

- **RUL-14** A ball is "on" if it belongs to the player's group; the eight-ball is "on" only once that group was cleared before the shot. On an open table both colours are "on" and the eight-ball is not. ⚠ If the table is still open when both colours have all gone, which the source does not cover, the eight-ball is "on" for both players.
- **RUL-15** A legal shot first contacts a ball "on" and **then** either pots a ball or makes the cue ball or any object ball contact a cushion [6p].
- **RUL-16** A ball already touching a cushion does not satisfy RUL-15 by touching that same cushion [6h]. ⚠ We allow it once the ball has left that cushion after the first contact, so a cue ball played off a cushion may come back to it. A pocket's jaws count as cushion.
- **RUL-17** Hitting two balls simultaneously is legal if either is "on" [6q]. ⚠ Balls count as hit together, or as touching (RUL-16, RUL-18), when the gap is 0.05 mm or less, too small to see.
- **RUL-18** Touching balls: play away from **all** of them at ≥ 90°. If one is "on", initial contact counts as made, but the rest of RUL-15 still applies [6o]. The direction is that in which the cue ball sets off, squirt included. ⚠ On an open table, a player touching one group may instead play away and hit the other as their called group.
- **RUL-19** Potting at least one of your own balls legally continues the visit, even if opponent's balls drop too [6b, 6c]. Potting only an opponent's ball is loss of turn, not a foul [6d].

### 4.4 Penalties

- **RUL-20 Loss of turn:** the opponent plays from where the cue ball lies [6d].
- **RUL-21 Standard foul:** the opponent gets **one** visit with the cue ball placed **anywhere** [6e]. Fouls the simulation can detect: in-off, no legal shot, failure to play away from a touching ball, playing from outside baulk when required, and time foul if the shot clock is on. ⚠ On a legal break, playing from outside baulk is a standard foul, with a potted eight-ball re-spotted; on an illegal one RUL-6 applies instead.
- **RUL-22 Loss of frame** [6f]: potting the eight-ball on a foul; or while any of your group remained at the start of the shot, including potting both together. Neither applies on the break. Potting it on an open table after the break is also loss of frame (owner's ruling; the source is not explicit).
- **RUL-23** Potting the eight-ball legally wins, even if an opponent's ball drops on the same shot.
- **RUL-24 Stalemate:** by mutual agreement; re-rack with the original breaker [6g]. ⚠ That is whoever was first due to break the frame, even if RUL-6 changed who did.
- **RUL-25 Shot clock:** optional, off by default; 45 s, with one 15 s extension per player per frame [6j]. ⚠ Running out of time before the break counts as an illegal break.

### 4.5 Not implemented

Physical and conduct fouls that cannot happen on screen: push shots, double hits, jump shots, foot on floor, coaching, equipment, balls off the table, outside interference [parts of 6e, 6f, 6i, 6k, 6l]. "Deliberate" fouls [6f(1), 6f(5)] depend on intent, which software cannot judge; they score as standard fouls. The AI must never choose one on purpose. A player may concede.

- **RUL-26** The judge is one pure function returning the outcome, next state and a plain-English reason citing the clause. [RULINGS.md](RULINGS.md) is generated from it: a table of situations and rulings.

## 5. Web front end

- **UI-1** Top-down table to scale, with coloured balls plus a non-colour cue to tell groups apart.
- **UI-2** Aim by dragging, with fine adjustment by keyboard and numeric entry.
- **UI-3** Power slider, and a cue-ball face on which to pick the tip position, bounded by the miscue limit.
- **UI-4** Aiming guide: line to first contact and ghost ball. Predicting further is a toggle, off by default, since it would play the game for you.
- **UI-5** Animation replays the exact engine trajectory at real speed, with skip and replay.
- **UI-6** Always visible: whose turn, groups, balls left, required placement, and the reason for the last ruling.
- **UI-7** Drag placement for ball in hand, blocking illegal positions.
- **UI-8** Each seat is human or AI. Human shots are played exactly as entered by default, with an option to apply the same noise as the AI.
- **UI-9** AI work runs in Web Workers; the UI never freezes.
- **UI-10** Export and import a position as JSON, for reproducing bugs and analysing shots.

## 6. AI player

A search over simulated shots, not a language model or a trained network, so each choice can be explained and checked.

### 6.1 Execution noise

The player intends one shot and executes a slightly different one:

`executed = intended + noise(intended, skill, rng)`

With power fraction p = power / max power and spin fraction s = tip offset / miscue limit, each error is Gaussian, truncated at 3σ:

| Error | Standard deviation |
|---|---|
| Direction | σd · D(p, s) |
| Power (relative) | σp · D(p, s) |
| Tip offset, side and follow independently | σt · D(p, s) |

where **D(p, s) = 1 + kp·p² + ks·s²**. Starting values kp = 1.5, ks = 1.0 ⚠: a gentle centre-ball shot has multiplier 1, full power 2.5, full power with maximum spin 3.5.

| Skill ⚠ | σd (degrees) | σp | σt (mm) |
|---|---|---|---|
| Expert | 0.125 | 2% | 0.5 |
| League | 0.25 | 4% | 1.0 |
| Club | 0.45 | 7% | 1.7 |
| Beginner | 0.9 | 12% | 3.0 |

The expert direction and tip figures match those used in the computational pool tournaments; the rest are estimates. Stage 7 calibrates them against pot success rates you judge realistic.

- **AI-1** Variance must rise strictly with power and with spin.
- **AI-2** Noise depends only on the **stroke**. Long pots, thin cuts and tight pockets become harder on their own, because the same angular error is magnified by geometry. Adding extra noise for them would count difficulty twice.
- **AI-3** Tip error feeds through the physics: accidental side also causes squirt and throw, and big spin risks a miscue.
- **AI-4** All noise is seeded and reproducible.

### 6.2 Choosing the shot

> **Provisional.** The definition of "best shot" is parked until Stages 0–6 are done, then agreed with the owner before Stage 8. Nothing earlier may depend on it. AI-7 to AI-9 describe one candidate, not a decision.

Definitions to compare then:

- **Clearance:** the shot that starts the sequence most likely to finish the frame in this visit.
- **Frame win:** the shot giving the highest chance of winning the frame eventually, including safeties and what the opponent may do next.


- **AI-5 Generate** candidates: for each legal ball and pocket, direct pots, plus simple combinations and one-cushion escapes and safeties; each over a grid of power and spin.
- **AI-6 Screen** with a noiseless simulation, then a few noisy ones.
- **AI-7 Evaluate** survivors by Monte Carlo: simulate many noisy executions, judge each with the real rules, and average the value of the resulting positions. Spend more samples on the closest contenders, and use the same random draws for all candidates so comparisons are fair.
- **AI-8 Value** (frame-win definition) is the estimated probability of winning the frame, always from the shooter's viewpoint: 1 for a win, 0 for a loss, `1 − V(opponent)` when the turn passes. V starts as a hand-written estimate and is checked against AI self-play.
- **AI-9 Best shot** = highest expected value under noise, for whichever definition is agreed. The definition is a replaceable part of the evaluator. Report alongside it the pot %, foul %, uncertainty, and the shot a **perfect** player would choose.
- **AI-10** If the leading candidates cannot be separated statistically, say so.
- **AI-11** Also decides ball-in-hand placement, group calls, and whether to break after an illegal break.
- **AI-12** Default thinking budget 5 s per shot, adjustable. At the speed in PHY-20 that is over 10,000 simulations on one core.
- **AI-13** The AI plans with the noise *distribution* but never sees the actual draw used for its shot.

## 7. Quality

- **QA-1** Strict type checking, lint and all tests pass before any stage is called done.
- **QA-2** Every `RUL` item has at least one test named with its ID. Every `PHY-19` row is an automated test.
- **QA-3** Statistical tests use fixed seeds and stated tolerances.
- **QA-4** Never loosen a tolerance or edit a fixture just to pass a test; explain and agree it first.

## 8. Open questions

| # | Question | Default until answered | Needed by |
|---|---|---|---|
| Q3 | Can you measure an Apollo II: narrowest pocket openings, jaw radius, and the height of the cushion's contact edge above the cloth? | §3.2 values: owner chose these for Stage 3 | When possible |
| Q6 | How good is the "natural player"? | Club | Stage 7 |
| Q7 | What does "best shot" mean (§6.2)? | None: must be agreed | Stage 8 |

**Settled:** rules v2b (was Q1); rack colours as in RUL-2 (was Q2); a ball scores on the break once its centre passes the centre line (was Q4); black on an open table loses the frame (was Q5); table is the Rasson Apollo II; app is a static web page.

## 9. Sources

- International Eightball Pool Rules v2b, supplied by the owner. [EPA rules index](https://www.epa.org.uk/rules/) · [v2d](https://www.epa.org.uk/rules/international_2d.php)
- Rasson Apollo II: [Home Leisure Direct](https://www.homeleisuredirect.com/pool_tables/rasson-pool-tables/rasson-apollo-pool-table.html), [Liberty Games](https://www.libertygames.co.uk/store/pool_tables/slate-bed/apollo-ii/) (read through search extracts)
- [Dr Dave: physical properties](https://drdavepoolinfo.com/?p=2349)
- [Mathavan, Jackson & Parkin 2010: cushion impacts](https://dspace.lboro.ac.uk/2134/15087)
- [pooltool](https://github.com/ekiefl/pooltool) 1.0.1: equations in §3.4–3.5 were checked against its source
- [Computational pool noise model](https://yoavshoham.net/_files/ugd/a1a3b1_5964a39d807a4fce8768f64cb69d6b25.pdf)
- [IEPF byelaws: table sizes](https://www.wepf.org/adm_byelaws.php)

This project's network blocks the Dr Dave, Loughborough, Shoham and IEPF pages, so figures from those four come from search extracts and should be confirmed against the originals.
