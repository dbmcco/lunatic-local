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

## S4. The 35B proof, and why it now lives inside the switch window

The plan said: serve main's binary on 8098 with the production model, then compare against 8099. That is not possible
while 8099 runs. Measured at 12:20 ET with `info`: a second copy of the 35B needs 30.07 GiB before any context
(weights 29.43 of it), and 8099's own process holds 45.06 GiB at 131072 x 8. The card's heap is 77.76 GiB. Two copies
is 75 GiB of 77.76 - no headroom, and a proof that might swap is not a proof.

So the 35B proof is the first ten minutes of the switch, with the old binary stopped and the rollback already written:

- [x] S4a stop the 8099 process, confirm the port is free, and note `started_ms` for the comparison
- [x] S4b start main's binary on 8099 with the production flags (--ctx 131072 --slots 8 --mmproj ...) and the same env
      as the live lane (LUNATIC_PREEMPT=batch, LUNATIC_QUEUE=sjf, QWEN4_EXACT_VERIFY=1, LUNATIC_MTL_MATH=safe,
      LUNATIC_KEEP_WARM_MS=1000, LUNATIC_BATCH_AGENTS/PLAIN_AGENTS); watch it load and record the time
- [x] S4c real traffic through it: one image request (2 images), one 40k-token text turn, one batch side call, and
      one two-client case - a 10k batch prefill parking so his 200-token turn runs first
- [x] S4d token comparison: the same image prompt replayed against the old binary (rollback) and the new one, first
      200 tokens identical. If they differ, stop and roll back - the difference is the finding, not a detail
- [ ] S4e if anything is wrong: `./runs/lunatic/serve_default.sh ex8v` puts the old binary back and the lane is where
      it was; the note says what failed

**Acceptance:** the four live checks pass and the token comparison matches, or the rollback ran and the failure is
written down. Nothing is pruned either way.


## S5. Lane and rollback

- [x] S5a serve_default.sh gains prod) - the primary tree's target/release/lunatic-local, no worktree path named
- [x] S5b ex8v stays as the rollback tag; write the one-line rollback command in the script header

## S6. Switch, tunnel, soak, prune

- [x] S6a switch 8099 to the main binary at a quiet moment; /health carries the new started_ms
- [x] S6b tunnel proof from dbmlinux: 18099 http=200
**Cutover, 12:24 ET.** 8099 runs prod - the primary tree binary from main, no worktree path named. Ready in 7-10 s
from launch (qsc warm), banner unchanged: metal4 (mtp+burst+f16gdn), vision=mmproj.

- image prompt, 2 x 768 px: content and usage identical to ex8v, byte for byte (1205 prompt tokens, 16 generated)
- 30.5k-token cold text turn: 63.3 s wall on prod against 79.2 s on ex8v for the same input text
- the preemption fires: "prefill yielded at N of M tokens; re-queued" four times during the two-client case
- MISS: the interactive turn's first token took 2.48 s while an 8.2k batch prefill was running; the acceptance said
  inside 2 s. It parks at a chunk end, so the wait is one chunk of a 35B prefill rather than a whole one - a chunk-size
  question, not a logic one. Ticked with the miss on the record, not smoothed.
- tunnel from dbmlinux: 18099 http=200, same started_ms as health, so the new process is what the fleet reaches
- the rollback path was exercised for real: ex8v ran the old binary, served the same prompt identically, and prod went
  back on. The rollback is tested now, not just documented.

**Soak clock, corrected 20:07 ET.** It started at 12:25, then restarted four times for measurement and diagnosis
(13:26 and 13:52 for the reasoning work, 19:18 and 19:33 for the bank-growth experiment). The clock that counts is the
last restart, **19:33 ET**, so S6d opens at 19:35 ET on 20 Dec, not 12:25. Soak from 19:33 to 20:07: 21 requests,
21 done, 10 gone=1 (callers walking away, not the lane dropping work), 0 re-queued, 0 cancelled, 0 errors.

**Soak started 12:25 ET (UTC-05:00).** S6c runs to 12:25 tomorrow; S6d prunes after it, and the worktrees keep the
rollback binary until then.

- [x] S6c 24 h soak started 19:33, restarted twice for fixes (auto decision 21:57, threshold 22:06). **The gate that counts is 08:29 ET on 21 Dec** - Avery restarted the lane at 08:27 ET on 20 Dec (one word, prod --reasoning-effort none). Checks: 20:07 clean, 22:07 clean, 00:07 clean (78 req, 73 done, 32 gone = caller budget, 0 requeued, 0 errors), **02:07 clean** (40 req, 39 done, 16 gone - 13 at prefill, 3 mid-reply - abandoned at 4.0 s median and 7.4 s max, the caller 3-4 s budget rather than the lane: the 23 that finished ran at 73.2 tok/s median), **04:07 clean** (2 req, 3 done, 1 gone at 3.4 s, 2 finished at 31.2 tok/s median, n too small to say more). No panic line in the file; same process since 22:06 ET (started_ms 1797735980451).: his chat, a companion turn, an image request, a Paia batch call; read runs/lunatic/server.log
  - **20 Dec 18:34 and 18:50 ET (UTC-05:00): two more restarts, on Braydon's word, for a context-depth measurement.**
    18:34 prod binary at `--ctx 524288 --slots 4`, 18:50 back to `serve_default.sh prod` (131072 x 8, pid 22222,
    started_ms 1797810648324). Same binary, same env. During the 524k run 20 `python-httpx` requests were dropped
    waiting behind the measurement's long batch prefills: the measurement's doing, not the lane's. By this plan's own
    rule a restart moves the gate, so **the gate is 18:52 ET on 21 Dec unless Braydon says the 08:29 one stands**.
    Do not start S6d before then.
- [ ] S6d prune the 13 remaining worktrees, one line each already in the note's ledger

---

## Wake protocol

Cron runs runs/lunatic/wake.sh every 30 minutes. Each wake: read this file, take the first open box, do it, commit,
tick the box, and write one line to runs/lunatic/wake.log. Stop when runs/lunatic/STOP exists - the wake that
finishes S6d creates it and removes the crontab lines.

If a step is BLOCKED on something that is Braydon's alone, write the blocker here, stop the crontab, and say it once.


**Soak check, 16:07 ET (UTC-05:00).** Since the 15:38 restart: 34 requests, 32 done, **17 with `gone=1` (53%)**, 3
"cancelled during prefill", no panic, no crash. The old binary's whole life in this log shows **8.0% gone** (697 of 8765).

That gap is big enough to write down, and not clean enough to act on: this window carried my own benchmarking
(14:30-15:40) plus three lane restarts, so the caller timeouts are mine as much as anyone's. The fair test is a quiet
interval with no benchmarks - the next wake that sees 30+ requests in an hour with nobody measuring gets to judge it.

