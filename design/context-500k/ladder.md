# Context ladder — private measurement plan, 22 December

The 120k mixed control passed once. The cold 250k and its exact repeat
failed the same **check**, not necessarily for the same reason. The edit
passed. No output text was retained. Do not reconstruct a cause from length.

## Decisions

The owner controls the maintenance window and acceptable latency. No outage
on a timer, no parallel model, no production changes. One operator picks
the next measurement from the evidence, weighs quality and decides which
one factor to change. The local Qwen4 reader sees only the synthetic
register and its own exact state. No external judge. The existing test CLI,
Tessera grant, reported usage and cancellation apply. Code checks the
contract, not meaning. Keep 32 output tokens, zero temperature and strict
trimmed equality. For the reader only, count ASCII digit runs and, only
when there are exactly three, compare each whole run at its expected
position. Save booleans, never reply text. Extra words with the right three
numbers still fail. Report the cold cache count separately; any prefix
hit invalidates the cold measurement.

## Sequence, not automatic promotion

- Keep the existing 262144 × 8 resident build and the original register.
  Next cold inputs: 160k, 200k, 225k and 250k. On a miss pick an intermediate
  length between the last success and the miss (e.g. 140k after a 160k miss).
  Use 1k steps where useful, not a binary search proof. Recheck misses.
- One fresh process per case. Solo measures a fresh read, identical repeat
  and middle edit. Mixed adds seven warm controls, concurrent probes and
  revisits. No credit for a cold pass alone. Compare timing to the 120k
  control including bystander stalls. Verify overlap from server evidence.
- At a break, hold length, model, history count and settings fixed. Run the
  same two inputs in reverse order in a fresh process. Only the middle
  code differs: what was an edit is now cold, and vice versa. If only the punctuation differs,
  test an explicit reply template separately. If a value differs, vary the
  location of that fact before changing attention or KV precision. If only
  restores diverge, compare the same revision cold. No retries hidden in
  the runner. Confirm any improvement in both directions, then repeat mixed.
- Above a confirmed 250k, first measure larger-window memory and repeat
  a matched control. Candidate inputs 275k, 300k, 350k, 375k, 400k, 450k,
  500k, refining around observed failures. Use 393216 then 524288, subject
  to separate memory preflight. Compare resident elastic vs stock auto
  under the original plan. No promise that either fits. A CLI input limit
  is not a hardware limit. Keep direct, gateway and Pi results separate.
- Report highest observed cold, exact, mixed and end-to-end results separately.
  Before recommending a client limit also test growing coding histories,
  cancellation and realistic competing sessions. Stop for resource trouble,
  failed measurement or live impact. Restore service before the next decision.

## Operator notes and offline evidence

The existing 900 s per-request deadline remains in force below 500k;
only the existing 500k case gets 1800 s. A timeout is a measured failure,
not a reason to raise the deadline. The 131072 process remains a 120k
control only. Adjacent larger windows share one matched input (250k or
375k). The schedule does not change any model, server or client limit.

Use `node scripts/lane-checks/context.ts prepare 262144 160000 "$GGUF" original`
for CPU preparation. The optional final argument is original or reverse;
omit it to reproduce the prior ordering. Preparation reports the input
coordinates only; order is applied at measurement. Never run the two orders
back to back on the same server. Reverse is a matched edit control, not an
independent generalization test.

On 22 December, offline only: 51 Node checks passed, as did TypeScript
and three Rust tests, including token-for-token HTTP rendering at 11 sizes
in both register states. The CLI preparation verified 160k both orders,
200k, 225k, 250k reverse, 275k and 500k. At 160k the zero-based fact
positions are 8009 / 79882 / 151755 and the identical prefix is 79886.
No inference, timing or recall is established by these checks.

Window planning estimate only: scaling the prior 250k solo cold + edit
times by 160/250 gives (333 + 184) × 0.64 ≈ 331 seconds per case before
load, other histories and recovery. Allow about 20 minutes for the pair,
including time to restore. This is not a prediction of linear scaling.
At 19:55 ET (UTC-05:00) production had 74 requests in the preceding hour,
longest interval without an arrival 136 seconds. Wait for coordinated use.

## Changed-answer follow-up — separate latency diagnostic

The operator compares a fixed three-message input on two independent fresh
servers. In append-cold send only that transcript. In append, first read the
unmodified register, then repeat, then send the same transcript. Its first
message is the register, its second the canonical prior assistant answer,
and its third a user amendment to the middle code plus the original question.
Reverse swaps which code is current. The canonical answer is synthetic in
both arms. No live answer text is persisted. The local reader decides what
the updated codes are; code checks strict answers and token accounting only.

Per the design challenge, measure the two HTTP-rendered token sequences
including chat framing. Report the literal common input prefix, not just
the UTF-8 or user-text prefix. Require zero cold hits and full repeat.
For warm append compare actual reuse to that shared input prefix. Anything
short is a miss; anything above it needs attribution to generation state.
Neither is credited as the matched prefix case. Hold weights, math, anchor
settings, chunk size and history count constant. Keep the original middle
edit separate. The prior answer is visible and the new value is recent;
this cannot prove long-range recall, change a length gate or replace mixed.

CPU check: `node scripts/lane-checks/context.ts prepare-append 262144 200000 "$GGUF" original`
and repeat with `reverse`. Measurement modes `append-cold` (one request)
and `append` (fresh, repeat, follow-up) are for separate, coordinated
test processes only. A pair uses the same order and settings. Do not mix
the two orders when computing a time difference. Standard solo and mixed
retain their original middle edit. No client duration limit has changed.
The final append evidence row reports uncached tokens and shared input
separately. Read strict matches, cache counts and per-phase time as well.

### Distinguishing two candidate boundaries

The design challenge asked for an exact prefix check and attribution.
Qwen4 can save a GenEnd as well as a PromptEnd, and can prefer the longer
eligible prefix (qwen4_gpu.rs:5032–5127, 6270–6272, 7909–7911).
The streaming chat route reports a cached count, not the nonstreaming
prefix headers (http.rs:3628–3640, 3727–3737). The end of the synthetic
assistant text in the next HTTP input is a second *candidate* boundary,
not the observed generation state. Compare signed cache offsets with both.
Never silently accept extra credit or label a hit as GenEnd on count alone.
For each independent cold/warm pair compare the final JSON body digest,
base size, order, effective server flags and process freshness. A digest
mismatch invalidates the pair even if the two counts match. Code records
only counts and the synthetic body digest, the operator judges the pair.
