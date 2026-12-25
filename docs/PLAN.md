# Build Plan

Each stage is small, leaves something working, and stops for **your** check before the next begins. Requirements are in [SPEC.md](SPEC.md).

To start one, type `/stage` (next unfinished) or `/stage 3`, ideally in a fresh session.

| Stage | Delivers | Status |
|---|---|---|
| 0 | Project skeleton | Not started |
| 1 | One ball moving correctly | Not started |
| 2 | Ball–ball collisions | Not started |
| 3 | Cushions and pockets | Not started |
| 4 | Full table, break, validation | Not started |
| 5 | Rules | Not started |
| 6 | Two-player game | Not started |
| 7 | Human error model | Not started |
| 8 | Shot evaluation | Not started |
| 9 | AI opponent | Not started |
| 10 | Best-shot analyser | Not started |

Stages 1–4 share a **Physics Lab** page: set up balls, enter a shot, watch it, read off the numbers. It is how you check the physics by eye, and it becomes the base for the game UI.

## Stage 0: Project skeleton
- **Build:** Vite, React, TypeScript strict, Vitest, linter/formatter, CI, folder boundaries from SPEC §2 enforced by lint. Scripts `dev`, `build`, `test`, `check`. Static build (ARC-1–3) with a GitHub Pages deploy workflow, so later stages can be checked in a browser without installing anything.
- **Automated:** `npm run check` passes locally and in CI; a deliberately illegal import (UI from physics) fails lint; the built files load correctly from a sub-path on a plain file server.
- **You verify:** `npm install && npm run dev` opens a page with an empty table drawn to scale. For the public link, you enable Pages once in the repository settings (Source: GitHub Actions); deploys then run from the default branch.

## Stage 1: One ball moving correctly
- **Build:** PHY-1–4, 6, 8–12: config, vectors, cue strike, sliding/rolling/spinning, squirt. Physics Lab v1.
- **Automated:** roll-out, rolling-distance and slide-time rows of PHY-19; pooltool fixtures for single-ball motion. (pooltool 1.0.1 pins a panda3d build missing from PyPI: install it with `--no-deps`, then its other dependencies with the released `panda3d`. Tested on Linux, Python 3.13.)
- **You verify:** in the Lab, a soft shot and a hard shot stop at believable distances (no cushions yet); topspin speeds up slightly after launch, screw slows sharply; the speed graph shows the slide-to-roll change.

## Stage 2: Ball–ball collisions
- **Build:** PHY-7, 13, 16–18: event engine, quartic solver, collisions with throw, unequal balls.
- **Automated:** stun rebound, 90° rule, conservation, symmetry and no-overlap rows; solver tested on grazing and near-miss cases; pooltool fixtures.
- **You verify:** same straight shot three ways: stun stops nearly dead, follow runs through, screw comes back. Half-ball contact deflects a rolling cue ball by roughly 30–35°.

## Stage 3: Cushions and pockets
- **Build:** PHY-14, 15: cushion model, jaws, potting. Answers Q3.
- **Automated:** rebound fixtures; mirrored shots; slow and fast shots at a grid of pocket entry points, with no ball ever escaping the table.
- **You verify:** right and left side visibly open or close the rebound angle; a ball near the jaw rattles when hit hard and drops when hit softly.

## Stage 4: Full table, break, validation
- **Build:** 16 balls, racking with tiny seeded gaps, break; PHY-19 complete, PHY-20 benchmark; tune coefficients. Answers Q2.
- **Automated:** 1,000 random full-table shots finish with no overlaps, escapes or energy gain; whole-shot pooltool comparison; benchmark reported.
- **You verify:** ten breaks look believable, and the measured speed table is acceptable. **Decision point:** if speed misses the target, choose between optimising, Rust/WASM, or a smaller AI budget.

> **Physics gate:** later stages rest on this. Play with the Lab until you trust it.

## Stage 5: Rules
- **Build:** SPEC §4 as a pure judge and state machine, no UI. Answers Q4.
- **Automated:** at least one test per `RUL` ID; random legal play for 1,000 frames always reaches a valid end state.
- **You verify:** read the generated scenario table (situation → ruling → clause) and flag anything you would referee differently.

## Stage 6: Two-player game
Two parts, each checked separately.
- **6a Shot controls:** UI-1–5. *You verify:* you can aim, set power and spin, shoot and replay comfortably.
- **6b Game flow:** UI-6, 7, 10; calls, ball in hand, re-rack choice, stalemate, concede, optional clock. *You verify:* play a full frame with someone, including a deliberate foul, and agree with every ruling.
- **Automated:** browser test that plays a scripted frame to the end.

## Stage 7: Human error model
- **Build:** SPEC §6.1; Lab "play this 200 times" view showing the scatter of outcomes and pot %. Answers Q6.
- **Automated:** AI-1–4; sampled spread matches the formula; fixed seed reproduces exactly.
- **You verify:** try shots you know from real life at each skill level and compare the pot % with experience. We tune until it feels right; the calibration table is saved in the repo.

> **Definition gate:** Stages 8–10 are provisional. Before Stage 8 we agree what "best shot" means (SPEC §6.2, Q7) and revise them to match.

## Stage 8: Shot evaluation
- **Build:** AI-5–8, 10 as a Node command: position in, ranked shots out.
- **Automated:** finds an obvious pot; prefers a safety when every pot is poor; never recommends an avoidable foul; more samples narrow the uncertainty.
- **You verify:** about ten set positions, rendered with the top three shots each. Do you agree with the choices?

## Stage 9: AI opponent
- **Build:** AI-9, 11–13, UI-8, UI-9: AI seat in the game, in workers. AI v AI mode.
- **Automated:** 200 AI v AI frames finish without errors; a higher skill level beats a lower one; the value estimate is compared with actual results.
- **You verify:** play it at two skill levels. It misses believably, more often on hard-hit and heavy-spin shots.

## Stage 10: Best-shot analyser
- **Build:** set up or import any position, pick a skill level, get the ranked shots with pot %, foul %, uncertainty and outcome scatter, next to the perfect player's choice.
- **Automated:** results reproducible from a seed and stable between runs.
- **You verify:** find a position where the best shot changes with skill level, and the explanation makes sense. **This is the project's goal.**

**Possible later work:** multi-shot clearance patterns, fitting the error model to recorded real shots.
