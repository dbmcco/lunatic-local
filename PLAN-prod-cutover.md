# Production cutover: lunatic 8099 onto v0.5.10

Started 19 Dec 09:55 ET (UTC-05:00). Owner: Avery. Read `NOTES-upgrade-2026-12-19.md` for how we got here.

**Hard rules.** Nothing touches 8099 until S6. Never prune a worktree whose binary is serving. No pushes upstream, no
gateway work. Never green a test by loosening a check. Every step ends with a commit on `main`, pushed to `fork`.

**Status legend:** OPEN / IN PROGRESS / DONE / BLOCKED (with the blocker named).

---

## S1. MTP turn-3 divergence - the cutover blocker

`qwen4_multislot_branching_periodic_anchors_exact_retry_and_mtp_parity` passes on the deployed v0.4.8 lineage (12.30 s)
and fails on `main` and on pristine v0.5.10: *Agent 0 Turn 3 MTP diverged from cold oracle*, one token early. The path
is live (banner `metal4 (mtp+burst+f16gdn)`, 8 slots, anchors on).

Oracle: `cargo test -p model --features metal --test qwen4_q4km qwen4_multislot`, ~12 s per run.

- [x] S1a FOUND, 10:05 ET: e1c9acc *perf(metal): optimize Q8/KQ/MoE GEMV kernels and fix prefix cache & L4T bugs on M4 (#47)*, 17 Dec 06:36 UTC. Bisect good end 739e59f (where the test landed, green in 8.22 s), bad end v0.5.10; first bad commit found by git bisect run in 7 steps.
- [ ] S1b root-cause it. Evidence so far: upstream own kernel parity suite passes on main 5/5 (metal_gemv_opt_parity, including gemv_q8_one_row_and_two_rows_parity_and_bit_exactness), so no kernel is wrong against the CPU reference. The commit also rewrote the dispatch in DenseW::gemv (one_row, new two_rows, gx) and dropped the old !qctx.exact exclusion. Working hypothesis: the spec path and the verify path now pick different but individually-correct GEMV strategies for the same shape, and they are not bit-identical to each other. NEXT PROBE: log (m, rows, k, one_row, two_rows, gx) per dispatch behind an env var, run the toy test, and diff that sequence between the cold-oracle engine and the spec engine at the token where they part.
- [ ] S1c fix it properly, or carry our v0.4.8 behaviour with the reason
- [ ] S1d test green 5 runs in a row, then the two other multislot/anchor tests in that file

**Acceptance:** the test passes 5/5 on `main`; no other test changes state; the cause is in the commit message.

## S2. Serve parity with the lane script

The lane script's header is the spec. Port the block at deployed `crates/serve/src/lib.rs:2089-2270` onto main's shape.

- [ ] S2a prefill preemption: probe from the queue, park at chunk end, `AfterRun::Requeue`; two-client test (10k batch
      prefill yields to a 200-token interactive turn) + assert the batch stream is unchanged
- [ ] S2b message-start anchors + `LUNATIC_PLAIN_AGENTS`: `set_anchor_points` wired both ways, test that a harness
      caller keeps plain chunking
- [ ] S2c new-chat divergence anchors (`divergence_points`), test that a new chat resumes after the skill preamble
- [ ] S2d bank priority: the 4 most recent interactive banks protected from eviction, test that a batch flood never
      evicts them

**Acceptance:** `cargo test -p serve --features metal` green; the workspace suite no worse than 96 ok + the S1 suite.

## S3. Vision and usage parity

- [ ] S3a vision ids-first ordering (deployed 15d2b33), test that image ids precede text ids
- [ ] S3b usage reports the prompt the model saw, test on an image request
- [ ] S3c `presence_penalty` accepted on `/v1/chat/completions`, or explicitly declined with the reason

**Acceptance:** each carries its own test; anything not carried is named in the note.

## S4. 35B proof on 8098

- [ ] S4a serve `main`'s binary on 8098 with the production model, `--ctx 131072 --slots 8 --mmproj models/mmproj-staging/mmproj-F16.gguf`
      (`info` measured 45.06 GiB of 77.76)
- [ ] S4b the same image prompt (2 images, ~2k text) to 8098 and 8099, compare first token and the first 200 tokens
- [ ] S4c the two-client preemption test against the real model: his 200-token turn must not wait for a 10k prefill

**Acceptance:** token-for-token match with 8099 on the image prompt; the interactive turn starts inside 2 s.

## S5. Lane and rollback

- [ ] S5a `serve_default.sh` gains `prod)` - the primary tree's `target/release/lunatic-local`, no worktree path named
- [ ] S5b `ex8v` stays as the rollback tag; write the one-line rollback command in the script header

**Acceptance:** `./runs/lunatic/serve_default.sh prod` starts the main binary; rollback works without a rebuild.

## S6. Switch, tunnel, soak, prune

- [ ] S6a switch 8099 to the main binary at a quiet moment; `/health` carries the new `started_ms`
- [ ] S6b tunnel proof from dbmlinux: `18099 http=200`
- [ ] S6c 24 h soak: his chat, a companion turn, an image request, a Paia batch call; read `runs/lunatic/server.log`
- [ ] S6d prune the 12 remaining worktrees, one line each already in the note's ledger

**Acceptance:** 24 h with no divergence, no starvation, no unexpected `gone=1`; then prune.

---

## Wake protocol

Cron runs `runs/lunatic/wake.sh` every 30 minutes. Each wake: read this file, take the first open box, do it, commit,
tick the box, and write one line to `runs/lunatic/wake.log`. Stop when `runs/lunatic/STOP` exists - and the wake that
finishes S6d creates it and removes the crontab lines.

If a step is BLOCKED on something that is Braydon's alone, write the blocker here, stop the crontab, and say it once.

