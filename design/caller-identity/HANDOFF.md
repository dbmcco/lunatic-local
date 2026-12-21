# Handoff: the local lane for parallel agents

Written 21 Dec 2026, updated 11:40 ET (UTC-05:00) after the git clean-up, for the agent that takes this over.
Everything here was true at that time; check what is serving before trusting it (section 2).

**Start here.** The repo is `/Users/braydon/projects/experiments/qwen4-local/lunatic`, on branch `main`, clean.
Read section 1 (what he wants), then section 4 (the work), then `design/caller-identity/essence.md`. Branch off
`main` for the lane half; do not build in the repo root's `target/`, prod runs from it (use a worktree, which gets
its own `target/`). Section 8 is the git state. Nothing here is pushed yet (section 8).

## 1. What Braydon wants

His words, 20-21 Dec:

- "near term I want local multi parallel agent capabilities that can have different loaded prompts (eg a companion
  prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well."
- The scenario: "3 companion agents I interact with at a time (maybe 2). Then a tessera coding agent running. Maybe
  other smaller models doing things like triaging transcripts." The Tessera agent's writes are "super small quick
  writes".
- Longer term: fast concurrent local inference so agents can be herded under another agent.
- A 500k context is not the target; he expects Paia memory compaction to cover that.
- How to work: "Don't build guards or rails but do it from a principles perspective." "We just need to do it right."
  "shouldn't the system think about it dynamically?" He wants short summaries.

Judge lane work by first-word time and smoothness with several agents at once.

## 2. What is serving

- The lane: `127.0.0.1:8099`, Qwen4-35B-A3B abliterated mix (31 GB GGUF), Apple M3 Max 96 GiB, Metal.
  One request runs on the GPU at a time. `--ctx 131072 --slots 8` (8 loaded prompts, called banks).
- Binary: `lunatic/target/release/lunatic-local`, version 0.6.0, built from `main`. Up since 08:31:15 ET on 21 Dec.
- Started only by `runs/lunatic/serve_default.sh prod` (in the outer repo `experiments/qwen4-local`). It waits for
  in-flight requests, restarts, re-warms four companion prompts. Environment it sets:
  `LUNATIC_DECODE_SLICE=16 LUNATIC_AGENT_HEADER=x-gw-agent LUNATIC_PREEMPT=batch LUNATIC_QUEUE=sjf
  QWEN4_EXACT_VERIFY=1 LUNATIC_MTL_MATH=safe LUNATIC_KEEP_WARM_MS=1000` plus the batch and plain agent lists.
- Rollback: `runs/lunatic/serve_default.sh v0510` (the previous binary, kept as
  `target/release/lunatic-local.pre-v060`, no decode slices).
- Every restart resets the soak clock. `PLAN-prod-cutover.md` (repo root, branch `main`) is the record; a
  cron job (`runs/lunatic/wake.sh`, every two hours at :07) runs a pi agent that appends to it and commits there.
  Write each restart into that plan with the exact time from the `=== lunatic start` lines in
  `runs/lunatic/server.log`.
- Check before measuring anything: `pgrep -fl "port 8188"`. A ComfyUI process on the same GPU (launchd jobs
  `com.avery.p1stock`, `com.avery.image-eval`) makes the lane about ten times slower. That was the whole of the
  18 Dec "prefill regression" and of the 322-391 tok/s readings in the plan's sections 16-18. Those jobs are not
  ours to stop; tell Braydon.

Reference speeds with the GPU free: reading uncached prompt 770-830 tok/s; writing 72-77 tok/s prose and code,
about 124 tok/s for a file edit sent with a `prediction`; a loaded prompt starts in about 0.2 s.

## 3. What was done, 20-21 Dec

1. **Caller names reach the lane again.** v0.5.10 made the name header configurable and unset by default, so every
   caller had been anonymous since the 19 Dec cutover. `LUNATIC_AGENT_HEADER=x-gw-agent` is on the prod line.
2. **Decode slices** (`crates/serve/src/slice.rs`, the Qwen4 text path of `drain_generation_queue` in
   `crates/serve/src/lib.rs`, `park_turn_end` / `can_park` / `release_park` in `crates/model/src/qwen4_gpu.rs`).
   A writer that has written a slice (16 tokens; 4 if the waiter has not spoken yet) steps aside for a waiter whose
   prompt is loaded, and rejoins the queue as the same prompt plus the tokens written so far. The paused answer is
   pinned so the resume re-reads one token. Card: `design/decode-slice/essence.md` (still PROVISIONAL: only Braydon
   writes the Accepted line; he has used and approved the result in conversation).