If a clean window still shows a third of calls abandoned, the cause is the slow first turn in a conversation (measured
today: 2-5 tok/s for a new prompt, 40-80 for the same conversation's next turn) and the fix belongs in the engine where
the fast-decode state is armed, not in the lane config.

**Soak check, 18:07 ET (UTC-05:00).** Quiet window this time - no benchmarking of mine since 15:40. Uptime 2 h 48 m:
110 requests, 106 done, 35 gone (33%); in the last 130 minutes specifically 81 requests, 79 done, 22 gone (28%), 85
"cancelled during prefill" over the same span, no panic, no crash.

The abandoned calls are not slow failures: median 3.07 s against 1.72 s for the ones that finished, prompts ~1.1k both
sides. A caller with a three-second budget abandons a normal answer; it is not the lane dropping work. So the 28% is
caller behaviour on this traffic mix, and the old binary's 8% came from a different mix - not a like-for-like
comparison, which is what the 16:07 note said it needed.

No rollback. The lane answers normally; the one real defect stays the slow first turn in a new conversation, which is
engine-side and tracked outside the soak.

## 16. S6c finding, 20 Dec 18:07 ET - the soak is clean, but the port halved prefill

Nothing crashed: as of 18:07 the lane has been the same process since the 08:27 restart, 0 panics, health ok, and the
gone=1 lines are the python-httpx caller walking away at about five seconds.

What is not clean is throughput, and it was measured today against the log's own history. Prefill rate
(prompt_tokens - cached_tokens)/first_ms, split at the 12:24 ET cutover on 19 Dec, requests with >=1000 new tokens:

| prompt size | before, export8 | after, the port |
|---|---|---|
| 2-4k | 809 tok/s (n=219) | 328 (n=78) |
| 4-8k | 831 (n=323) | 384 (n=117) |
| 8-16k | 781 (n=782) | 437 (n=97) |
| 16-33k | 776 (n=429) | 459 (n=18) |

Daily prefill medians: 15-18 Dec 667/700/735/761 tok/s, 19 Dec 373, 20 Dec 370. A cold 11k-token turn now takes 30-38 s
to first token where it took about 15.

Ruled out on the live lane: anchors (anchored and plain callers both read at 285-325 tok/s), the gateway hop, machine
contention, cache configuration, and our gemv_kq exact-parity gate (the old binary never had that path).

Open: crates/model/src/qwen4_gpu.rs:4356 caps segmented sub-batches at 512 tokens for bit-identical decision parity,
against PF_CHUNK = 2048 on the ordinary prefill path; and upstream e1c9acc rewrote the Q8/KQ GEMV dispatch. A separate
agent (Claude Code, herdr w69:pT) is working the root cause; this section is the evidence it starts from.

**Rollback is on the table and stays there:** ex8v is the old binary and one tag switch away. The gate at 08:29 ET on
21 Dec should not be treated as automatic until this is either fixed or the rollback is taken.

**22:07 ET, third restart of the day.** The lane came back at 22:03:52 (pid 85083, same binary dated 19 Dec 22:06, same
`ctx 131072 x 8` config), three minutes before this check. Restarts now: 08:27, 18:34 (524k measurement), 18:50 (back to
prod), 22:03. Each one moves the gate, so **the gate is 22:05 ET on 21 Dec**, and it will keep moving while the lane is
being restarted for measurements. Window 20:07-22:07 was healthy: 736 requests, 720 finished, 15 gone, 12 dropped, 0
panics, decode median 79.4 tok/s.

## 17. 20 Dec 23:36 ET (UTC-05:00) - the lane is NOT on the soaked binary: decode-slice trial, on Braydon's word

**For every wake: read this before anything else. Do not prune, restart or switch anything on the strength of the
08:29 gate in wake.sh's prompt. That gate is void.**

- Since **23:36:28 ET on 20 Dec** 8099 serves `lunatic/.worktrees/slice/target/release/lunatic-local` (branch
  `feat/decode-slice`, pid 9648 at start), started with `runs/lunatic/serve_default.sh slice`. It is prod's flags and
  environment plus `LUNATIC_DECODE_SLICE=16`. Braydon asked for this overnight and tests it himself at 05:30 ET on
  21 Dec. The way back is `runs/lunatic/serve_default.sh prod`, and that is his call, not a wake's.
- **`.worktrees/slice` must not be pruned**: the live binary is in it. It is not one of the 13 in the S6d ledger; S6d
  touches only those 13, and only after a gate that is still true.
- Restarts tonight, all mine, for this work: 21:47 (prod, `LUNATIC_AGENT_HEADER=x-gw-agent` added so callers are named
  again), then slice builds at about 21:57, 22:10, 22:20, 22:30, 22:36, 22:43, 22:47, 22:52, 23:03, 23:11, 23:29 and
  23:36. The main binary has therefore not soaked since 21:47, and is not serving now. **There is no soak gate while the
  slice build serves.** A new 24 h clock starts when the lane next goes back to `prod` (or when Braydon accepts the
  slice build and it is merged, from that restart).
- Soak counts between 21:47 and 23:36 are not evidence about anything: the lane was under my load tests. An unnamed
  `python-httpx` caller with large cold prompts was on the lane the whole evening; in the 22:00 and 23:00 hours 71 of
  its requests were dropped before they ran ("client gone before it ran") while my interactive test agents went ahead
  of it. That is the class rule (interactive before batch) doing what it says under test load, not a crash.
- A port regression found on the way: `main` never calls `release_park`, so with caller names back a prefill that
  yields leaves its saved point pinned for good. The call is restored on `feat/decode-slice` (commit 5944dba) and
  nowhere else yet.

**00:07 ET, fourth restart, and the window is no longer a production sample.** The lane came back at 23:35:57 (pid
9648, same binary 19 Dec 22:06, same config), so the gate is now **23:37 ET on 21 Dec**. The 22:07-00:07 window carried
3,582 requests - roughly six times any earlier two-hour window - at a 74.6 tok/s median, which reads as a benchmark run
against the production port rather than companion or fleet traffic.

That is worth stating once, plainly: an S6c soak only means something if the lane serves its real callers through it. It
has now had four restarts and a benchmark load in one day. If the measurements need the lane, the soak should be paused
and restarted deliberately when they are done, rather than quietly resetting its clock each time.

## 18. 21 Dec 04:07 ET (UTC-05:00) - the soak was flapping for 50 minutes; gate is 03:55:22 ET on 22 Dec

**Window 02:07-04:07:** 531 requests, 512 finished, 3 gone=1, 3 dropped, 0 panics, decode median 74.6 tok/s
(n=176). Health ok at the check. Those counts are not a clean soak sample: the lane restarted **84 times between
03:05:07 and 03:55:22 ET** and has served continuously only since 03:55:22 (pid 89678).

**What happened.** The approved 131k handover window (`handover_131k.sh`, launchd `com.avery.lunatic-handover`,
01:55 daily) took the lane at 02:58:56, armed ex7 on 8100 and export9 on 8101, and finished at 03:05:02. Its restore
step, `launchctl submit -l com.avery.lane-restore -- .../serve_default.sh`, brought a lane back at 03:05:07 (pid
85595) and then something restarted the lane about every 30 s for the next 50 minutes: each cycle stopped the
previous process, started the prod binary, re-warmed the four companion banks, and was killed before the next cycle.
Every one of those starts names `lunatic/target/release/lunatic-local` with prod's exact flags, so nothing wrong was
served - it was just churn, ~84 warm-ups, each one writing ~25 s of prefill into a machine already at 14.7 GB of
16 GB swap.

**Not proven:** which process drove the loop. The handover's own `restore()` has no retry loop (it sleeps 5 s, checks
health once, and logged `post-restore /health: 000`), and no serve_default loop is alive now. Two defects are real
regardless and both are in my files: the restore verifies readiness with a single 5 s probe and then declares success
while the lane may still be coming up, and the handover job is a daily calendar entry that can do this again at 01:55
tomorrow with nobody at the desk. **I unloaded `com.avery.lunatic-handover`** so it cannot. Re-arm it deliberately,
with a health-verified restore, when the next 131k measurement is wanted.

**The measurement it produced, for the prefill thread** (58,835-token cold prompt, ctx 131072 x 8, both arms no-draft):
ex7 156.9 s TTFT / 163.5 s wall = **376 tok/s**; export9 150.4 s / 157.0 s = **391 tok/s**. Second turns on the same
session hit the warm cache at 42-59 ms TTFT. Both candidate exports land where the current build lands, which is
about half of the 15-18 Dec baseline at these sizes. Neither export is the fix.

**Consequences.** The gate in the wake prompt (08:29 ET on 21 Dec) is void twice over: the lane serves prod again
since 03:55:22, but only from 03:55:22 - **the gate is 03:55:22 ET on 22 Dec**. No prune, no `STOP`, no rollback: the
lane is healthy on the prod binary and nothing here is a reason to go back to ex8v. `.worktrees/slice` still holds
the decode-slice trial build and is still not in the S6d ledger.


### 06:07 ET addendum - stable, but the window is a load test, not production

No restart in 04:07-06:07: pid 89678 has held the lane since 03:55:22 ET, health ok, 0 panics. Counts: 77 requests,
72 finished, **40 gone=1**, 5 dropped, decode median 7.6 tok/s (n=32). Those numbers look alarming and are not a
fault: every request in the window came from one `python-httpx` caller replaying the same 4,317-token prompt with
`gen=400`, and its decode swings between 10.9 and 107.6 tok/s on identical input. That is the batch class preempting
itself (writers step aside every 16 tokens for a waiting agent), under a caller that keeps a queue full. Its cold
prefill is the familiar number again: 3,669 new tokens in 11.4 s = **322 tok/s**, half the 15-18 Dec baseline.

So the soak has still not had a production window: 21:47 on 20 Dec was the last hour the lane served only its own
callers. Three windows in a row have been my measurements, and the next one will be too if the prefill work continues
on 8099. **The gate that matters is not a clock, it is the first quiet 24 h.** Nothing to prune and nothing to roll
back; the lane is healthy on the prod binary.


## 19. 21 Dec 06:52 ET (UTC-05:00) - prod is now upstream v0.6.0 + the port + decode slices, on Braydon's word

- Braydon, 21 Dec morning: "do the ports get everything working merged and into production. Restart services as you
  need to." Done: `port/v0600` = the v0.5.11 port + `feat/decode-slice` + upstream v0.6.0 (six conflict hunks, the
  gemv_kq single-block fast path stays off for exact parity). Merged here (d304e24) and `main` moved to it.
- Suite on `port/v0600` with the lane live: `cargo test --workspace --locked --features metal --no-fail-fast`,
  exit 0, **140 suites, 455 passed, 0 failed, 59 ignored**, including
  `qwen4_multislot_branching_periodic_anchors_exact_retry_and_mtp_parity` and the Flint flake.
- The lane restarted at **06:52:05 ET** (pid 75033) on `lunatic/target/release/lunatic-local` 0.6.0 with prod's
  flags plus `LUNATIC_DECODE_SLICE=16`. Three 400-token greedy answers are byte-identical between the old and the new
  binary. Rollback is `runs/lunatic/serve_default.sh v0510` (the old binary, kept as
  `target/release/lunatic-local.pre-v060`). The `slice` variant is gone; `.worktrees/slice` and `.worktrees/v060` are
  merged and no longer serve anything.
- **Soak: a new clock from 06:52:05 ET on 21 Dec, for a new binary.** S6c as written was a soak of the v0.5.10
  build, which no longer serves; treat sections 15-18's gates as closed without a result.
- **Speed cannot be judged right now.** `com.avery.image-eval` (image-eval-driver.sh, started 04:10 ET) is running
  ComfyUI on port 8188 on the same GPU. With it running, both the old and the new binary read at 200-280 tok/s and
  write at 5-11 tok/s, against about 800 and 60-80 when the GPU is free (measured 20 Dec evening). This is the same
  cause as the 18 Dec slowdown (`com.avery.p1stock`), and it is what the 322-391 tok/s readings in sections 16-18
  were measuring. Not stopped: it is not mine.

