# Two clocks on one model — local trial, 21 December 2026

## What we know

From 08:00 to 16:55:28 ET (UTC-05:00), across builds and restarts, 19 of 25
`python-httpx/0.28.1` generation completions with prompts ≥40,000 tokens ended
with a disconnected caller and no generated token. These are attempts, not
unique conversations. All ten ≥51,000 did so. Seven of those ten recorded
at least 60 seconds **in the reported segment alone**. The six long successes
took 55.703–59.396 s and generated 33 tokens. This is not a post-cutover rate.

Memory derivation is the first caller to test. 540/557 non-disconnected
httpx completions had a memory HTTP 200 within ±300 ms; those are nearest
timestamps, not joined request records. The production tokenizer and Qwen4
renderer with the derivation system text and synthetic turns gave a 627-token
base and a 649-token shared prefix when the minute changed. Eleven of the
19 disconnects reported one of those exact lengths. A match cannot prove
which caller cancelled. Do not count malformed JSON or a shutdown as a timeout.

One successful SystemOne request on the running build took 9.382 s at the
client and reported 221 ms inference. The remaining time was not measured
as queue wait. Another probe had no answer by 30 s. Neither is a percentile.

## Local changes

Qwen4 text decisions from both endpoints use the generation worker, not a
second lock race. Only a real token sequence can earn a cache hit. Independent
branches count as extra work even on an exact shared-state hit. Existing
slicing, hold and admission rules apply. Decision scoring itself is not sliced.
Other backends and images keep the original path. Compare `queue` and
`inference` durations in Server-Timing; SystemOne still returns `total`.

For text generation, `wall_ms` on completion or after a progress drop starts
at original admission, before any requeue. `max_new` includes tokens already
written across slices. The fairness clock alone restarts on progress.
`total_ms` retains its prior meaning. Neither number includes a client's
pre-admission work. A disconnect observed by the server may lag the deadline.

## Trial order — nothing activated

1. Keep the running instance untouched through the stability check, no earlier
   than 22 December 16:35:18.801 ET (UTC-05:00), and verify no restart or
   competing GPU user. An isolated port alone does not isolate the GPU.
2. In an exclusive window, run the two live HTTP fixtures and the upstream
   parked-generation fixture on their own branches. Compare the installed
   build and candidate with the same synthetic long reads, short decisions
   (both APIs), and writer. Include a cancelled waiter, a held writer,
   multi-question and one-option cases. Check answers, first cache credit,
   wait, caller wall time, and the resumed reader. Reject a latency win that
   loses an answer, a writer checkpoint or reader progress.
3. Separately confirm a derivation timeout from the caller, including effective
   configuration; 60 s is the source default, not a verified process value.
   The derivation-only trial setting is `PAIA_MEMORY_DERIVE_DEADLINE_S=90`.
   The existing D6 override leaves 30 s of the nominal 120 s claim for other
   work; pre-call reads and settlement share that time. Verify actual claim
   lifetime, not just model time. Restore the prior setting if claims overlap
   or other traffic regresses. Do not change curation, the shared 20 s default,
   or the five-attempt policy. Do not replay real conversations.

Offline: 13 isolated client tests passed. A mocked HTTP transport and simulated
clock exercised the actual deriver and route: 59.396 s fit both budgets,
62.458 s fit only 90 s, and 91 s fit neither. This checks policy, not whether
a disconnected request would have finished. No client setting was changed.

## Review checks

- The first scheduling review timed out. A second flagged a disconnect during
  engine acquisition. In `drain_generation_queue`, acquisition precedes
  `pop_next`, and the common `!item.live()` branch precedes both dispatches.
  There is no second engine acquisition in `DecisionWork::run`. The focused
  regression now checks both cancellation and closed reply after selection.
  In-flight cancellation is cooperative, not an instantaneous GPU interrupt.
- The upstream reviewer questioned invalidation during re-serialization.
  In `save_prefix_ckpt_exact`, that path already excludes a pinned live bank;
  the eviction path also excludes those banks. A pure extension only appends
  beyond existing histories. A save matching a held slot skips rewriting it.
  The hardware churn test remains necessary.

## Verification before hardware

- Local scheduler: 189 passed in the Metal-enabled offline selection, one
  ignored and two live HTTP cases filtered. Separately 105 portable unit
  tests passed. Dual-feature check, Metal release build and Metal workspace
  test compilation passed. Counts overlap between feature sets.
- Client: `pytest --noconftest -p no:cacheprovider -q tests/test_derivation_deadline.py tests/test_model_lane.py`
  with isolated environment and file loading disabled; no database or live HTTP.
- Upstream-only branch: `pr/park-ownership`, one commit `ad4be49` on
  `3657226`, the upstream HEAD checked on 21 December. Public draft in
  `upstream.md`; do not submit the scheduler branch.