3. **Upstream v0.5.11 and v0.6.0 ported** and merged with slices into `main`. Full suite on the merged branch:
   140 suites, 455 passed, 0 failed, 59 ignored. Our old switch-off of the gemv_kq single-block path is removed
   (it passes exact parity since v0.6.0). v0.6.0 is no faster for this model on this chip.
4. **DFlash-2 drafter measured, not adopted.** `models/qwen4_draft/Qwen4-35B-A3B-DFlash2-Q4_K_M.gguf`, started with
   `--draft`. Text identical to MTP in 5 of 5. tok/s drafter vs MTP: JSON 90.6 / 73.1, edit 131.6 / 124.6,
   code 71.4 / 74.4, prose 56.2 / 72.0, chat 50.5 / 72.0. It is chosen at server start, not per request.
5. **Upstream:** PR lunaroute/lunatic-local#141 (decode slices rebuilt on upstream's code, branch
   `pr/decode-slice`, worktree `.worktrees/up-main`), CI green on macOS and Linux, no review yet. Issue #142 (their
   test `qwen4_verify_reuses_only_live_logit_rows` fails on Metal). Six earlier PRs of his are merged upstream.
   Upstream `main` is 11 commits past v0.6.0 and not ported; nothing in it targets this setup.
6. **Tessera card writer** now calls 8099 directly as `x-gw-agent: tessera-card` (done by the Claude session in
   `experiments/Manuel`, Herdr workspace Strategy). 52 requests: first text median 0.21 s, whole card median
   0.76 s. Before, through the gateway and anonymous: 13-114 s.

Measured results of slices (three test agents with 1.7k, 3.8k and 13.5k-token prompts):

| Case | Before | With slices |
|---|---|---|
| Second agent asks 2 s into another's 600-token answer, first word | 9.99 s | 0.17-0.8 s |
| Three agents ask at once, first words | up to 5 s | 0.00-0.87 s |
| Longest pause inside a stream, three writers | n/a | about 0.5 s |
| Two writers, 400 tokens each, against one after the other | - | within a few percent |

Greedy answers are byte-identical sliced and unsliced: 8 of 8 in every run of the identity check, 24 of 24 under a
six-writer stress run, and for a `prediction` edit.

## 4. The work being handed over

Card: `design/caller-identity/essence.md` (this folder), PROVISIONAL. It was challenged once by glm-5.3 and then
reshaped on Braydon's question about doing it dynamically. On the revised design he said "Do this - document what we
have for a handoff". Show him the card and let him write the Accepted line; do not write it yourself.

The problem it answers. On 21 Dec, 09:10-09:30 ET, every caller that came through the model gateway arrived
anonymous. One of them sent cold 76-82k-token prompts (about 100 s each) and 24-27k-token prompts (about 32 s each)
with no cache reuse. A reader gives way only to a named interactive waiter, so small requests sat behind those reads,
and anonymous callers' loaded prompts were evicted.

The design in one paragraph. Only one fact has to travel with a request: whose prompt it is. Urgency is measured,
not declared: the work left before a request can speak (uncached prompt tokens) and how long it has waited. Whoever
can speak soonest goes first; a running reader or writer gives way to anyone who is ready; nobody waits past a
floor. A stated "a person is waiting" survives only as a tie-break. No table of which callers matter.

### 4a. Lane half (this repo; start a new branch off `main`)

Where things are:

- Pick: `pop_next` in `crates/serve/src/lib.rs`. With slicing on it uses `slice::pick_ready` (a held request, then
  a ready request that has not spoken, then the ready request that waited longest), else class first and
  shortest-uncached-first within batch. `pick_next_aged` and `LUNATIC_QUEUE_MAX_WAIT_SECS` exist; prod does not set
  the variable. Braydon agreed to about 3 minutes.
- Give-way for writers: the generation callback calls `slice::steps_aside`.
- Give-way for readers: `LUNATIC_PREEMPT` has two exclusive modes. `batch` (prod): a batch reader stops at a chunk
  end for any interactive waiter (`set_yield_any`). `prefill`: a reader stops at a chunk end when a queued request
  needs less. See `should_yield`, `set_yield_probe`, `Yielded`, `release_park` in `crates/model/src/qwen4_gpu.rs`
  and the `prefill yielded` handling in the server loop. Prefill chunks are up to 2,048 tokens, about 2.5 s.
