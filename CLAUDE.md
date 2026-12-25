# English eight-ball: simulator, game, AI

Goal: find the best shot for a player with realistic human error. "Best" is undefined until Stage 8 (SPEC §6.2); don't assume a definition.

Ships as a static web page: no server, no run-time network calls, no `SharedArrayBuffer`. Keep it host-neutral (Cloudflare Pages or similar); don't add deployment or publish it.

- `docs/SPEC.md`: what to build, with requirement IDs. Source of truth; read only the sections your stage cites.
- `docs/PLAN.md`: staged build and status. Work on one stage at a time, then stop for the owner to verify.

## Commands (exist from Stage 0 onwards)

- `npm run check`: types, lint and all tests. Must pass before a stage is done.
- `npx vitest run <path>`: one test file. Use while iterating.
- `npm run dev`: app and Physics Lab.

## Rules that are easy to break

- `src/physics`, `src/rules`, `src/ai` are pure: no DOM, React, clock or `Math.random()`. Pass in a seeded RNG.
- Imports go one way: physics ← rules ← ai ← ui.
- The physics is deterministic. Human error is applied to the `Shot` before simulating, never inside the engine.
- SI units and radians everywhere except UI labels.
- The cue ball is smaller and lighter than object balls. Never assume equal R or m, and note the contact distance is `2√(R₁R₂)`.
- Physical constants live only in the physics config.
- Never loosen a tolerance or regenerate a fixture just to make a test pass. Explain the discrepancy first.
- Name tests after requirement IDs, e.g. `RUL-15: …`.
- If the spec is wrong or ambiguous, raise it and update the spec in the same change. Don't silently diverge.
- The repo is public: paraphrase the official rules, don't paste them.
