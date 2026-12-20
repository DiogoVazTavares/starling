# Build — unified Starling interview

Implementation handoff for [`map-unified-interview.md`](map-unified-interview.md). Spec tickets
018–027 are **closed** (decisions written). This doc tracks **code** — what is done, what to build
next, and what waits until after v1 ships.

> **Do not follow** [`BUILD-seniority-mode.md`](BUILD-seniority-mode.md) — that path (two tabs +
> Gemini Live) is superseded.

## §1 — Implementation roadmap (do now)

All six steps are complete. The next task is to [expand the technical question bank](https://github.com/DiogoVazTavares/starling/issues/33).

| # | Status | Work |
|---|------|------|
| 1 | Done | [Monorepo and question bank](tickets/027-monorepo-packages-layout.md) with 21 behavioral, five technical, and five seniority trees. |
| 2 | Done | [Unified session flow](tickets/020-unified-session-flow-ux.md) with four profiles, Practice and Simulation, session progress, and early exit. |
| 3 | Done | [Follow-up selection](tickets/021-ai-follow-up-picker.md), answer retention, scoring, and session summaries. |
| 4 | Done | [End reports](tickets/022-unified-end-report-contract.md) for all three multi-question profiles. Behavioral drill gives feedback after each attempt. |
| 5 | Done | [Live and the old tabs removed](https://github.com/DiogoVazTavares/starling/pull/31). |
| 6 | Done | [Microphone verification](https://github.com/DiogoVazTavares/starling/issues/32#issuecomment-7890673808) passed for Behavioral drill in Practice and Simulation and for Full senior loop. |

### Checks

```sh
npm install
npm run check
npm run test
npm run dev:server   # :8787
npm run dev:client   # :5173
```

## §2 — Post-implementation (after §1 ships)

These tickets can proceed now that v1 verification is complete.

| Order | Ticket | What |
|-------|--------|------|
| A | [#33 — Enrich and expand technical question trees](https://github.com/DiogoVazTavares/starling/issues/33) | Bigger technical pools + more `tech-*` trees so sessions do not repeat the same five |
| B | [#34 — Persist unified interview sessions](https://github.com/DiogoVazTavares/starling/issues/34) | Extend [010](tickets/010-persist-attempt-history.md) for multi-part sessions + end report in `localStorage` |
| C | [#35 — Author behavioral follow-up pools](https://github.com/DiogoVazTavares/starling/issues/35) | Follow-ups on the 21 behavioral trees so Culture-fit / Full senior loop can probe STAR answers |

**Still fog (not ticketed):** JD-driven profiles, `system-design` category, live coding segment,
follow-up pool authoring guide, deployment, attempt trends UI.