- Class today: `is_batch_agent` over `LUNATIC_BATCH_AGENTS` patterns; no name means batch.
- Loaded prompts: 8 banks, least recently used evicted, half protected for interactive callers
  (`LUNATIC_PROTECTED_BANKS`).

To build, tests first:

1. A reader gives way to any ready waiter (the `slice.rs` ready rule), not only to an interactive one. This is the
   change that ends the 13-114 s case for callers of every class.
2. The floor: `LUNATIC_QUEUE_MAX_WAIT_SECS=180` on the prod line, and confirm the slice pick honours it (the
   upstream PR's pick does; ours on `main` does not yet take a not-yet-started request past the floor ahead of
   ready ones).
3. `/health` reports how many requests arrived anonymous since start, and how many loaded prompts were evicted.
4. Leave the stated class as a tie-break only.

Hard questions worth real thought before code:

- **Chunk size and exactness.** Giving way sooner than a chunk end means smaller chunks. Chunk size changes GEMM
  tile shapes and so the floating-point path; a prompt read in different chunks may not produce the same later
  tokens. Is "same answer whatever else was on the lane" something a reader must keep, the way writers do? If so,
  the chunk schedule must not depend on who is waiting. AGENTS.md section 5, invariant 3, is the warning.
- **A yielded read and its pins.** A reader that gives way parks its progress. `main` had lost the `release_park`
  call in the port (restored with slices); check every exit path releases, including a caller that leaves.
- **Starvation and thrash.** Soonest-speaker-first with give-way can make a large read stop at every chunk. The
  floor bounds the wait; decide what bounds the number of stops.
- **More owners than banks.** Once every gateway seat is named there are dozens of owners for 8 banks.
  `--ctx 131072 --slots 16` fits (58.84 GiB by `lunatic-local info`; heap 77.76 GiB).

### 4b. Gateway half (not this repo)

- Source: `~/projects/experiments/model-gateway` (branch `main`, a commit on 21 Dec: a failover rework is in
  progress there). Deployed copy: `~/.local/share/model-gateway/app` (not a git repository; `DEPLOYED_TAG` says
  `gw-v2026-12-16-lunatic-restricted`); the repo's `main` is ahead of what is deployed. Listens on 8792.
- An idle pi agent named `router-models` sits in Herdr workspace Paia (pane `w69:pS`) and appears to belong to
  that work. Coordinate; do not edit the gateway underneath it or by hand in the deployed copy.
- What exists: `src/identity.mjs` reads `x-gw-agent` (the seat, `<host>:<herdr pane>`), role, intent, session, turn
  from a pi extension, journals them, and by design forwards none upstream. `src/auth.mjs` knows the authenticated
  consumer of every call. `src/adapters/lunaroute.mjs` is the worked case of a pool adapter adding per-call request
  headers (`requestHeaders`), wired in `upstreamHeaders` in `src/forward.mjs`.
- What to ask for: an adapter for the lunatic pool that sends one header, `x-gw-agent: <owner>`, where owner is
  the seat the caller sent, else the consumer name. Nothing else about the caller, no body change, no change for
  other pools. The gateway also has a 90 s first-token deadline that returns HTTP 200 with an empty stream; a
  plain refusal would serve callers better (the Tessera session asked for it).

## 5. How to check work on the lane

Tests:

```
cargo test --locked --features metal -p serve
cargo test --workspace --locked --features metal --no-fail-fast    # ~25 min, runs beside the live lane
```

Known flake: `flint_eval_logits_batch_swa_wrap_order_and_chat_interleave` (fails under parallel GPU load). Never
loosen a test or a bound to get green; say so instead. `lunatic_serve.sh` refuses to start while a `deps/model-`
test process is running.

Live checks, in `scripts/lane-checks/` (they talk to 8099 and send test agent names):

| Script | What it shows |
|---|---|
| `gate.py` | 8 requests run alone, then again while two other agents chatter; each must be byte-identical. Prints `GATE PASS`. |
| `base.py` | Three agents alone, together three times, and one interrupting a long answer: first words, pauses. |
| `duo.py N` | N writers at once against one after another: overhead, first words, longest pause. |
| `stress.py` | Five long writers, one sampled, one caller that disconnects; identity and no leaks. |
| `check2.py` | Callers leaving mid-answer, class behaviour, a `prediction` edit. |
| `big.py` | A 50k-token agent writing while two small agents ask. |
| `speed.py TAG`, `kinds.py TAG` | Reading and writing speed, with a hash of each answer to compare builds. |
| `../trio.py` | For a person: chat with a companion while a coder and a search agent keep writing. |

