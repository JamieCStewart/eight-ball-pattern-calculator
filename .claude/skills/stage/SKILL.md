---
name: stage
description: Build one stage of docs/PLAN.md and stop for the owner to verify. Use when asked to start, continue or build a stage.
argument-hint: "[stage number]"
disable-model-invocation: true
---

Build stage $ARGUMENTS of `docs/PLAN.md`. If none is given, take the first one not marked Done.

1. Read that stage and the spec sections it cites. If an earlier stage is not Done, say so and ask before going on.
2. If an open question in SPEC §8 is needed by this stage, ask it now, offering the listed default.
3. Set the stage to "In progress". Write tests for its requirement IDs alongside the code. Stay within the stage.
4. Run `npm run check`. For anything visual, open it in a browser, look at it, and send the owner a screenshot.
5. Set the status to "Awaiting verification", commit and push to the working branch.
6. Report: what works, measured numbers against the acceptance criteria, any failures or deviations, and the "You verify" steps with exact commands. Then stop.

Only mark a stage "Done" once the owner says it is verified.