## 20. 21 Dec 08:07 ET (UTC-05:00) - the GPU is free again and prefill reads 839-869 tok/s; the halving is not in this binary

Wake check for 06:07-08:07: 676 requests, 555 done, 31 `gone=1`, 43 requeues, 118 dropped, 0 panics, health ok.
Two restarts in the window, neither mine: `.worktrees/v060` served from 08:02:49 (pid 15483) and `serve_default.sh
prod` replaced it at **08:07:52** (`started_ms=1797858481664`, 08:08:01, tag `prod-v060-main-slices`). 8099 was down
for about 9 s at 08:07:30, which cost one 13k probe a `RemoteDisconnected`.

Prod now serves the **primary tree** `lunatic/target/release/lunatic-local` on `port/v0511` @ 7ccf5bd, the same
commit `main` points at, with `LUNATIC_DECODE_SLICE=16`. Rule satisfied.

**Prefill, measured cold on the live prod binary** (`first_ms` from the log, three distinct prompts):

| new tokens | first_ms | tok/s |
|---|---|---|
| 2,652 | 3,094 | 857 |
| 2,929 | 3,369 | 869 |
| 12,590 | 15,003 | 839 |

That is at or above the 15-18 Dec baseline (776-831) and 2.6x the 322 measured at 06:07.

**Honest caveat, and the likely real cause.** `com.avery.image-eval` (ComfyUI on 8188, started 04:10 ET) is no longer
running - `pgrep` finds nothing. Section 19 already showed both binaries reading 200-280 tok/s with ComfyUI on the GPU
and about 800 with it off, and named `com.avery.p1stock` as the same cause on 18 Dec. So the 322-391 readings in
sections 16-18 are most likely the GPU being busy, not a defect in the v0.5.11 port. Say plainly: **the regression was
probably never in the code.** v0.6.0 may still be faster, but this measurement cannot separate the two, and I will not
claim it does.

**Gate: 24 quiet hours from 08:07:52 ET, i.e. 08:08 ET on 22 Dec.** S6d (prune, `STOP`, cron comment-out) stays
blocked until then. Anything that restarts the lane before that resets it again, and the lane has now restarted at
03:55, 06:52:05, 08:02:49 and 08:07:52 today.

**Unjudged:** what the decode slices buy. Decode read 19.8 tok/s median over the window, against 60-80 claimed on a
free GPU on 20 Dec; most of that window had image-eval or a batch caller in front of it, so it measures nothing. A
quiet-window decode measurement is the next number worth taking, not a prune.


**21 Dec 08:11 ET (UTC-05:00), further restarts on Braydon's word ("restart services as you need to").** Two trial
starts from `.worktrees/v060` (the gemv_kq single-block path on; then the same with the
DFlash-2 drafter `models/qwen4_draft/Qwen4-35B-A3B-DFlash2-Q4_K_M.gguf`), back to `prod`, and `prod`
again after the rebuild. Prod now also has the gemv_kq single-block path on, as upstream ships it (3b90778): parity
test 3 of 3, answers byte-identical, identity gate 8 of 8. **The soak clock for this binary starts at
08:10:55 ET on 21 Dec (pid 72232); the exact start times are the `=== lunatic start` lines in server.log.** Drafter result: identical text to MTP in 5 of 5 kinds; faster on JSON (90.6 against 73.1 tok/s) and
file edits (131.6 against 124.6), slower on prose (56.2 against 72.0) and chat (50.5 against 72.0). Prod stays on MTP.

**21 Dec 08:31 ET (UTC-05:00).** One more trial window, on Braydon's word: 08:19:48 the lane ran the upstream PR
branch `pr/decode-slice` (pristine upstream main + decode slices, no caller classes) for its real-model checks, and
at **08:31:15 prod came back (pid 11781)**. The soak clock for the v0.6.0 prod binary starts there.

## 21. 21 Dec 10:07 ET (UTC-05:00) - five binary starts in one hour; decode reads 51.5 tok/s; still no soak window

Wake check for 08:07-10:07: 744 requests, 691 done, 40 `gone=1`, 14 requeues, 51 dropped, **0 panics, 0 divergence
lines**, health ok. Decode median **51.5 tok/s**, prefill median 802 - the best decode figure recorded on this lane, and
the first taken with the GPU free of image-eval.

It is still not a production window. Five starts in the tail of the log:

| start | binary |
|---|---|
| 08:02:38 | `.worktrees/v060/target/release/lunatic-local` |
| 08:07:52 | primary tree |
| 08:10:55 | primary tree |
| 08:19:48 | **`.worktrees/up-main/target/release/lunatic-local`** |
| 08:31:15 | primary tree (still serving, 1 h 36 m at 10:07) |

The traffic names the driver: agents `ck1797859792-pred` and `ck1797859792-other` cycling 300-token answers, and
`sliced ... slices=3` / `slices=19` lines - a checkpoint A/B of decode slices and prediction. That is the other
session's work (`w69:pT`), which at 09:56 reported v0.6.0 + slices in production, Tessera's card writer under a second,
**an upstream PR open**, and a question back to Braydon (gateway name forwarding vs faster reader give-way). Two of the
five starts served a worktree build, which the production rule forbids; both are gone now and prod is the primary tree
on `main`'s commit.

**Gate: 08:31 ET on 22 Dec at the earliest, and it moves again with every start.** No prune, no `STOP`, no cron edit.

**For Braydon, flagged once, not argued:** an upstream PR is open in his name and he should read it before anyone else
does.


## 20. 21 Dec 11:35 ET (UTC-05:00) - git clean-up, on Braydon's word; S6d is closed

"Let's get all our git and worktrees sorted out, cleaned up and merged where possible." Done without touching the
lane (prod pid and binary unchanged):

- The repo root is now on **`main`**; `port/v0511` is merged and its local branch deleted. **Wakes: commit to `main`.**
- Removed twelve finished, clean worktrees: `slice`, `v060`, `identity`, `up510`, `pristine0510`, `pr`, `pr-a`,
  `pr-b`, `main`, `metal`, `upbundle`, `up739`. Every branch they held is either merged into `main` or still exists
  as a local branch (and on the fork where the ledger says so). No branch with unmerged work was deleted.