Keep live load tests short. Named test agents go ahead of anonymous live callers, and those callers give up after
about 90 s: 71 requests of one `python-httpx` caller were dropped in two hours on 20 Dec while tests ran back to
back. Check `grep "lunatic: dropped" runs/lunatic/server.log` afterwards and report it.

To try a build on the lane without touching prod's files, copy the prod line of `serve_default.sh` into a scratch
script with a different `LUNATIC_BIN`, and go back with `serve_default.sh prod`.

## 6. Standing rules

- Times in ET with the offset. No pushes, PRs or issues without Braydon's word for that one. Nothing deleted without
  his word (worktrees included; see section 8 for the five that remain and why).
- Card before build (`essence` skill), a different model challenges the design, tests first, commit in small steps
  on a branch.
- Never touch ollama. Do not edit under `runs/` beyond the launch script change a task needs; never by hand in the
  gateway's deployed copy.
- Nothing about him, his projects, agent names or local paths in anything sent upstream.
- Synthyra and Navicyte data never goes to z.ai.

## 7. Loose ends

- Who sends the cold 76-82k-token prompts every few minutes with no reuse? Unnamed, through the gateway. About
  100 s of GPU each.
- The pi seats and the `python-httpx` caller are still anonymous until 4b lands.
- The Tessera prompt is not in the start-up warm list, so the first card after a restart reads for about 1.8 s.
- Batched decode (several writers in one pass) is designed in `DESIGN-batched-decode.md` in the outer repo and not
  built; it is the route to more capacity, not needed for the three-or-four-agent scenario.
- Per-request choice between the drafter and MTP would give structured output (Tessera cards, JSON, tool calls)
  the drafter's speed without slowing chat.
- Ideas raised and not started: transcript triage as a batch caller on the decisions endpoints
  (`/v1/decisions`, `/v1/systemone`); a small side model for it only if volume demands; local TTS (a second
  process on the same GPU, so it competes with the lane while speaking).

## 8. Git state after the 21 Dec clean-up

- The repo root is on `main`, which is the trunk and what prod is built from. `fork/main` (dbmcco/lunatic-local)
  is kept current by the wake job. `origin` is upstream (lunaroute/lunatic-local).
- Merged into `main` and their branches deleted: decode slices, the v0.5.11 and v0.6.0 ports, this card and
  handoff. Twelve finished worktrees were removed.
- Worktrees that remain, and why:
  - `.worktrees/up-main` (`pr/decode-slice`): the open upstream PR #141; keep until it is merged or closed.
  - `.worktrees/upstream`, `.worktrees/v051`, `.worktrees/u48tiles`: `runs/lunatic/serve_default.sh` rollback
    variants (ex8v, ex10, ex11 and older) start binaries from their `target/` folders. `v051` also has three
    uncommitted files.
  - `.worktrees/slots` (`feat/qwen4-metal-branch-ckpts`): one uncommitted change to `qwen4_prefill.rs` and an
    untracked test, from an earlier session. Not ours to discard.
- Local branches kept because their tips are not merged into `main`: the old experiment lines (all on the fork) and
  two whose tips exist only locally (`pr/qwen4-exact-mtp`, `pr/serve-queue-sjf`; their content was merged upstream
  by squash).
- Older one-off measurement scripts under `runs/lunatic/` still name removed worktrees (`main`, `slots` builds,
  `upbundle`, `up739`, `pr-a`); they are history, not in use.
- Not pushed, waiting on Braydon's word: `main` is 6 commits ahead of `fork/main`; the outer repo
  `experiments/qwen4-local` is 3 commits ahead of its mirror. The wake job has pushed `main` to the fork before
  and may do so again.
- The outer repo has uncommitted files that are not from this work (an edit to `runs/lunatic/handover_131k.sh`,
  untracked run outputs). Leave them.
- Upstream at 11:37 ET: PR #141 open, CI green, no review or comment; issue #142 open, no reply.
- The lane was not restarted for any of this: same process since 08:31:15 ET.
