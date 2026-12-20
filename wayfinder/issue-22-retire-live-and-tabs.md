# Issue #22 — Remove Gemini Live and the two tabs

[GitHub issue #22](https://github.com/DiogoVazTavares/starling/issues/22) covers
steps 5 and 6 of the [build plan](BUILD-unified-interview.md).
Use the [deletion list in ticket 024](tickets/024-migration-retire-tabs-and-live-api.md#delete-live--tabs--dual-mode-shell).

**Historical checklist.** [PR #31](https://github.com/DiogoVazTavares/starling/pull/31)
completed the removal. See the [validation record](issue-22-validation.md) for the
original checks and the [results for issue #32](https://github.com/DiogoVazTavares/starling/issues/32#issuecomment-7890673808)
for the successful microphone retest.

## 1. Keep the parts that the current interview uses

- [ ] Move `packages/client/src/seniority/ReportScreen.module.css` to
  `packages/client/src/EndReportScreen.module.css`. Update the import in
  [EndReportScreen.tsx](../packages/client/src/EndReportScreen.tsx).
- [ ] Keep `App.module.css`. [SessionRun.tsx](../packages/client/src/SessionRun.tsx)
  uses it for recording, review and feedback.
- [ ] Keep `FRAME_FAMILIES` and `ANTI_SIGNALS` from `packages/server/src/seniority-rubric.ts`.
  [reportRubric.ts](../packages/server/src/reportRubric.ts) uses both for audio reports.
- [ ] Keep all five scenarios in the [seniority question bank](../packages/bank/src/seniority.ts).
  They already cover all five entries in the old `SEED_BANK`.

## 2. Remove the old client

Paths in this section start at `packages/client/src/`.

- [ ] Delete `AppShell.tsx` and `AppShell.module.css`. Delete the old drill files
  `App.tsx` and `usePracticeSession.ts`. Keep `StarlingApp.tsx` and `useSession.ts`.
- [ ] After the CSS move, delete the rest of `seniority/`. This removes
  `SeniorityMode`, `useInterviewSession`, `liveSession`, the conversation, start and
  report screens, the token client, the transcript types and the storage code.
  Leave existing user data in `starling.seniority.sessions` untouched.
- [ ] Delete `audio/pcm.ts` and `audio/pcm.test.ts`. Remove the unused
  `base64ToBytes` function from `audio/base64.ts`. Keep `bytesToBase64`,
  `useRecorder.ts`, `wav.ts` and `wav-encoder.ts` for WAV uploads.
- [ ] Remove obsolete Live comments from `StarlingApp.tsx` and `audio/base64.ts`.
- [ ] From the repository root, run `npm uninstall @google/genai -w @starling/client`.
  Check the client manifest and `package-lock.json`. The server still needs the SDK.

## 3. Remove the old server routes

Paths in this section start at `packages/server/`.

- [ ] In `src/index.ts`, remove `POST /api/live-token`, its import and the Live
  configuration comments. Delete `src/interviewer.ts`. Remove `GEMINI_LIVE_MODEL`
  and `GEMINI_LIVE_VOICE` from `.env.example`.
- [ ] Remove the old transcript route `POST /api/seniority-report` and its imports.
  Delete `src/seniority.ts`. Remove the transcript types, prompt and schema from
  `src/seniority-rubric.ts`. Keep the two constants from step 1.
- [ ] Keep the Hono routes for `/api/health`, `/api/feedback`, `/api/pick-follow-up`
  and `/api/end-report`. The last route already handles seniority audio.

## 4. Check the build and routes

Run these commands from the repository root. All three npm commands must pass.
The search must return no matches.

```sh
npm run check
npm test
npm run build -w @starling/client
rg -n 'AppShell|SeniorityMode|useInterviewSession|ConversationScreen|liveSession|mintLiveToken|live-token|seniority-report|GEMINI_LIVE_|WebSocket|starling\.seniority\.sessions' packages/client/src packages/server/src packages/server/.env.example
```

Set `GEMINI_API_KEY` in the server environment as described in the
[setup instructions](../README.md#running-it). Start each process in a separate terminal.
Use the built client for these tests. The Vite development server opens its own
WebSocket for automatic reloads.

```sh
npm run dev:server
npm run preview -w @starling/client
```

Check the default server port. Expect HTTP 200, 404 and 404 in that order.

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8787/api/health
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:8787/api/live-token
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:8787/api/seniority-report
```

## 5. Test the interview with a microphone

Open the local preview URL. Allow microphone access. In the browser's Network
panel, enable **Preserve log** and reload the page. Check that **Choose a session**
appears without tabs. Use a fresh network log for each test.

| Test | Actions | Pass condition |
| --- | --- | --- |
| Behavioral drill · Practice | Record an answer. Select **Stop**. Play it back, select **Re-record**, record again and select **Submit for feedback**. | Only the submitted recording goes to `/api/feedback`. Feedback appears. **Try again** returns to the same question. |
| Behavioral drill · Simulation | Record an answer and select **Stop**. | The app sends the recording to `/api/feedback` immediately. It skips review and shows feedback. **Back to start** returns to the profile list. |
| Full senior loop · Practice | Complete all eight trees and any follow-ups. Use **Submit answer** for each recording. | `/api/end-report` succeeds. The summary appears first. The report includes three behavioral reviews, three technical reviews and one seniority section for both seniority trees. **Start another** returns to the profile list. |

- [ ] Neither drill sends a request to `/api/end-report`.
- [ ] In each test, check **WS** for zero WebSocket connections. Check **All**
  for zero Live token requests and zero direct calls to Gemini from the browser.
  HTTP requests to `/api/pick-follow-up` are valid when a question has follow-ups.
- [ ] Record the tested commit, check results and outcome of each test. Leave a
  test open if the microphone, API key or service quota prevents completion.