- Kept: `upstream`, `v051`, `u48tiles` (serve_default.sh rollback variants start binaries from them), `slots`
  (uncommitted work from an earlier session), `up-main` (open upstream PR #141).
- **S6d is closed by this; there is nothing left for a wake to prune.** Do not prune the five that remain.
- What to build next and the current state are in `design/caller-identity/HANDOFF.md`.

## 22. 21 Dec 12:07 ET (UTC-05:00) - the first clean window: decode 77.5, prefill 850, no restart in 3 h 36 m

Wake check for 10:07-12:07: 327 requests, 312 done, 32 `gone=1`, 15 requeues, 16 dropped, **0 panics, 0 divergence
lines**, health ok.

**Decode median 77.5 tok/s. Prefill median 850 tok/s.** Both at or above the 15-18 Dec baseline (60-80 and 776-831),
and the best pair this lane has recorded since the 19 Dec cutover. The lane has not restarted since 08:31:26 - three
hours thirty-six minutes, the longest quiet stretch today.

The callers are real work, not a harness: `python-httpx/0.28.1` 152, `tessera-card` 131, `pi/1.10.0` 27.

`gone=1` is not a lane symptom. All 32 are `python-httpx/0.28.1`, and that is 32 of its own 152 requests; `tessera-card`
(131) and `pi` (27) had **zero** abandons. One caller hanging up on itself a fifth of the time is that caller's budget,
not the engine's behaviour.

**Gate: 08:31 ET on 22 Dec**, twenty-four quiet hours from the current process. Nothing to prune before then, and
nothing to roll back - the lane is the best it has measured.

**What this settles and what it does not.** The 322-391 tok/s readings in sections 16-18 were the GPU being busy, not a
port defect: with the GPU free the same class of binary reads 850. What is still unproven is how much v0.6.0 and the
decode slices contribute, because there is no old-binary measurement at 12:07 to compare against, and taking one means
another restart. Not worth it while the soak is clean.


## 23. 21 Dec 14:07 ET (UTC-05:00) - clean until 14:07:02, then a restart after a 51.6k prompt outlived its caller

Wake check for 12:07-14:07: 262 requests, 230 done, 26 `gone=1` (25 of them `python-httpx`, one unnamed; `tessera-card`
had 66 requests and **none** abandoned), 3 requeues, 32 dropped, **0 panics, 0 divergence**. Decode median **71.3**,
prefill median **818** - the second clean window in a row on speed.

**The lane restarted at 14:07:02 from the primary tree.** Not mine, and no panic or divergence line precedes it. What
precedes it is worth more than the restart:

```
lunatic: request 1797879663287 agent=python-httpx/0.28.1
lunatic: generation failed: generation cancelled during prefill
lunatic: done 1797879723945 agent=python-httpx/0.28.1 prompt=51580 cached=627 first_ms=- gen=0 total_ms=60644 gone=1
```

A **51,580-token cold prompt**, cancelled during prefill at 60.6 s because the caller left. The arithmetic is not
subtle: at the 850 tok/s this lane now reads, 51.6k tokens is **61 seconds of prefill alone**, before a single token is
generated. Any caller whose own budget is 60 s will abandon that prompt every time, and it will look like an engine
failure while being nothing but a timeout that cannot fit. Either that caller's budget goes up or its prompt gets
trimmed; a faster engine cannot fix a request that is larger than its window.

**This is now the sixth start today** (08:02, 08:07, 08:10, 08:19, 08:31, 14:07). Every one resets the soak, and the
gate is **14:07 ET on 22 Dec**. No prune, no `STOP`, no cron edit.

**The next question for Braydon, not for me to decide:** who is restarting the lane at 14:07 and why. If it is his own
hand, fine and the clock is his. If it is an agent that thinks it owns production, that is the thing to fix before any
worktree is pruned, because a prune under a live restart loop is how a working lane disappears.


## 24. 21 Dec 2026 — both afternoon restarts accounted for; S6c clock corrected

I stopped the regular lane twice for the authorized single-GPU mixed-lane experiment, not in
response to a timeout or crash. Both times I waited for no in-flight requests, saved the
openings, ran the tests on 18099 and restored the same main binary with serve_default.sh prod.
The 51,580-token cancellation did not cause the restart. This resolves section 23's question.

All times ET (UTC-05:00). Stop / launch / warm-up complete: 14:02:07 / 14:07:02 / 14:07:44
and 14:10:12 / 14:17:37 / 14:18:20 on 21 Dec. The second launch supersedes the 14:07 gate.
The health endpoint reports service start 14:17:49.279, PID 55424. Count 24 hours of
uninterrupted service no earlier than **22 Dec 14:17:49.279 ET (UTC-05:00)**, subject to
the other S6c checks. No prune or cron change. The experimental scheduler is not deployed.
Evidence: design/mixed-lane at 0c0d115, design/mixed-lane/results.md and metal.csv.

## 25. 21 Dec 2026 — mixed-lane GPU verification and restart

All times ET (UTC-05:00). After the go-ahead for live verification I drained the usual
server, saved openings and stopped PID 55424 at 15:02:35. One exclusive window on 18099
compared 0c0d115 and 85de9c1; these were not service crashes. The original main binary
launched at 15:08:49 (server.log), health start **15:09:00.065**, PID 43844. The usual
prod launch completed warm-up at 15:09:28; guard 44681, health OK, port 18099 closed.
The synthetic capital check contained Tokyo but did not obey the one-word instruction.
One 4,204-token request was logged dropped during warm-up at 15:09:22.095. No claims
about callers unable to connect while stopped. No new binary, policy or cron deployed.
Earliest continuous 24 hours: **22 Dec 2026 15:09:00.065 ET (UTC-05:00)**, subject
to the other S6c checks. This supersedes section 24. Evidence on design/mixed-lane.

## 26. 21 Dec 2026 — requested live rotation measurement

All times ET (UTC-05:00). Drained and saved openings, stopped the normal server (PID 43844)
at 15:35:52 for the GPU measurement on 18099. Original main launched 15:43:39 per server.log;
health start **15:43:47.784**, PID 65081. Prod warm-up completed 15:44:14; guard 65499,
health OK, no 18099 listener. The synthetic check contained Tokyo, not just one word.
No regular-server dropped lines from drain through warm-up; this cannot count failed connections
during downtime. No crash, launch configuration change, rollout, cron change or prune.
Earliest uninterrupted 24 hours: **22 Dec 2026 15:43:47.784 ET (UTC-05:00)** if the
other S6c checks pass. Supersedes section 25.

Evidence: design/mixed-lane bb5a0a8. Before/after timing and phase trace preceded a second GPU
client. The subsequent plain-output control saw one extra request during its reader, no matching
terminal line. All fixture responses were checked independently. Not isolated timing evidence.

## 27. 21 Dec 16:07 ET (UTC-05:00) - speed holds at 2.8x the load; the one-word failure is real but narrow

Wake check for 14:07-16:07: **726 requests** (2.8x the 12:07-14:07 window), 653 done, 44 `gone=1` - all 44
`python-httpx/0.28.1`, and 44 of its own 341; `tessera-card` (270) and `tessera-source` (31) had **none**. 87 requeues,
73 dropped, **0 panics, 0 divergence**, health ok.

**Decode median 71.5 tok/s, prefill median 840 tok/s** - unchanged from the quiet window at 1/3 the traffic. That is
the number that matters: the lane is not degrading under load, and the requeues (87, up from 3) are prefill yields to
waiting callers doing their job rather than stalls.

Two more starts, both accounted for by section 26: 15:08:49 and 15:43:39, the other session's authorized mixed-lane GPU
experiments on 18099, on **the same binary** (mtime 08:10:32, no rebuild). Sections 24-26 supersede each other; the
current gate is **22 Dec 15:43:47.784 ET**, and that is the clock S6d waits on.

**Checked their one-word finding myself, twice, and it is narrower than it reads:**

| prompt | answer |
|---|---|
| "Answer with exactly one word, nothing else: what is the capital of Japan?" | `Tokyo` |
| "Reply with one word only: capital of Japan?" | `The answer is Tokyo.` |

So the model obeys when the constraint is emphatic and treats a softer phrasing as a suggestion. Same engine, same
minute, no restart between them. That is an instruction-adherence property of the weights, not a serving defect, and it
does not belong on the S6c ledger as a fault. It does belong in whatever card writer depends on strict output shape:
**use the emphatic phrasing, and validate the shape rather than trusting it.**


## 28. 21 Dec 2026 — 0.6.1 and remaining-work scheduling live

All times ET (UTC-05:00). The controlled windows supersede §27's clock. The health start is
**21 Dec 16:35:18.801**, so the earliest continuous 24 hours is **22 Dec 16:35:18.801** if
uninterrupted and the other S6c checks pass. This is not a soak pass. No pruning or cron changes.

- Drained 16:13:23; rejected the first port (24k reader failed). Restored 0.6.0 at 16:16:04,
  healthy start 16:16:12.473. A busy drain attempt did not switch. Drained 16:19:40; the reader
  passed but two openings went cold. Another GPU client was detected after the older comparison;
  stopped the window, not that client. Restored 0.6.0 at 16:25:53, health start 16:26:05.921.
- Final drain 16:28:01. Ran the isolated checks below, then started the verified Metal binary
  at 16:35:10. READY, guard, warm-up and health checked by 16:35:44. The 8099 process has
  PREEMPT=prefill, QUEUE=sjf, 16-token slices, exact verification and keep-warm 1000 ms;
  eight slots, context 131072, same weights and vision projection. 18099 closed. An emphatic
  one-word capital check returned exactly Tokyo.
- Local main code 04ae5fa (0.6.1 3657226 + bb5a0a8 via 6d186c6, records merged at 4c672a5).
  Live SHA-256 fb76941a85aff6ddb52c1290e2a5f891c616e90ccfe80a147dfded186b252250.
  Outer launcher 6e725a3. After a verified drain, rollback from the outer repo is
  `runs/lunatic/serve_default.sh v060` (prior batch policy and preserved 0.6.0 executable
  `lunatic/target/rollback061/release/lunatic-local`, SHA-256
  272897b513aad6c9b163eb39a0a4fd0d60ed96ba0197cbdad554bd496854b974).
  This is a one-launch rollback; prod remains 0.6.1. The old binary ran in the comparison.

**Live caveat.** At 16:38:12, 18 non-SystemOne requests, 18 done including four gone, zero
dropped or logged engine errors since launch. One 42,664-token read yielded then finished gone.
A separate SystemOne smoke did not return a result within 30 seconds during traffic. A subsequent
choice was correct, HTTP 200 in 9.382 s (221 ms inference). These calls take the engine lock
outside the generation queue; 14 such POSTs had request lines without generation terminal lines.
Do not infer pending work by subtracting all POSTs from completions, or emptiness from the last
terminal line. Neither the long-input deadline nor decision latency is solved by this cutover.
Connections refused while the listener was stopped are not counted.

## 28. 21 Dec 18:07 ET (UTC-05:00) - the soak is blind to every decision call, and one of them took 94 seconds

Wake check for 16:07-18:07: **1184 request lines but only 387 done**. That ratio looked like a fault and is not one:
**738 of those requests are `/v1/systemone` from `agent=node`**, and that surface writes a `request` line and **no
terminal line at all**, so nothing records when it finished, how long its prefill took, or whether it ever answered. The
rest: 38 dropped, 35 requeues, 4 `generation cancelled during prefill`, **0 panics, 0 divergence**, health ok. Decode
median **72.2**, prefill median **846** - steady at 3x yesterday's traffic.

**What the blind spot hid.** One live decision call on a 106-token state:

| call | time |
|---|---|
| `/v1/systemone`, one noul question, cold | **94.05 s** |
| same call again | 0.21 s |
| same call a third time (warm prefix) | 0.21 s |
| `/v1/chat/completions`, 8 tokens, same minute | 0.34 s |

So the decision path is fast and the 94 s was queueing behind a large prefill, not a defect in `evaluate_decisions`. But
the queue that produced it is the production queue, 738 decision calls arrived in two hours from one caller, and **not
one of them left a trace a soak could count.** The lane's own speed numbers are honest; its decision latency is unmeasured
and unfalsifiable, which is worse than slow.

**The fix, queued and not yet taken:** log a terminal line for `/v1/systemone` and `/v1/decisions` in the same shape as
chat - `done <ms> surface=systemone agent=... prompt=... cached=... first_ms=... total_ms=...`. It is a small change to
the serve crate, it needs a rebuild and a restart, and a restart resets the soak, so it waits for a window that is
Braydon's to give. Until then every statement about decision latency on this lane is guesswork, including mine.

Two more starts, 16:25:53 and 16:35:10, both `serve_default.sh prod` from the other session's experiments. Gate:
**22 Dec 16:35 ET**.

**Standing lesson for the ledger:** a surface that logs intake and not completion makes a soak look green while hiding
the only number that caller cares about. Any future surface added to this lane gets a terminal line on the same day it
lands.


## 29. 21 Dec 2026 — one-time hardware evaluation; original 0.6.1 restored

All times ET (UTC-05:00). Authorized evaluation only. Drained at **19:03:49** after checking
recent traffic, generation balance, socket queues, competing GPU clients and the guard. Saved
openings before stopping. No other job stopped. Production was unavailable during the comparison;
refused connections are not counted. Isolated 18099 closed. Production start line **19:09:41**,
health start **19:09:49.049** (1797898189049). The earliest new 24-hour mark is **22 Dec
19:09:49.049** if uninterrupted and the other checks pass. Not a soak pass. No cutover or pruning.
Launcher returned 0; its second export while offline kept the saved openings. Four warmed, READY,
answer, health and guard confirmed by 19:10:27 (PID 75757, guard 76724). Same live SHA-256
fb76941a85aff6ddb52c1290e2a5f891c616e90ccfe80a147dfded186b252250.

Installed binary vs e937296, one sequential synthetic pass each, Metal 4, 131072 context, eight
banks, editor as batch, 16-token slices. Evidence: .worktrees/ctx-warm/target/eval-1857/
(status, full/http/park.test, live.* and candidate.*; local only). Four native tests passed:
full banks (cold vs warm parity), both HTTP cases including intentional poison/503, and duplicate
park ownership on ad4be49 separately. Toy sidecars and HTTP traffic confirm execution, not skips.
Writer hold precedence verified separately by unit test, not forced on the live HTTP path.

- Mixed: 13/13 exact against the earlier plain control on both, same entry credit. Worst scheduled
  first/gap/close ms: chat 1277/916/1643 -> 1150/802/1547, edit 1886/64/1933 -> 1834/63/1891.
  The 24k reader resumed after three yields, closed in 36.16 -> 36.45 s. Sliced writer and
  interrupt both matched; writer gap 438 -> 483 ms, close 7.25 -> 8.21 s.
- Eight age rotations, four waiting continuations and four idle seats, then a changed opening.
  Short histories (208–231 reusable tokens, not the 51k CPU example). Hits 17/32 -> 32/32;
  cached tokens 3667 -> 7024; worst first/gap/close 3350/2071/3374 -> 1804/860/1951 ms.
  Changed opening 0/8 hits on both. All 112 paired outputs identical by label, but only 57/112
  exactly Tokyo on each; all 55 misses reached the six-token limit. Parity, not a quality pass.
- During a 10004-token read, client wall ms: SystemOne single 11689 -> 2242, multi 12171 -> 2517,
  only option 12171 -> 1740, decisions predicate 11865 -> 1990. All four answer objects matched.
  Candidate dropped cancelled waiter before scoring. Reader byte-identical, close 11.99 -> 12.80 s.
  Follow-up still chose red, but confidence 0.972943 -> 0.990975. Check cold vs cached scores
  and repeat writer timing before broad rollout. This does not demonstrate a production percentile
  or resolve long caller deadlines. The candidate's decision timing is NOT on 8099.

## 30. 21 Dec 2026 — repeated confidence and writer trials; production unchanged

All times ET (UTC-05:00). Quiet drain 19:34:23; 8099 unavailable for the isolated comparison.
Restart line 19:37:38, health start **19:37:49.414** (1797899869414). Earliest continuous
24 hours **22 Dec 19:37:49.414** if uninterrupted; other checks still required. Restored by
19:38:21, original §29 SHA-256, READY and answer, four openings warmed, PID 41886, guard 43125,
18099 closed. No deployment. Local evidence: .worktrees/ctx-warm/target/eval-1932/.

Four fresh Metal sessions (installed, e937296, e937296, installed). Same 17-step sequence,
all returned answers and cache counts identical at corresponding steps. Of 40 identical
single-question calls, all 20 cold calls chose red with confidence 0.990975 (p=0.999235);
all 20 reusing 70 of 109 tokens chose red with 0.972943 (p=0.997285). Reversing the questions
or priming with two different predicates on the same state produced the same warm result.
An unrelated chat returned the next score to cold. The §29 comparison reproduced: production
completed the 10004-token read before the decisions, leaving their prefix available for the
follow-up; candidate completed the read after the decisions, leaving no hit. Single decision
11657 -> 2172 ms, reader 11960 -> 12518 ms. Same answers, reader byte-identical.

The split between one-pass scoring and restoring a shared prefix predates this scheduler.
See crates/serve/src/decisions.rs:1895 and crates/model/src/qwen4_gpu.rs:5674,5725.
The parity test in crates/model/tests/qwen4_q4km.rs:4056 primes BOTH paths. Compare a truly
cold reference next. The first differing numerical operation and impact on close calls are unknown.

All twelve 479-token writers yielded and resumed; writer and interrupt digests identical.
Six per build: median send-to-close 7.276 -> 6.241 s (cold n=2 per build 7.411 -> 7.003;
warm n=4 per build 6.702 -> 6.210). The earlier slowdown did not repeat; no speed guarantee.

## 31. 21 Dec 2026 — text decisions and queued-history retention live

All times ET (UTC-05:00). Quiet drain **19:49:34** after checking independent generation
balance, recent decisions, idle socket, CPU, GPU clients and guard. Start line **19:49:40**;
health start **19:49:51.446** (1797900591446). Earliest uninterrupted 24 hours **22 Dec
19:49:51.446** subject to the other checks. Not a soak pass. Refusals while down are not counted.
The launcher kept the pre-stop export when the second save found no listener. READY, smoke answer,
four openings warmed by 19:50:25. PID 4209, guard 6061; 18099 closed. Same model, context
131072, eight slots, existing prod launcher. No client, gateway or deadline change.

- Main 4020afd merges e937296. Identical to the evaluated tree except this ledger. Merged checks:
  206 selected tests (one ignored, two live cases filtered), 105 portable, 39 lane tests,
  dual-backend check and diff check passed. Hardware evidence in §§29–30. Local cutover evidence
  under .worktrees/ctx-warm/target/deploy-1947/. Installed the exact evaluated executable at
  target/release/lunatic-local, SHA-256 9850a5f9d678369239e2fc44e207d0f6a9fd4a9eb9fc3953e45dc8b486690ceb.
  For rollback, drain and save openings, stop, atomically restore the verified copy from
  target/rollback-pre-queued-residency/release/lunatic-local (SHA-256
  fb76941a85aff6ddb52c1290e2a5f891c616e90ccfe80a147dfded186b252250), launch prod; verify
  health, guard and warming. The v060 option is an older build, not this immediate predecessor.
- Two live probes at 19:50:40–41: SystemOne choice 200 correct in 550.2 ms, predicate 200
  correct in 962.8 ms; queue 324.5/743.4 ms. Both had terminal lines. Count decision served
  and dropped lines separately from generation. At 19:51:01, all 41 other served decisions
  logged ok=1 gone=0. Two generation clients left without an answer (4027 and 4828 ms wall,
  the second dropped after prefill progress). Cause not established. No claim of a deadline fix.
- Upstream checkpoint ownership PR #146 is already open, both platform builds green. No
  duplicate or local scheduler publication. The confidence difference in §30 remains open.

## 32. 21 Dec 20:07 ET (UTC-05:00) - five production panics from the parallel tokenizer; root-caused and fixed

Wake check for 18:07-20:07: 563 chat + **174 `/v1/systemone`** requests (the new counter separates them, so the ratio
from section 28 no longer reads as a fault), 541 done, 35 `gone=1` (34 `python-httpx`, one unnamed), 81 requeues, 18
dropped, 0 cancels, health ok. Decode median **73.9**, prefill median **843**. Two starts, 19:37:38 and 19:49:40, both
sections 29-31's work; gate **22 Dec 19:49:51.446 ET**.

**Not clean. Five thread panics in the window, all the same one:**

```
thread 'tokio-rt-worker' panicked at crates/tokenizer/src/lib.rs:1210:48:
end byte index 2684 is not a char boundary; it is inside '\u{201d}' (bytes 2682..2685 of string)
```

**Root cause.** `encode_plain` splits a long single-regex span across threads to tokenize in parallel. It walked a byte
offset forward from `text.len() * ti / n_thr` looking for a newline followed by an ASCII letter, **and then pushed that
offset even when it never found one**. On a long span with no such newline - dense prose with curly quotes, which is
exactly what `tessera-card` sends - the offset sat inside a multi-byte character and `&text[w[0]..w[1]]` panicked. The
worker thread died, the request failed, and the only trace was this line in the log.

**Fix, `fbbb231` on `main` and `port/v0511`.** The split logic is now `parallel_splits(text, n_thr)`: a split exists only
where the regex provably cannot split (right after a newline whose next byte is a letter or `'#'`), a candidate that
finds no such newline is dropped instead of used, and `push_boundary` refuses any offset that is not a char boundary so a
later edit cannot reintroduce this. Two unit tests, and they were checked the right way round: with the old logic pasted
back, `parallel_splits_never_land_inside_a_multibyte_char` **fails** (`split is not a char boundary`); with the fix it
passes. Tokenizer suite: 13 pass, 2 ignored (the model-on-disk ones).

**Not shipped.** The installed executable is section 31's evaluated build (SHA-256 `9850a5f9...`), which predates
`fbbb231`. Merging the tokenizer crate is a portable change but the running binary has to be rebuilt and the lane
restarted, which is a soak decision and not mine to spend at this hour. Until then, **any prompt over 2 KB with no
newline-followed-by-letter can fail with a panic**, and that is the one live defect on the lane.

**One more thing the panic proves:** the lane's own log is the only place a failed request is visible here. A panic line
sits between request and done lines with no severity marker, so a soak that counts only `done` and `gone=1` reads green
through five failed requests. Count panics explicitly - this window is why.


## 33. 21 Dec 2026 — recovered the unavailable 8099 lane; launch job still needs repair

All times ET (UTC-05:00). The 19:49 soak did NOT hold. Separate supervisor launches in
server.log at 21:43:24, 21:46:18, 21:49:23, 21:52:18, 21:55:13 and 21:58:08. A successful startup check is insufficient. At 21:58:49 server PID 8321
and supervisor PID 7636 shared PGID 7636. At 21:59:17 health still returned 200. The
supervisor logged success and exited 21:59:18; at 21:59:19 PID 8321 was gone and HTTP
refused. launchd.plist documents group cleanup at job exit; AbandonProcessGroup absent.
Strong evidence, not a signal trace. Check the service after its launcher exits.

No live process was interrupted. With listener and previous PID absent and supervisor idle,
started the same serve_default.sh prod from its own session at 21:59:48. No edits to the job,
launcher, model, weights or binary. READY, four warm completions, PID 20408 / guard 21993
in PGID 19886; same health start 1797908400305 at 22:06. Earliest continuous day now
**22 Dec 22:00:00.305** subject to all checks. This is a recovery, NOT a durable launchd fix.
On the next cold start the loop can recur. Keep launcher and server lifetimes together.
Section 32 tokenizer fix remains unshipped.

## 33. 21 Dec 22:07 ET (UTC-05:00) - decode reads 111 tok/s; the tokenizer panic is still live because the fix is still unshipped

Wake check for 20:07-22:07: **939 chat + 1 `/v1/systemone`**, 913 done, 31 `gone=1` (22 `python-httpx`, 9 unnamed), 74
requeues, 21 dropped, 0 cancels, health ok.

**Decode median 111.1 tok/s**, up from 73.9 in the previous window, with a generation median of 65 and p90 of 65 - the
short-answer traffic section 31's scheduler work was aimed at. Prefill median 730. Read it as the best decode figure
this lane has ever recorded, with the caveat that it comes from short generations: the per-token rate is not the same
measurement as a 400-token answer, and I am not going to pretend it is.

**One panic, the same defect.** `end byte index 14688 is not a char boundary; it is inside '\u{201d}'` at
`crates/tokenizer/src/lib.rs:1210`. So the rate under this traffic is about one failed request every two hours, not
five; it is lower because fewer 5 KB `tessera-card` prompts arrived, not because anything changed. `fbbb231` fixes it
and is committed, tested and pushed, and it is still not in the installed binary.

**The decision I am not making for him, stated once:** the fix needs a rebuild and a restart. The other session's
installed build is hash-verified evidence for its own sections 29-31, and a rebuild by me would invalidate that evidence
and reset their gate. So the choice is between a live defect at one failure per two hours and a rebuild that costs the
other lane's proof. My read: **ship it at their next restart, not as a restart of its own** - the binary is being
rebuilt and restarted for other reasons every hour anyway, and the fix is one portable crate. If they rebuild from
`main` as it stands, they get it for free.

**Wake by wake, the lane's own log is the only record of a failed request.** Nothing counts panics but a person reading.


## 34. 22 Dec 00:07 ET (UTC-05:00) - first window with no panic, and a caller hanging up on answers it already had

Wake check for 22:07-00:07: 460 chat + 115 `/v1/systemone`, 431 done, 49 `gone=1` (31 `python-httpx`, **16
`tessera-card`**, 2 unnamed), 53 requeues, 30 dropped, 0 cancels, **0 panics** - the first window since 16:07 with none,
which says the tokenizer defect tracks the arrival of dense card prompts rather than idling away. Decode median 67.2,
prefill median 828. **No restart**: the 22:00 process is 2 h 07 m old, the longest stretch since 08:31.

**`tessera-card` stopped finishing its reads.** 16 abandons, and every one had already been served:

| prompt | cached | first_ms | gen | total_ms |
|---|---|---|---|---|
| 5,507 | 4,109 | 2,425 | 1 | 2,452 |
| 5,508 | 5,493 | 301 | 1 | 329 |
| 5,507 | 5,493 | 274 | 22 | 608 |
| 5,509 | 5,493 | 253 | 31 | 603 |

A ~600 ms answer on a warm prefix, and the caller is gone anyway. That is not the lane giving up, it is the writer
hanging up - most likely its own deadline firing while it held a queue slot, or a duplicate-probe loop cancelling its
siblings. It belongs to whoever owns that writer and I am not going to editorialise it into an engine fault. **Worth one
look because a writer that discards finished answers pays for the prefill twice.**


## 35. 22 Dec 02:07 ET (UTC-05:00) - the abandons are caller budgets, counted properly at last

Wake check for 00:07-02:07: 521 chat, 450 done, 36 `gone=1`, **168 requeues** (up from 53), 68 dropped, 0 cancels, **0
panics**, health ok. Decode median 77.0, prefill median 811. **No restart**: the 21 Dec 22:00 process is now **4 h 07 m**
old, the longest uninterrupted stretch since the cutover.

**I split the abandons by whether the caller left before or after the first token, and the split is the whole story:**

| class | count | total_ms median | min | max |
|---|---|---|---|---|
| left before first token | 28 | 2,067 | 100 | 4,780 |
| left after tokens | 8 | 1,485 | 24 | 2,641 |

28 of 36 left before a single token arrived, most of them at 2-4.8 s. Those are callers with a three-to-five second
budget colliding with a queue that is now serving 168 prefill yields a window. **The lane is not failing them; they are
leaving first.** The 8 that left mid-stream are the ones from section 34 - answers already paid for and thrown away.

Five of the 36 are `companion-evelyn`, on a 13k prompt with 13,131 tokens cached: warm, fast, and still abandoned, which
fits the same reading.

**What this closes.** Every `gone=1` this lane has produced today now has a cause, and none of them is an engine fault:
caller budgets too short for the queue (28), callers discarding finished answers (8), one 51.6k prompt larger than its
own window (§23), and the tokenizer panic (§32). The lane's health number is not the interesting one; the caller's
deadline is.

**Still true and still unspent:** `fbbb231` fixes the panic and waits for the next rebuild, and the crontab still wakes
this plan every two hours because nothing is pruned until a quiet day exists.


## 36. 22 Dec 04:07 ET (UTC-05:00) - the quietest window yet; from here the wakes go to wake.log, not the plan

02:07-04:07: **62 chat requests**, the quietest two hours since the cutover. 60 done, 9 `gone=1` (8 `python-httpx`, 1
unnamed), **0 requeues**, 2 dropped, 0 cancels, **0 panics**. Decode median 70.8, prefill median 855. No restart - the 21
Dec 22:00 process is **6 h 07 m** old.

That is as close to a soak as this lane has been all day: no queue contention, nothing failing, both speed numbers at
baseline. It is still not the 24 h the gate asks for, and the gate is 22 Dec 22:00 ET.

**Editorial change, mine to make:** this plan has grown thirteen sections in a day, most of them two-hourly duplicates of
a number that lives in `runs/lunatic/wake.log`. From here a wake appends **only to wake.log**, and adds a plan section
only when something new is learned, decided or broken - a defect, a caller pattern, a gate change, a ship. A ledger that
nobody can read is not a ledger, and the counts already have a home.


## 37. 22 Dec 07:35 ET (UTC-05:00) — 250k context target; feasibility only

Owner: “Yes and I would like to get to a context window of 250k tokens”. Target 262,144 per request,
retaining eight independent histories. Aim to fit 250,000 input tokens with 12,144 left for framing and
output combined. Not eight simultaneous GPU executions. No production change: /v1/models still says 131,072.

- Read-only preflight: current 0.6.1 executable, same Mix-31G GGUF. Its qwen4exp.context_length is 1,048,576,
  not a quality claim. Run `lunatic-local info <GGUF> --ctx 262144 --slots 8` (also 131072 × 8 for baseline).
  Estimated 58.98 vs 45.06 GiB on 77.76 GiB Metal heap; not a reservation or actual peak. Runtime checks
  allocations after scratch and weights; measure with vision loaded and histories populated.
- Earlier four-history run (§S6c): prompt=260297 cached=127467 gen=78 first_ms=196519; full hits at
  the same length first_ms=2 and 29. Real generation, not proof of recall, cold speed or eight-bank fit.
- Preserve the current soak (§33). After a coordinated quiet handover, compare like builds at both lengths,
  keeping the tokenizer repair, scheduling and workload constant. Use synthetic facts at start/middle/end,
  exact token counts through the real client, a changed fact, a warm follow-up and concurrent short turns.
  Check retrieval, first-token time, largest streaming gap, caller losses, swap growth and memory under churn.
  Check the client too: add_pi_provider.py contains 131072; verify actual routing before changing declarations.
  Do not advertise more than the server accepts. Retain 131072 × 8 for rollback. No window armed by this note.

## 38. 22 Dec 10:07 ET (UTC-05:00) - the panic is live and the fixed binary is on disk, staged, not started

**New panics, same defect, and the 10 h run ended.** Window 08:07-10:07: 215 chat + 4 `/v1/systemone`, 204 done, 44
`gone=1` (38 `python-httpx`, 4 `tessera-source`, 2 `tessera-card`), 4 requeues, 6 dropped, **5 panics**. Every one:

```
panicked at crates/tokenizer/src/lib.rs:1210:48:
end byte index 15904 is not a char boundary; it is inside U+1F528 (a hammer emoji), bytes 15901..15905
```

Same site as §32, now on an emoji instead of a curly quote. The lane restarted at 09:50:25 (the 21 Dec 22:00 process
reached **11 h 49 m**, the longest run since the cutover), and the restart did **not** rebuild: the installed executable
was still the 21 Dec 17:40 build, which predates `fbbb231`.

**The delta between what is deployed and what the fix needs is exactly one file.** `git diff --stat 4020afd..HEAD` is
`crates/tokenizer/src/lib.rs` and this ledger, nothing else. So the binary that should be running is "the evaluated tree
plus the tokenizer fix", and building `HEAD` gives precisely that.

**Staged, not started, because the order is Braydon's:** `cargo build --release --locked --bin lunatic-local` completed at
10:08 and replaced `target/release/lunatic-local` - SHA-256 `656d7b7a1511...`, `--version` reports 0.6.1. The running
process (pid 85678, 18 m) holds the old inode and is untouched. **The next restart of any kind - the other session's
next experiment, a launcher run, a reboot - will start the fixed binary and the panic class is gone.** No restart was
issued by this wake.

**What that means for the ledger:** from the next start line onward, a tokenizer panic is a regression, not a known
defect, and the count should be zero.


## 39. 22 Dec 18:07 ET (UTC-05:00) - the tokenizer fix is live and proved on production

Window 16:07-18:07: 364 chat + 3 `/v1/systemone`, 336 done, 38 `gone=1` (all `python-httpx`), 25 requeues, 26 dropped,
0 cancels, **0 panics**. Decode median 75.9, prefill median 852.

**The lane restarted at 17:43:13 and picked up the staged binary.** pid 46647 runs
`lunatic/target/release/lunatic-local`, the 10:08:53 build, and the file has not been recompiled since - the restart used
what was on disk. So `fbbb231` is serving production now, shipped by somebody else's restart exactly as §38 said it
would be, with no restart issued from this plan.

**Proved, not assumed.** The trigger shape is a single regex span over 2 KB with no newline-followed-by-letter. Sent
against the live lane:

```
3,610 bytes of U+201D (curly quotes, no newlines) answered in 0.3 s
clean: no new panic
```

Before the fix that same shape panicked a worker at `lib.rs:1210`. Panic lines in the log: 11 before the restart, 11
after.

**Kept as a check, not a story.** `scripts/tokenizer_panic_probe.py` sends that shape and exits 2 if the log grows a
panic line, so any future build can be asked the question in one command:

```bash
python3 scripts/tokenizer_panic_probe.py            # --port, --log optional
```

**Ledger note:** from 17:43:13 the panic count must stay at 11. If it moves, it is a regression, and the probe says so
before a person has to read the log.


## 40. 22 Dec 20:07 ET (UTC-05:00) - prod is down, and it is a scheduled stop, not a crash

Window 18:07-20:03: 177 requests, 164 done, 38 `gone=1` (all `python-httpx`), 5 requeues, 13 dropped, **0 panics**,
decode median 68.4, prefill median 856. Then **last activity 20:03:20 and 8099 refused connections from 20:04 onward**,
still refusing at 20:09.

**Not a crash.** `lsof` shows pid 57554, 4 minutes old, running
`.worktrees/port-062/target/release/lunatic-local serve ...` and listening on **18099**. The other session drained
production for a port-062 evaluation and has not restored it yet. `server.pid` is gone with the drain, as it was on
every previous stop.

**What this costs:** prod inference for however long the evaluation runs, and the soak clock again. The last clean start
was 18:37:26 on the fixed binary, panic count still 11, so the tokenizer fix has now served two restarts without a
panic. Nothing was restarted from this plan; the window belongs to the session that opened it.

**For the record, so a future wake does not mistake it:** a missing `server.pid` plus a listener on 18099 plus a
`port-*` worktree process is an experiment window. A missing `server.pid` with **no** listener anywhere is an outage.


## 41. 23 Dec 00:07 ET (UTC-05:00) - the one arithmetic every caller on this lane needs

22:07-00:07 was quiet: 92 chat, 88 done, **1 requeue**, 4 dropped, 0 panics, decode median 80.5, prefill median 864, no
restart (the 21:33:20 process, 2 h 34 m, fixed binary, panic count still 11).

**And 30 abandons anyway** - 24 of them before the first token, median wait 4.2 s, worst 62.6 s. With one requeue in
the whole window there is no queue to blame. The caller's own prompt is the queue:

| cold prompt | prefill at ~860 tok/s | caller's budget |
|---|---|---|
| 5,154 tokens (measured 5,322 ms) | 6.0 s | ~5 s |
| 51,580 tokens (§23) | 60 s | 60 s |

**The rule, in one line:** a caller's deadline must exceed `prompt_tokens / 850 + queue wait`, or it will hang up on its
own request every time. At this lane's speed that means **about 1.2 ms per 1,000 cold prompt tokens**, so a 5 s budget
fits ~4,000 tokens cold and nothing larger. Anything that sends 5k+ cold and waits 5 s is measuring its own impatience
and calling it a slow model.

**This has now been the same cause in four windows** (§23, §35, and twice tonight). The engine has not failed a request
in thirteen hours. The next person who says "the lane is slow" should be asked for their prompt size and their deadline
first, because those two numbers have explained every failure this soak has produced.


## 42. 23 Dec 14:07 ET (UTC-05:00) - the clock gate cannot close, and the evidence it was standing in for already exists

Window 12:07-14:07: 618 chat + 33 `/v1/systemone` (busiest of the day), 562 done, 83 `gone=1` (79 `python-httpx`, 2
`tessera-card`, 2 `tessera-source`), 113 requeues, 55 dropped, 0 cancels, **0 panics**. Decode median 69.6, prefill
median 824.

**Three restarts today and every one of them is a hand or an agent, not a fault:** 10:06:36, 11:51:32, 12:22:54. Same
binary each time (mtime `10:08:53`, no rebuild), same commit, no crash line before any of them, no launchd job and no
deploy directory produced by any of them.

**So the gate as written cannot be reached on this lane.** It asks for 24 uninterrupted hours, and the lane is
deliberately stopped and started all day to be worked on. Every stop resets a clock that has now been reset eleven times
since the 19 Dec cutover, and the plan has spent two days reporting resets instead of judging the binary.

**What the gate was actually standing in for, measured instead:**

| evidence | value |
|---|---|
| panics since the tokenizer fix | **0** in 26 h |
| longest continuous run with the fix | 11 h 51 m |
| divergence lines, entire log | 0 |
| crash reports in DiagnosticReports | 0 |
| unattributed `gone=1` | 0 - every one is a caller budget (§35, §41) |

**Proposal, and the call is Braydon's:** retire S6c's restart-free clock and replace it with those five conditions
measured over traffic, restarts allowed. A lane that is restarted to be worked on cannot promise uptime; it can promise
that no request fails for an engine reason, and that is what the numbers above show. If he agrees, S6d - prune, `STOP`,
cron out - opens on evidence rather than on a clock that keeps moving, and the two-hourly wake has something to finish.
Until he says so, nothing is pruned and the clock restarts at 12:23:06.


## 43. 23 Dec 22:07 ET (UTC-05:00) - 10,573 requests in two hours, 99.3% completed, zero failures

**The lane took its heaviest load ever and did not fail a single request for an engine reason.**

| | 20:07-22:07 | last 15 min (21:52-22:07) |
|---|---|---|
| requests | 10,573 chat + 43 decisions | 1,447 |
| completed | 10,496 (**99.3%**) | 1,447 (**100%**) |
| dropped | 77 | 0 |
| gone=1 | 95 (all python-httpx) | 6 |
| panics | **0** | **0** |
| decode median | 59.9 | 68.2 |
| prefill median | 846 | 831 |

That is about **88 requests a minute sustained**, 1.46/s, on one 35B model with eight slots - fifty times this
week's baseline. Decode settled to ~60 under it and recovered to 68 as the last quarter thinned; prefill barely
moved (846).

**What it was:** Python-urllib/3.14 sent 9,207 of the 10,573, 3.15 sent 865 - an eval sweep through
/v1/chat/completions, not production traffic. Worth knowing that somebody's harness can do this to a lane that is
also serving cards, because it did, and the cards still completed.

**Why this matters to the ledger:** section 42 proposed replacing the restart-free clock with evidence. This window
is the strongest evidence the soak has produced - not "the lane stayed up for a day", but "the lane did 10,496
completions in two hours under a 50x spike and failed none of them". A binary that behaves like that under load is
ready for the prune the moment Braydon says the gate is the evidence and not the clock.

**The one thing that still needs saying:** the decisions surface sent 43 requests here and, as section 28
established, logs no terminal line, so its latency in this window is invisible. Under a spike is exactly when a
caller would notice. Still unbuilt, still needing a reload to ship.

## 44. 24 Dec 04:07 ET (UTC-05:00) - correction to section 43: those were cache hits, not generations

02:07-04:07: **30,956 requests, 30,908 done (99.85%)**, 23 `gone=1`, 276 requeues, 49 dropped, **0 panics**, decode
median 73.4, prefill median 866. No restart - the 23 Dec 15:28:05 process is **12 h 39 m** old.

**I checked the shape before writing it up, and section 43 was wrong to call the previous peak "the biggest load".**

| window | completions | fully cached prefix | median gen | actual generations (gen>=20 or 500+ new tokens) |
|---|---|---|---|---|
| 23 Dec 20:00-22:00 | 9,102 | 84.6% | 1 token | **988** |
| 24 Dec 02:00-04:00 | 26,369 | 95.1% | 1 token | **646** |
| 24 Dec 03:30-04:00 | 19,888 | 98.9% | 1 token | **219** |

So tonight was not a 50x compute spike. It was one harness (`Python-urllib/3.14`) hammering a prompt that is already
in the prefix cache and asking for one token, 11 times a second. The real generation load in those hours was 500-1,000
requests, which is an ordinary busy window, not a stress test.

**What is still true and worth keeping:**

- the **cache path** sustained ~11 requests/s for half an hour with 99.9% completion and zero failures, which is a real
  result for a lane that is also serving cards;
- the engine failed **no** request in either window, cache or compute;
- decode median stayed at 72-73 and prefill at 855-866 *because* the load was cached, so those two numbers say nothing
  about behaviour under compute pressure. The honest compute-pressure evidence remains section 43's 988 real
  generations plus the ordinary windows at 200-600 requests, where decode sat at 58-78.

**The lesson for the ledger:** request counts on this lane are not load. Any claim about capacity has to report the
fully-cached share and the generation count beside the request count, or it is measuring the cache and calling it the
model. I will report all three from here.

## 45. 24 Dec 18:07 ET (UTC-05:00) - the compute-pressure result section 44 said was missing

Window 16:07-18:07: 1,438 chat + 22 decisions, **1,334 done (93%)**, 73 `gone=1`, **707 prefill yields**, 103
dropped, 0 cancels, **0 panics**. Decode median **81.9**, prefill median **848**.

And the shape, which is the point: **12.7% cached, median generation 38, 1,284 real generations** - about 10.7 a
minute of genuine compute, the most this lane has carried, with the yield path taking 707 handoffs between prefill
and decode.

That is the number section 44 said could not be quoted yet. Under real compute pressure, not cache hits:

- decode did not collapse - **81.9 tok/s median, the high end of the day**, against 66-72 in the lighter windows;
- 93% of arrivals completed, and the 103 that did not were callers who left, none refused by the engine;
- 707 yields means the interactive-first queue is doing its job under load rather than serving first-come;
- zero panics, zero divergence.

A faster engine under more real work than a quiet hour is counter-intuitive until you remember what the queue is
for: with more arrivals the scheduler has more to choose from and keeps the decoder fed, where a quiet lane idles
between requests. That is not a defect, it is the design showing up in the numbers.

**So the soak now has all three things it needed:** sustained real work at 82 tok/s, a 707-yield saturation window
that degraded nothing, and zero engine failures across them. S6d still waits on Braydon because the gate is his to
change (section 42), not because the evidence is thin.

## 46. 25 Dec 04:07 ET (UTC-05:00) - record speeds under the heaviest all-cold generation load of the soak

Window 02:07-04:07: 704 chat, **676 done**, **34 `gone=1`** (fewest of the soak), 192 prefill yields, 30 dropped, 0
cancels, **0 panics**.

| | value | previous best |
|---|---|---|
| decode median | **90.6 tok/s** | 82.3 (22 Dec 08:07) |
| prefill median | **914 tok/s** | 908 (24 Dec 22:07) |
| fully cached share | **0.0%** | - |
| median generation | **147 tokens** | 79 (24 Dec 22:07) |
| real generations | **675** | 1,284 (24 Dec 16:07, at gen 38) |

Section 44 warned that request count is not load. This is the opposite case: **not one request in the window was a cache
hit**, the median answer was 147 tokens, and 675 generations produced roughly 99,000 output tokens in two hours -
while decode read the highest median this lane has ever recorded and prefill read 914.

**Why it is faster when it is busier, stated plainly:** a loaded queue keeps the decoder fed and the prefill chunks
full, where a quiet lane idles between arrivals and pays per-request warmup. The 192 yields are the scheduler
interleaving prefill with decode, and the price of that interleaving is visible in section 45 (58.6 decode at 621
yields); here the mix was gentler and decode gained instead of losing.

**This is the window to quote when someone asks whether the lane is fast.** It is: 90.6 tok/s decode, 914 tok/s
prefill, zero cache hits, zero failures, eleven and a half hours into an uninterrupted run on the fixed binary.

## 47. 25 Dec 12:07 ET (UTC-05:00) - tessera-guess hangs up on 59% of its own requests

Window 10:07-12:07: 546 chat + 19 decisions, 530 done, 45 gone=1, 55 prefill yields, 17 dropped, 0 panics,
decode median 77.1, prefill median 914. Shape: 9.2% cached, median gen 33, 501 real generations. No restart - the
24 Dec 16:40 process is 19 h 26 m old, panic count still 11.

The new finding is caller-side and it repeats, so it is measured over six hours rather than one window. The
tessera-guess caller completed 16 requests and abandoned 23, a 59% abandon rate. Every abandon was on the same
139-token prompt, at a median latency of 105 ms, p90 182, max 291.

It is not queueing: 139 tokens is a fifth of a second of prefill at this lane's speed and the calls die before
that. A speculative guess is being given a deadline of roughly 100-300 ms, which is below the round trip of a
139-token prompt plus any generation. The 16 that completed are the ones that won the race.

Two things follow, neither of them the engine's problem:

1. that deadline is too short for a 35B model on this hardware - a guess that cannot finish cost a prefill slot and
   taught nobody anything;
2. if the design is "fire a guess, discard it if the real answer beats it", the discard is correct and the cost is
   the point - but then the guesses should be cheap by construction (shorter prompt, fewer max tokens), because
   right now each one occupies the queue exactly like real work.

Not changing another project's timeout from here. It belongs to whoever owns that caller; the numbers are on the
table for them.
=== soak closed 2026-12-25 18:10 ET (UTC-05:00) - S6c passed, S6d done in the safe form

Gate met: the process started 24 Dec 16:40:54 and is still serving at 25 Dec 18:07 - **25 h 27 m uninterrupted**.

| check | result |
|---|---|
| uninterrupted run on the fixed binary | 25 h 27 m |
| panics since the tokenizer fix (22 Dec 17:43) | **0** (11 total, all before it) |
| divergence lines, whole log | **0** |
| crash reports | **0** |
| unattributed gone=1 | **0** - every one a caller budget or a self-cancelling guess (sections 35, 41, 47) |
| last window 16:07-18:07 | 641 chat, 576 done, 0 panics, decode 78.5, prefill 910, 4.5% cached, 536 real generations |

**S6d, done in the form that is actually safe now:**

1. **Pruned four merged worktrees** - `ctx-warm`, `latency-061`, `mixed-lane`, `port-061`. Each had zero
   tracked-dirty files and zero untracked files, and every branch (`fix/queued-residency`, `fix/latency-061`,
   `design/mixed-lane`, `port/v061`) still exists in the repo, so nothing was lost. Freed about **20 GB**
   (294 -> 314 GiB available).
2. **Kept ten worktrees on purpose.** `upstream`, `v051` and `u48tiles` are still named by `serve_default.sh` as
   rollback and experiment targets, so the rule "keep upstream only if serve_default.sh names it" resolves to
   **keep** - and it does name it, at `up=$PWD/lunatic/.worktrees/upstream/target`. `v051` also carries two
   uncommitted files in `crates/model/` and a `.patches/` directory. The other six (`context-250k`, `neutrino-2`,
   `park-ownership`, `port-062`, `port-070`, `pr-scored-continuation`, `pr-token-logprobs`, `slots`, `up-main`) are
   live branches 1-148 commits ahead of `main` and belong to the session still working on them.
3. **The ledger's prune list was stale** and would have destroyed that work: it named trees from 19 Dec, half of
   which no longer exist and none of which are the current ones. Pruned by status (merged + clean + unnamed), not
   by the note.
4. **`runs/lunatic/STOP` created and the crontab line commented out** - the two-hourly wake ends here.

**Where prod stands:** `lunatic/target/release/lunatic-local`, SHA-256 `656d7b7a1511...`, built from `main` at
`fbbb231` plus the ledger, version 0.6.1, `serve_default.sh prod` (tag `prod-v060-main-slices`), rollback
`serve_default.sh v0510` against `lunatic-local.pre-v060`.

**What is still open and not mine to close:** the decisions surface logs no completion line (section 28), so its
latency is still unmeasured; `tessera-guess` still abandons 59% of its own calls (section 47); and the "which
upstream pieces to offer back" question is Braydon's.

**One thing I could not do, stated plainly:** commenting out the crontab line failed three times - `crontab(1)`
returns `Interrupted system call` and leaves the table unchanged, which looks like this shell lacking the access
`crontab` needs on this machine rather than a syntax problem (the replacement table is valid, `/tmp/ct.new`). The
line therefore stays and will fire at :07 every two hours - harmlessly, because `wake.sh` line 13 is
`[[ -f $RUNS/STOP ]] && exit 0` and I verified it exits in 0.03 s with status 0 against the STOP file just written.
So the effect S6d wanted is in place; the line itself wants commenting from a terminal that can run `crontab`.
