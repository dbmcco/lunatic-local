# Keep the next long turn warm — 21 Dec 2026

The model can hold a long history and still evict it a moment before it is
needed. At capacity the old choice looked at last use, even when a live
follow-up was already waiting. This branch breaks that tie by the cost of
re-reading. No larger model, context setting or bank pool.

## One eviction, eight possible ages

Fill eight eligible banks. Three conversations and an editor have queued
continuations of 32 new tokens each, after 51,000, 33,000, 18,000 and 4,000
saved tokens. The other four are idle. A ninth history finishes a read and
needs one bank. Repeat independently with each bank oldest.

| Work to read in those four continuations | Prior | Candidate |
|---|---:|---:|
| 51k history oldest | 51,128 | 128 |
| An idle history oldest | 128 | 128 |
| Sum over eight age rotations | 107,024 | 1,024 |

This deliberately forces contention. Four rotations improved, four were
identical. This is **not** a throughput, time or production hit-rate result.
The focused Rust regression checks the 106,000 avoidable tokens. A separate
CPU replay ran the actual selector source with synthetic token arrays and
16 checkpoints per history against the previous selector from 140b646. It
also rejected stale backing tokens and an exact hit without required logits.
With the probe off, the old and new eviction choices agreed on 393,216
eight-bank configurations (all class/lease masks × three live positions ×
two request classes, equal ages included). No Metal inference in this trial.

Reproduce the policy checks with:
`cargo test --locked --offline --features metal -p model --lib bank_class_tests`.
The isolated worktree's ignored target/rotate.rs and target/residency.rs
are one-off replay harnesses, not library code or required dependencies.

## The limit: a changed opening

A separate CPU tokenizer experiment used the memory derivation template
and twenty synthetic facts. For two 8,887-token requests a minute apart,
placing the timestamp first left 649 matching tokens. Keeping identical
background first and the timestamp immediately before the new turn yielded
8,849. Changing the first fact instead reduced the second layout to 643.
These are common token counts, not proven restores. A matching checkpoint
must exist. Reordering prompt data also requires answer-quality tests;
no caller or production prompt was changed.

## Hardware follow-up

After the running stability check and with exclusive GPU access, run
`qwen4_full_banks_keep_the_waiting_history_and_match_cold_output` in the
qwen4_q4km integration suite with a confirmed GPU (the toy fixture skips
when unavailable). It forces a fifth history into four banks, checks the
oldest continuation is cold for the control, and requires a warm restore
and identical generated tokens in the candidate. Then repeat the mixed
trial from trial.md with eight full banks, rotating the oldest, including
idle controls and changed-prefix misses. Record entry restore, first
content, worst gap, completion, cancelled requests and exact answers.
Reject a faster result that loses reader progress or output parity.
