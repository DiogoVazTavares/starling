# Adaptive follow-ups in Frontend technical interviews

[Issue 27](https://github.com/DiogoVazTavares/starling/issues/27) reported 19 to 25 seconds
per Gemini selection, three timeouts and a quota error during the report. The old server
stopped waiting after 25 seconds. The available logs cannot identify the cause of those delays.

## Live comparison on 15 December 2026

I used two synthetic English recordings of answers to the same browser question. One answer
explained DNS and expressed uncertainty about first paint. The other explained painting
and expressed uncertainty about DNS. Each configuration received the same two WAV files.
The original prompt ran with the local scoring model. The two other configurations used
the shorter prompt and asked for only the question ID. Automatic retries were off.

| Picker configuration | First paint gap | DNS gap | Correct topics |
| --- | ---: | ---: | ---: |
| 3.5 Flash, original prompt and default thinking | 6.64 s | 7.86 s | 2 of 2 |
| 3.5 Flash, revised prompt and minimal thinking | 10.95 s | 4.25 s | 2 of 2 |
| 3.1 Flash-Lite, revised prompt and minimal thinking | 2.98 s | 2.30 s | 2 of 2 |

An earlier short prompt led 3.5 Flash to select the same required question twice. Flash-Lite
selected resource loading and DNS. The revised instruction tells the model that Starling
reserves room for required questions. Both models then selected the intended topics.
The comparison used a 25-second deadline. One 3.5 Flash response exceeded the new 10-second
deadline. Two samples per configuration cannot establish general quality or typical latency.

## Complete live session

The server processed 18 synthetic answers in six trees. The topics were work ownership,
browser navigation, REST, HTTPS, CORS and the event loop. I used the same configured
3.5 Flash model for all report calls. Times exclude browser audio conversion and transfer
between the browser and Starling.

- Seven live Flash-Lite choices took 2.31 to 4.85 seconds each. Median time was 2.75 seconds.
  Total selection time was 21.38 seconds. No calls timed out or used the fallback.
- Five choices were mandatory. Six more decisions ended a tree at the depth limit.
  All required questions appeared once. No question repeated.
- The model probed impact, first paint and certificates. For CORS, the candidate mentioned
  preflight but the model asked about purpose and enforcement. A relevant gap can still be missed.
- Five technical scores took 11.16 to 65.04 seconds in parallel. Seniority scoring took
  82.49 seconds and returned three question rows and three evidence tiers. The score-only
  summary took 9.91 seconds. The full report took 92.42 seconds after the final answer.
- The session used 14 Gemini calls. The original issue described 19. The live recordings
  differed between the two runs. I did not grade the coaching against a human assessment.

## Matched replay

I replayed the same 18 answers and question sequence through commit `d9cfd4f` and the new
code. A simulated provider took 25 ms per call and returned the recorded choices and fixed
score data. The first summary failed. The retry started immediately.

| Measurement | Original | Adaptive picker |
| --- | ---: | ---: |
| Follow-up calls | 12 | 7 |
| Technical, seniority and summary calls | 5 + 1 + 1 | 5 + 1 + 1 |
| Total before retry | 19 | 14 |
| Extra calls for the summary retry | 7 | 1 |
| Total selection time | 342 ms | 198 ms |
| Report time including retry | 110 ms | 115 ms |

The reports matched exactly. Hashing and validation add overhead. The simulated report
did not finish faster, although the retry avoided six audio calls. The automated tests also
cover invalid scores, HTTP 429, cancellation, network errors and required questions.

## Operation

Use `GEMINI_PICKER_MODEL` and `GEMINI_PICKER_THINKING` to change selection independently
of `GEMINI_MODEL`. The defaults use [Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite)
with [minimal thinking](https://ai.google.dev/gemini-api/docs/thinking). Set thinking to
`default` to omit the setting. The browser allows ten seconds for the picker request,
including the upload. A timeout selects a question locally. Ending the session cancels the request.

Sum `calls` by stage in server `[gemini]` entries. Check `outcome` for timeouts and limits.
Browser `[interview]` entries show conversion time, encoded size, request duration, status
and elapsed time to the next question or report. Final elapsed time includes manual retries.
These logs exclude recordings, question text, answers and provider messages.

Keep the tab open after a report failure. The browser holds the submitted recordings.
The server keeps up to 128 validated results in memory for up to 24 hours. Results can
contain evidence quotes. Cache keys use a hash of the stage and input. A restart or eviction
removes the result. A daily request limit pauses the affected model until
[midnight Pacific time](https://ai.google.dev/gemini-api/docs/rate-limits). Other HTTP 429
responses use the provider's retry interval or a 60-second default. Report retries are manual.
