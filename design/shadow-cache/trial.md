# An eviction experiment, not a serving change

23 Dec 2026. Run from the trial worktree with Node 26:

    node scripts/lane-checks/shadow-trial.ts
    node --test scripts/lane-checks/shadow*.test.ts

## What the comparison says

Start empty. First read one 200000-token history, then seven distinct
1736-token histories. Both eight-bank controls pay 212152 tokens to warm up.
Restart that experiment separately for each row. Count only the input not
restored **after** warm-up, not elapsed time. Both use least-recently-used
replacement; only admission differs. The second policy skips a new terminal
when full until that terminal is requested again in the same epoch.

| Scored arrivals, eight fixed banks | Always admit | Wait for repeat |
|---|---:|---:|
| Original eight again | 0 | 0 |
| One new short read, then original long | 201736 | 1736 |
| Seven new short reads, then original eight | 224304 | 12152 |
| A different 200k history twice | 200000 | 400000 |
| Reset, then original long | 200000 | 200000 |

The one-off and switch cases flip the advantage by 200000 tokens. A ninth
bank removes both differences, but not the seven-read scan. Seven banks
already produce divergent warm resident sets. These are constructed tests
of behavior, not frequencies or a recommendation to install either policy.
The reset is an independent operation, not an eviction choice. A reader
with a lease is active work, not an idle candidate.

## What a ghost can and cannot tell us

Each point represents exact compatible state, including recurrent state,
not a token count alone. The trace carries only positive, trace-local IDs
and offsets. The two ghost sets remember seen points within this epoch
and across all epochs. After lookup a read contributes to both sets even
if admission is refused. Missing reuse can therefore reflect bypass or
capacity, not necessarily a mistake. The post-reset gap is relative to
unlimited history. Unknown includes both changed input and unobserved
checkpoints. Never sum individual lost opportunities as feasible savings.

A partial calibration against the prior synthetic mixed run (private
target/maintenance-1223-1110/mixed.jsonl, 31 reads): serialize in fixture
report order. Give each short desk one distinct terminal ID. Model the
original and edited reader as two terminals sharing the *observed* 98317
checkpoint, not their 99896 common tokens. At eight banks both controls
match all 24 post-prime cached counts, but miss five 23-token prime hits
(115 tokens). This is an accounting check with a supplied restore point,
not a held-out prediction. The real trial overlapped reads; this replay
does not. No live text or production identities went into it.

## Next evidence before a live choice

1. In an isolated synthetic build, observe exact save, reuse, bypass,
   lease, release, invalidation and reset events at the bank and anchor
   boundaries. Distinguish a live lease from a completed history. Keep
   opaque, per-run checkpoint identities and lengths only; no diff-token
   windows. Capture actual admitted checkpoints separately from possible
   checkpoints, so today's decisions don't predetermine the alternatives.
2. Replay the incumbent first. Reconcile every hit and discrepancy,
   including the 23-token openings, a writer, a middle edit and a reader
   interrupted by an image. A reset of leased state needs its own test.
3. Then compare fixed memory budgets on later, unseen arrivals, including
   phase changes. Price the marginal suffix from measured service and
   restore costs by position. Charge tracing and copying; measure the
   delay for short callers separately. No model training or SSD tier yet.

Core: 87 lines. Trial driver: 33. Tests: 95. The card is provisional.
