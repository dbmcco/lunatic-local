# Production cutover: lunatic 8099 onto v0.5.10

Started 19 Dec 09:55 ET (UTC-05:00). Owner: Avery. Read NOTES-upgrade-2026-12-19.md for how we got here.

**Hard rules.** Nothing touches 8099 until S6. Never prune a worktree whose binary is serving. No pushes upstream.
Never green a test by loosening a check. Every step ends with a commit on main, pushed to fork.

**Status legend:** OPEN / IN PROGRESS / DONE / BLOCKED (with the blocker named).

---

## S1. MTP turn-3 divergence - the cutover blocker. DONE 10:45 ET

The test passed on the deployed v0.4.8 line and failed on main and on pristine v0.5.10.

- [x] S1a FOUND, 10:05 ET: e1c9acc, upstream 17 Dec GEMV perf commit. git bisect run, good end 739e59f, bad end v0.5.10.
- [x] S1b ROOT CAUSE, 10:42 ET: gemv_kq.metal's single-block K=256 Metal path (SPEC_5 == 1, from e1c9acc) tiles K
      per M - SH_SB = M * TILE_K * 8, TILE_K 16 at M=1 but 4 at M=8 - so one row reduces in a different order at the
      two shapes. Speculative decode compares exactly those two: m=8 draft logits against an m=1 verify pass, so the
      verify accepts a token the cold oracle would not emit. Ruled out first: upstream's own kernel parity suite
      passes 5/5 on this tree, gemv_l4t alone changes nothing, gemv_kq alone breaks further (it pairs with the new
      pipeline spec), and gating on qctx.exact does not help because parity is required whenever speculation runs.
- [x] S1c FIXED in 9a3f7d3: the fast path is off behind a named const with the reason beside it. The way back is an
      m-invariant reduction, not a dispatch condition.
- [x] S1d 5/5 green after the fix; whole qwen4_q4km file 16 passed / 0 failed / 2 ignored (204 s);
      metal_gemv_opt_parity 5/5; full workspace 126 suites ok, 0 failed, exit 0 (866 s) - including the Flint
      batch-order test that had been flapping.

### S1e. Questions this fix created (measure, do not guess)

- [ ] S1e the Q8 two-row strategy (two_rows, macOS, rows >= 1024, m >= 2) also varies by m and is not excluded under
      exact verify. Same class as the bug above, but unmeasured: excluding it may cost 35B decode speed. Measure on
      the 35B at 8098 before deciding; if it diverges, exclude it the same way.
- [ ] S1f the K=256 Q6_K projections run 8 rows per workgroup again. Measure the decode cost on the 35B once S4 is up,
      so restoring the path later has a number to beat.

## S2. Serve parity with the lane script

The lane script's header is the spec. Port the block at deployed crates/serve/src/lib.rs:2089-2270 onto main's shape.

- [x] S2a DONE 10:58 ET: probes from the queue, request class, park at a chunk end, requeue with first_cached intact, caller-gone drops. after_run tests + serve suite 34/28/13 green. End-to-end proof is S4c on the 35B, not claimed here.
- [x] S2b DONE 11:41 ET: message-start anchors wired (first two and last three im_start); LUNATIC_PLAIN_AGENTS keeps plain chunking for the harness. Five plan tests + serve suite 39/28/13 green.
- [x] S2c DONE 11:41 ET: the divergence anchor landed with S2b - one call site, one test, one commit. Visible effect proven at S4, not claimed here.
- [x] S2d DONE 11:50 ET: already implemented upstream and reached by S2a - set_request_batch feeds may_take_bank / victim_bank / mark_protected, and LUNATIC_PROTECTED_BANKS defaults to half the banks (4 of 8, which is what the lane documents). Bank-class tests 5/5 green, including a batch request never evicting a protected interactive bank.
**Acceptance:** cargo test -p serve --features metal green; the workspace suite no worse than 126 ok.

## S3. Vision and usage parity

- [x] S3a DONE 12:10 ET: ids-first vision needed no code on main - the Qwen4 renderer puts one sentinel per image in position and the multimodal path attaches the feature block between the vision markers (renderer tests cover the placement). Whether both builds emit the same tokens for the same image request is measured at S4b, not claimed.
- [x] S3b DONE 12:12 ET: 7174963 - usage reports the prompt the model saw, image vision tokens included, on all six usage surfaces; the estimate stands only for a request that never ran.
- [x] S3c DONE 12:18 ET: the route accepts presence_penalty (clamped -2..2, junk falls back to off, greedy ignores it). Answered by wiring it, not by declining.

## S4. 35B proof on 8098

- [ ] S4a serve main's binary on 8098 with the production model, --ctx 131072 --slots 8 --mmproj models/mmproj-staging/mmproj-F16.gguf
      (info measured 45.06 GiB of 77.76)
- [ ] S4b the same image prompt (2 images, ~2k text) to 8098 and 8099, compare first token and the first 200 tokens
- [ ] S4c the two-client preemption test against the real model: his 200-token turn must not wait for a 10k prefill

**Acceptance:** token-for-token match with 8099 on the image prompt; the interactive turn starts inside 2 s.

## S5. Lane and rollback

- [ ] S5a serve_default.sh gains prod) - the primary tree's target/release/lunatic-local, no worktree path named
- [ ] S5b ex8v stays as the rollback tag; write the one-line rollback command in the script header

## S6. Switch, tunnel, soak, prune

- [ ] S6a switch 8099 to the main binary at a quiet moment; /health carries the new started_ms
- [ ] S6b tunnel proof from dbmlinux: 18099 http=200
- [ ] S6c 24 h soak: his chat, a companion turn, an image request, a Paia batch call; read runs/lunatic/server.log
- [ ] S6d prune the 13 remaining worktrees, one line each already in the note's ledger

---

## Wake protocol

Cron runs runs/lunatic/wake.sh every 30 minutes. Each wake: read this file, take the first open box, do it, commit,
tick the box, and write one line to runs/lunatic/wake.log. Stop when runs/lunatic/STOP exists - the wake that
finishes S6d creates it and removes the crontab lines.

If a step is BLOCKED on something that is Braydon's alone, write the blocker here, stop the crontab, and say it once.

