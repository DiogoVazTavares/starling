# Issue 22 validation

The removal and this record merged in [PR #31](https://github.com/DiogoVazTavares/starling/pull/31).

On 2026-12-20, both Behavioral drill modes and Full senior loop passed the microphone
retest on commit `7a0eac0`. See the [results for issue #32](https://github.com/DiogoVazTavares/starling/issues/32#issuecomment-7890673808).

## Original test

Test date: 2026-12-15.
Tested base commit: `9cc66987c1c085e8f6a65d95e6f54874ec68fac7`.
Tests used the working tree with the Issue 22 changes. These changes are not committed.

## Code and route checks

| Check | Result |
| --- | --- |
| `npm run check` | Pass: client format, lint and types; server and bank types. |
| `npm test` | Pass: 26 client, 3 bank and 24 server tests. |
| `npm run build -w @starling/client` | Pass. |
| Required search for retired symbols, routes and storage key | Pass: no matches in client source, server source or server `.env.example`. |
| `git diff --check` | Pass. |
| `GET http://localhost:8787/api/health` | 200. |
| `POST http://localhost:8787/api/live-token` | 404. |
| `POST http://localhost:8787/api/seniority-report` | 404. |

The server ran with `npm run dev:server` on port 8787. A server API key was
configured. The client ran with `npm run preview -w @starling/client` on port 4173.
The client manifest and lockfile no longer list the Gemini SDK as a client
dependency. The server still lists it.

## Browser checks

The built client showed **Choose a session**, four profiles and no tabs.
After a reload, the browser network log contained only the page, its JavaScript
and its CSS. No WebSocket, Live token or direct Gemini request appeared in this
startup check. The console had no errors.

Microphone access could not be established in the test browser. The browser
permission query returned `denied`. A direct audio access request then exceeded
the browser tool's 15-second limit. No recorded answer was submitted.

| Interview test | Result |
| --- | --- |
| Behavioral drill, Practice | Open: microphone access blocked completion. Playback, re-record, feedback and retry still need a spoken test. |
| Behavioral drill, Simulation | Open: microphone access blocked completion. Immediate submission, feedback and return to start still need a spoken test. |
| Full senior loop, Practice | Open: microphone access blocked completion. All eight trees, follow-ups, report sections and return to start still need a spoken test. |

For each open test, use a fresh network log with Preserve log enabled. Check for
zero WebSocket connections, zero Live token requests and zero direct Gemini calls.
For both drills, also check that no request goes to `/api/end-report`.
The startup check and automated tests do not close these spoken tests.

The old session storage data was not read, changed or cleared.
