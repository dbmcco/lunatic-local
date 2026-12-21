# Upgrade notes - 19 Dec 2026

Repo: `experiments/qwen4-local/lunatic` (LunaRoute's local runtime).
Written by lunatic-upgrade at 09:00 ET (UTC-05:00), Sat 19 Dec 2026.

## State at start, read from the box

- HEAD detached at `ba8d1d9` = **v0.4.3** (10 Dec): *support all 23 GGUF quantizations, multi-shard splits, external MTP & M1-M5 fixes*.
- Remotes: `origin` = github.com/lunaroute/lunatic-local (upstream, read only), `fork` = github.com/dbmcco/lunatic-local, `mirror` = dbmcco@192.168.86.245:/home/dbmcco/mirrors/git/experiments_qwen4-local_lunatic.git.
- Worktrees: main (detached), `.worktrees/main` perf/qwen4-metal-interleave, `.worktrees/metal` fix/m3-qwen4-prefill, `.worktrees/upstream` feat/vision-chat-metal, plus pr, pr-a, pr-b, slots, u48tiles, up739, upbundle, v051, red, bis-13d711f, bis-88c2e6e.
- Live service: PID 35730, 1d 05:46 elapsed, `.worktrees/upstream/target/export8/release/lunatic-local` (built 17 Dec 09:56 ET) serving `models/Qwen4-35B-A3B-abliterated-GGUF/Qwen4-35B-A3B-abliterated-Mix-31G.gguf` on 127.0.0.1:8099 with `--ctx 131072 --slots 8` and the mmproj at `qwen4-local/models/mmproj-staging/mmproj-F16.gguf`. cwd `qwen4-local/`, so relative `models/` resolves to the shared model dir one level up.
- Deployed source: `.worktrees/upstream` @ `8123841` on `feat/vision-chat-metal`, clean tree. That is what our deployment is, not v0.4.3.
- Newest upstream release: **v0.5.10** (`git fetch origin --tags`, fetched today). v0.4.4 through v0.5.10 all exist above our HEAD.

## 1. Inventory of our fixes

### 1.1 Branches

| branch | tip | date | not in v0.5.10 | behind v0.5.10 | commits over v0.4.3 |
|---|---|---|---|---|---|
| perf/qwen4-metal-interleave | 8a81fc4 | 12-14 | 3 | 84 | 39 |
| fix/m3-qwen4-prefill | eb80993 | 12-14 | 1 | 120 | 1 |
| pr/serve-queue-sjf | 8776b4d | 12-15 | 1 | 69 | 52 |
| pr/qwen4-banks-grow | 20a6a39 | 12-14 | 1 | 66 | 55 |
| pr/serve-request-logs | aaacd5a | 12-15 | 1 | 66 | 55 |
| feat/qwen4-metal-branch-ckpts | c064cf9 | 12-14 | 4 | 76 | 48 |
| feat/qwen4-metal-0.4.8-bank-anchors | 17bb169 | 12-15 | 22 | 71 | 71 |
| feat/serve-lane-interactivity | 2c534cc | 12-18 | 4 | 33 | 91 |
| feat/vision-chat-metal | 8123841 | 12-17 | 32 | 67 | 85 |

These branches are parallel lineages, not a stack: no tip contains another. They diverged at `4c00cb9` (serve-lane-interactivity against vision-chat-metal) and `9ce565e` (0.4.8-bank-anchors against vision-chat-metal). Several fixes exist twice, once per lineage, under different hashes, which is why the raw count (69) is larger than the distinct set (52).

### 1.2 What is already upstream

- Upstream merged our slots work: **PR #28 from dbmcco/feat/qwen4-metal-prefix-slots**, merged 12-14 as `e09cff2`, three commits: `682bef8` feat(metal) retain independent Qwen4 prompt histories with --slots, plus `1771cbb` and `9a46e42` M3 Max recipe and measured tables.
- v0.5.10 is 120 commits and 353 files past v0.4.3 (+133019 / -10781). Most of the branch depth above is upstream ancestry, not our work: 87 of the 91 commits on feat/serve-lane-interactivity and 53 of 85 on feat/vision-chat-metal are reachable from v0.5.10.
- Our real unmerged delta is **52 distinct commits** (69 raw, duplicated across lineages). Per branch in 1.3.

### 1.3 Unmerged commits, per branch

Everything below is reachable from the branch tip and not from v0.5.10.


#### perf/qwen4-metal-interleave (tip 8a81fc4, 3 unmerged)

```
8a81fc4 2026-12-14 Experiment: retain independent Qwen4 Metal prompt histories with opt-in banks
9231530 2026-12-14 docs: add M3 Max Mix-31G control recipe and retrieval measurements
0bffc04 2026-12-14 test(metal): stress partial Q8 HC_UP_MIX tiles at the Qwen4 width
```

#### fix/m3-qwen4-prefill (tip eb80993, 1 unmerged)

```
eb80993 2026-12-14 fix(metal): fence HC_UP_MIX scratch reuse across SIMD groups
```

#### pr/serve-queue-sjf (tip 8776b4d, 1 unmerged)

```
8776b4d 2026-12-15 feat(serve): LUNATIC_QUEUE=sjf runs the queued request with the least uncached prefill first
```

#### pr/qwen4-banks-grow (tip 20a6a39, 1 unmerged)

```
20a6a39 2026-12-14 perf(metal,qwen4): compact history banks and anchor retention for 8 busy agents
```

#### pr/serve-request-logs (tip aaacd5a, 1 unmerged)

```
aaacd5a 2026-12-15 feat(serve): per-request log lines and a start time in /health
```

#### feat/qwen4-metal-branch-ckpts (tip c064cf9, 4 unmerged)

```
c064cf9 2026-12-14 perf(metal): size Qwen4 history banks to the history they hold
74d976d 2026-12-14 perf(metal): Qwen4 prefill uses 32-token MoE tiles above 768 tokens
db7be79 2026-12-14 fix(metal): keep branch checkpoints only where prefill already pauses
ce00eae 2026-12-14 feat(metal): resume Qwen4 branches, retries and shared system prompts from message-boundary checkpoints
```

#### feat/qwen4-metal-0.4.8-bank-anchors (tip 17bb169, 22 unmerged)

```
17bb169 2026-12-15 serve: a cut-off shows in the log: done line ends gone=1 when nobody was reading any more (the run stopped at its next chunk or token), and a queued request whose client left logs 'dropped' when skipped
458c4f0 2026-12-15 serve, qwen4: GET /v1/internal/openings: token ids of the 4 most recent companions' fixed openings (system, tools, a seat's preamble; never his words), so the restart script can warm them before he arrives
218e9e7 2026-12-15 serve: /health carries started_ms, so a router sees every restart (and warms its companions' openings) even one it never saw fail
5f4275c 2026-12-15 serve, qwen4: his chat never waits behind a side call: interactive requests go first in the queue, a running batch prefill yields to a waiting interactive one (LUNATIC_PREEMPT=batch), and side calls anchor at message starts too (only LUNATIC_PLAIN_AGENTS keep plain chunking)
9330dc1 2026-12-15 serve, qwen4: one 'done' line per request (agent, prompt, cached, first-token ms, generated, total ms; no text) and a line per bank growth with its time
4d75083 2026-12-15 qwen4, serve: message-start anchors outlast plain chunk anchors in thinning; a new interactive prompt also anchors where it parts from the closest cached conversation (and the line end before)
bba7c53 2026-12-15 qwen4, serve: interactive prompts end a prefill chunk and save an anchor at message starts (first two, last three)
1ac94c3 2026-12-15 serve: a batch-agent pattern may put its one * anywhere (companion-*-check), so side calls are named batch by purpose
109825f 2026-12-15 qwen4: protect only the most recent interactive banks (LUNATIC_PROTECTED_BANKS, default half), so batch callers are never starved
1a75607 2026-12-15 serve, qwen4: batch callers (LUNATIC_BATCH_AGENTS) never evict an interactive conversation's history bank or anchors
04f8cd8 2026-12-15 serve: one access line per POST (unix ms, path, caller's x-gw-agent or user-agent), so trials can tell when the server was last used by anyone else
43468d4 2026-12-15 serve: log each prefill yield (position, prompt length)
1dd6148 2026-12-15 feat(qwen4,serve): prefill yields behind LUNATIC_PREEMPT=prefill (off by default)
0cc3aaa 2026-12-15 test(qwen4): M-row pass cost probe (M=1 vs step_verify_slice M=2/4/8 at a long context), for the batched-decode design
f36e9d0 2026-12-15 feat(serve): LUNATIC_QUEUE=sjf runs the queued request with the least uncached prefill first (Metal Qwen4 serves one request at a time; ordering only, tokens unchanged)
95fda2e 2026-12-15 test(qwen4): fresh-turn cost probe, prefill with and without the MTP head and short turns per route (copy-only)
7b2cdf4 2026-12-14 test(qwen4): real-weights exact check across spec bursts (widths to 8), corrupted predictions and short warm suffixes (copy-only probe)
9349677 2026-12-14 test(qwen4): guard each exact-verify switch on the Q8 HC fixture; key Metal pipelines on math mode
5ae294e 2026-12-14 fix(qwen4): speculative turns commit only what plain decoding steps
fac1d01 2026-12-14 wip(metal,qwen4): exact MTP verify switches and M=1 vs M=2 probes (verify exact; serving routes not yet)
968bae0 2026-12-14 perf(metal,qwen4): compact history banks and anchor retention for 8 busy agents
3fd62b6 2026-12-14 perf(metal): Qwen4 prefill uses 32-token MoE tiles above 768 tokens
```

#### feat/serve-lane-interactivity (tip 2c534cc, 4 unmerged)

```
2c534cc 2026-12-18 fix(serve): Qwen4 vision renders ids first, so the image pad is in the token stream
eb2b775 2026-12-18 fix(serve): the response usage reports the prompt the model saw, not the text estimate
df6b2a7 2026-12-18 perf(serve): an interactive request goes before a batch one in the queue
8a22d00 2026-12-18 fix(metal): clamp tanh in gelu_tanh, which is NaN past |x|~15 under fast math
```

#### feat/vision-chat-metal (tip 8123841, 32 unmerged)

```
8123841 2026-12-17 experiment(model): LUNATIC_QWEN4_TOP_K, gated and off by default - measured dead (4 of 8 experts already produces nonsense, with no speed gain)
cac3527 2026-12-17 test(vk): measure what bandwidth this box reaches - 246 GB/s copy, 199 GB/s scattered, which puts decode at 98% of the wall
718a93b 2026-12-17 fix(cuda): the unlimited draft sentinel must not be arithmetic - (n_draft + 1) wraps to 0 in release and leaves MTP loaded but never drafting
fabbb30 2026-12-16 serve: the response usage reports the prompt the model saw (617 on an image, not the 42 text-only estimate)
f0cae85 2026-12-16 fix(vision): ViT GELU goes NaN above |x|~10 - Metal fast-math tanh, not the GEMM
ed20194 2026-12-16 test(model): a duplicate toy_branch_engine stopped the q4km target compiling
3137a37 2026-12-16 vision: stage readback and a Metal probe, off by default; the first dispatch returns all-NaN while the same GEMM is exact in isolation (16 Dec)
15d2b33 2026-12-16 serve: Qwen4 image requests render ids-first, expand to their 576 tokens and close their own served line; the Metal ViT still returns NaN (16 Dec)
e40f7fa 2026-12-16 serve: a refused request closes its own line, so one terminal line per request holds on every route (16 Dec)
9b03c04 2026-12-16 serve: one terminal line per request, so a non-generating POST is never mistaken for one in flight (Manager, 16 Dec)
0a2103d 2026-12-16 serve: refuse a request that asks for constrained decoding instead of ignoring it (Manager, 16 Dec)
87eb6f1 2026-12-16 sample: greedy plus presence_penalty is accepted, not refused (Manager, 16 Dec; vLLM allows it). SampleCfg::is_greedy() (temperature 0 and no penalty) decides the GPU argmax fast path everywhere it was temp <= 0, so a penalised greedy request reaches the sampler's penalised argmax; serve's 400 is gone
d139b80 2026-12-16 sample: presence_penalty (Qwen's recommended sampling; Manager's go, 16 Dec). Subtracted once from the logit of every token this reply has emitted, as in OpenAI and vLLM, in sample, sample_f16 and both speculative accept paths; Rng now carries the emitted set and the sampler records each token it returns. serve reads presence_penalty (clamped -2..2) and refuses it with temperature 0 (400), since the greedy path never reaches the sampler. The CUDA sampler doesn't carry it yet
8860a51 2026-12-15 serve: a request without x-gw-agent is batch whenever LUNATIC_BATCH_AGENTS is set; its user-agent no longer earns interactive priority. 15 Dec: an unnamed pi client's 10k-token test prompts ran level with the router's companion turns
3ae9f4c 2026-12-15 serve: keep-warm: while idle, a 16 MiB GPU copy every LUNATIC_KEEP_WARM_MS (off by default; POST /v1/internal/keep_warm switches it at runtime). On an M3 Max an idle GPU drops to a deep power state within ~2 s and a short turn's first token then takes ~1.6 s vs ~0.25 s warm
be8106f 2026-12-15 serve: the done line carries decode_ms (first to last generated token), so the work after the last token shows as total_ms - first_ms - decode_ms
f96433d 2026-12-15 serve: the warm-up opening is role-aware: it ends where the first user message starts (system messages only), and when two conversations differ inside the system part it falls back to the system messages they share
27ad42f 2026-12-15 serve: a cut-off shows in the log: done line ends gone=1 when nobody was reading any more (the run stopped at its next chunk or token), and a queued request whose client left logs 'dropped' when skipped
e1e35ec 2026-12-15 serve, qwen4: GET /v1/internal/openings: token ids of the 4 most recent companions' fixed openings (system, tools, a seat's preamble; never his words), so the restart script can warm them before he arrives
42dc9f7 2026-12-15 serve: /health carries started_ms, so a router sees every restart (and warms its companions' openings) even one it never saw fail
cea4f99 2026-12-15 serve, qwen4: his chat never waits behind a side call: interactive requests go first in the queue, a running batch prefill yields to a waiting interactive one (LUNATIC_PREEMPT=batch), and side calls anchor at message starts too (only LUNATIC_PLAIN_AGENTS keep plain chunking)
b575267 2026-12-15 serve, qwen4: one 'done' line per request (agent, prompt, cached, first-token ms, generated, total ms; no text) and a line per bank growth with its time
3050f78 2026-12-15 qwen4, serve: message-start anchors outlast plain chunk anchors in thinning; a new interactive prompt also anchors where it parts from the closest cached conversation (and the line end before)
b1d9cbf 2026-12-15 qwen4, serve: interactive prompts end a prefill chunk and save an anchor at message starts (first two, last three)
8cb5e05 2026-12-15 serve: a batch-agent pattern may put its one * anywhere (companion-*-check), so side calls are named batch by purpose
fa1e23e 2026-12-15 qwen4: protect only the most recent interactive banks (LUNATIC_PROTECTED_BANKS, default half), so batch callers are never starved
22a5aa9 2026-12-15 serve, qwen4: batch callers (LUNATIC_BATCH_AGENTS) never evict an interactive conversation's history bank or anchors
2a4eb25 2026-12-15 serve: one access line per POST (unix ms, path, caller's x-gw-agent or user-agent), so trials can tell when the server was last used by anyone else
05e6f5f 2026-12-15 serve: log each prefill yield (position, prompt length)
907c8c5 2026-12-15 feat(qwen4,serve): prefill yields behind LUNATIC_PREEMPT=prefill (off by default)
27ef561 2026-12-15 feat(serve): LUNATIC_QUEUE=sjf runs the queued request with the least uncached prefill first (Metal Qwen4 serves one request at a time; ordering only, tokens unchanged)
102a942 2026-12-14 perf(metal,qwen4): compact history banks and anchor retention for 8 busy agents
```

### 1.4 The dirty tree, before parking

Three things in the main worktree, none on a branch, none pushed:

| path | size | what it is |
|---|---|---|
| `crates/model/src/qwen4_prefill.rs` | 1 line changed | `Item::Dispatch3(... bar || std::env::var_os("LUNATIC_PF_ALL_BARRIERS").is_some())` - forces every prefill dispatch to fence when the env var is set. A diagnostic hammer, not a fix. |
| `crates/model/tests/qwen4_q4km.rs` | +329 / -0 | extends the Q4_K_M parity test to a 3-shard all-quants case (IQ1_S..BF16): M=1 decode vs batched prefill vs M=2 MTP, cosine > 0.995 and argmax agreement. Real coverage. |
| `crates/kernels/tests/qwen4_mm_tiles.rs` | new, 171 lines | parity of the Qwen4 prefill GEMM across N-tile boundaries (N > BN = 64), synthetic tensors per canonical quant, so no weights needed. Real coverage. |

### 1.5 Fix to commit, the short list

Only the substantive ones; the full per-branch list is in 1.3.

| fix | commit | branch | upstream? |
|---|---|---|---|
| Qwen4 prefill: fence HC_UP_MIX scratch reuse across SIMD groups | eb80993 | fix/m3-qwen4-prefill | no |
| gelu_tanh NaN past \|x\|~15 under Metal fast-math (prefill/serve path) | 8a22d00 | feat/serve-lane-interactivity | no |
| ViT GELU NaN past \|x\|~10 (vision path) | f0cae85 | feat/vision-chat-metal | no |
| Qwen4 speculative turns commit only what plain decoding steps | 5ae294e | feat/qwen4-metal-0.4.8-bank-anchors | no |
| CUDA unlimited-draft sentinel must not be arithmetic | 718a93b | feat/vision-chat-metal | no |
| compact history banks + anchor retention for 8 busy agents | 968bae0 / 102a942 / 20a6a39 | bank-anchors, vision-chat-metal, banks-grow | no |
| 32-token MoE prefill tiles above 768 tokens | 3fd62b6 / 74d976d | bank-anchors, branch-ckpts | no |
| branch checkpoints only where prefill already pauses | db7be79 | feat/qwen4-metal-branch-ckpts | no |
| resume Qwen4 branches, retries, shared system prompts | ce00eae | feat/qwen4-metal-branch-ckpts | no |
| SJF queue for queued requests (least uncached prefill first) | f36e9d0 / 27ef561 / 8776b4d | bank-anchors, vision-chat-metal, serve-queue-sjf | no |
| prefill yields + LUNATIC_PREEMPT=prefill (off by default) | 1dd6148 / 907c8c5 | bank-anchors, vision-chat-metal | no |
| interactive never waits behind batch; batch never evicts interactive banks | 5f4275c / 1a75607 / 109825f | bank-anchors (+ dupes) | no |
| one terminal line per request; access line per POST; done line with cached/first-token/decode_ms/gone | 9330dc1, 04f8cd8, b575267, be8106f, 27ad42f, 17bb169 | several | no |
| /health carries started_ms | 218e9e7 / 42dc9f7 | bank-anchors, vision-chat-metal | no |
| GET /v1/internal/openings (recent token ids) | 458c4f0 / e1e35ec | bank-anchors, vision-chat-metal | no |
| keep-warm copy while idle (LUNATIC_KEEP_WARM_MS) | 3ae9f4c | vision-chat-metal | no |
| usage reports the prompt the model saw, not the text estimate | eb2b775 / fabbb30 | serve-lane-interactivity, vision-chat-metal | no |
| Qwen4 vision: render ids first, image pad in the token stream, 576 tokens | 2c534cc / 15d2b33 | serve-lane-interactivity, vision-chat-metal | no |
| presence_penalty accepted with greedy | d139b80 / 87eb6f1 | vision-chat-metal | no |
| refuse a request that asks for constrained decoding instead of ignoring it | 0a2103d | vision-chat-metal | no |
| LUNATIC_QWEN4_TOP_K (measured dead, off by default) | 8123841 | feat/vision-chat-metal | no |
| bandwidth probe of this box (246 GB/s copy, 199 GB/s read) | cac3527 | feat/vision-chat-metal | no |


## 2. The one line the manager asked for

**v0.5.10 contains the correctness commits we depend on and none of the serve layer we depend on:** the HC_UP_MIX
threadgroup fence and `safe_tanh` are in it (upstream landed both independently), while the classed queue, prefill
preemption, bank protection, keep-warm and the openings export are not - so the port carries those, as named commits,
not as a squashed pile.

Evidence, per commit:

| we depend on | commit | in v0.5.10? | how we know |
|---|---|---|---|
| HC_UP_MIX fence across SIMD groups | eb80993 | yes | the `threadgroup_barrier` after the staging loop is in `qwen4_mm.metal` and the file is unchanged by our merge |
| ViT GELU NaN past \|x\|~10 | f0cae85 / 8a22d00 | yes | `safe_tanh` in `vit_ops.metal` with the same saturation argument |
| unlimited-draft sentinel is not arithmetic | 718a93b | **no** | upstream still computes `n_draft.saturating_add(1).min(4)`; carried in the merge |
| classed queue (interactive before batch) | cea4f99, 8860a51 | **no** | carried: 085bcbb |
| prefill yields / `LUNATIC_PREEMPT=batch` | 5f4275c, 907c8c5 | **no** | model side present (set_yield_probe, release_park, Yielded); serve wiring not carried |
| bank protection for interactive anchors | fa1e23e, 22a5aa9 | **no** | `anchor_protected` carried into `qwen4_gpu.rs` by the merge; the class that reaches it is carried by 085bcbb |
| keep-warm | 3ae9f4c | **no** | carried: a296ac9 |
| /v1/internal/openings | e1e35ec | **no** | carried: a296ac9 |
| usage = the prompt the model saw | fabbb30 | partly | upstream reports `first_cached`/`prompt` from the engine; not yet proven equal on an image request |
| vision ids-first | 15d2b33 | partly | upstream renders vision with IMAGE_SENTINEL; the ids-first ordering fix is not in it |
| presence_penalty accepted | d139b80, 87eb6f1 | **no** | field and sampler carried in the merge; the route does not accept it yet |
| SJF queue | 27ef561 | yes | upstream's own `LUNATIC_QUEUE=sjf` with a `max_wait` starvation bound ours lacked |
| per-request logs, started_ms, gone/dropped | several | yes | upstream's `access_line` (parameterised by `LUNATIC_AGENT_HEADER`, control characters sanitised, name capped) is better than ours |

## 3. The port

Branches: `main` (and `port/v0.5.10`, the same tip) in `.worktrees/up510`.

- `fae1869` merge our work onto v0.5.10. Upstream wholesale for `serve/src/http.rs` and `lib.rs`; upstream's
  `grow_bank`/`best_prefix` in `qwen4_gpu.rs` with our `split_chunk`/`opening_end`/`anchor_protected` kept; our CUDA
  sentinel fix; upstream's `qwen4_q4km.rs` tests.
- `d10c74a` merge origin/main (three more commits past the tag, CUDA and Glimmer; no conflicts).
- `a296ac9` keep-warm and /v1/internal/openings.
- `085bcbb` the classed queue.

Dropped on purpose, with the reason in each case: 102a942 (compact banks - upstream's `preserve_rows` supersedes it),
the `t_unused` variants of our own serve logs (upstream's are better), 8123841 (`LUNATIC_QWEN4_TOP_K`, measured dead),
3137a37 (vision stage probe, off by default), cac3527 (bandwidth probe test).

## 4. Suite

`cargo test --workspace --locked --features metal`, this tip: 96 suites pass, one suite fails, and that failure is
upstream's, not the port's:

1. `qwen4_multislot_branching_periodic_anchors_exact_retry_and_mtp_parity` fails every run: *Agent 0 Turn 3 MTP diverged
   from cold oracle*, one token early. **Reproduced on a pristine v0.5.10 checkout, 3 of 3 runs**, same assertion. The
   turn-anchor logic that commit 5ae294e fixed on our branch (`keep_d0`) is already in upstream, so this is a second
   defect in the same path, not the one we fixed.
2. Also flapping, and also on pristine v0.5.10: `flint_eval_logits_batch_swa_wrap_order_and_chat_interleave` - the
   batch and reversed-order answers agree exactly (order diff 0.0) while the sequential reference is off by up to
   2.7e-2 against a 1e-4 bound; 1 pass in 4 runs on pristine, 2 in 6 here.

Neither was loosened, skipped or re-toleranced. Both are reported, not patched, because a fix would be a change to
upstream's kernels and belongs on its own branch with the measurement that proves it.

### 4a. Correction, 09:40 ET: the MTP failure is a real cutover blocker

§4 above said both failures are "upstream'''s, not the port'''s". Reproduced on pristine v0.5.10 they are - but that is
not the test that matters. Run against the **deployed** tree (`feat/vision-chat-metal`, v0.4.8 lineage) with the
identical test body:

```
.worktrees/upstream  $ cargo test -p model --features metal --test qwen4_q4km qwen4_multislot
test qwen4_multislot_branching_periodic_anchors_exact_retry_and_mtp_parity ... ok   (12.30s)
```

The two test functions are byte-identical (`diff` clean). So v0.5.10 regresses a path the deployed build gets right, and
that path is live: the server banner is `metal4 (mtp+burst+f16gdn)` with `--slots 8` and message-start anchors on.
Cutting over as-is would trade a working MTP path for one that diverges at turn 3.

Symbol counts for our anchor logic (`anchor_protected`, `opening_end`, `split_chunk`, `set_anchor_points`,
`keep_d0`, `thinnest_anchor`) are identical in both trees, so this is not a dropped function - it is a behavioural
difference between v0.4.8 and v0.5.10 in the same code. The fixture is a 12-second oracle; bisect our patches against
upstream v0.5.10 to find which one the failing path depends on.

The Flint batch-order failure is unchanged in status: it flaps on pristine too and its two batch paths agree exactly,
so it is a sequential-reference tolerance issue, not a cutover blocker.

## 5. Cutover, and why production still runs the old binary

The live process was started with:

```
LUNATIC_BATCH_AGENTS  LUNATIC_PLAIN_AGENTS  LUNATIC_PREEMPT  LUNATIC_KEEP_WARM_MS  LUNATIC_QUEUE=sjf
QWEN4_EXACT_VERIFY=1  LUNATIC_MTL_MATH=safe
```

(read from the process, names only). `LUNATIC_PREEMPT=batch` is real production behaviour: a running batch prefill
yields at a chunk end when his chat is waiting. This build does not implement that yet (085bcbb carries the queue
class only). Cutting 8099 over to it today would put his chat behind a full Paia prefill again, so the binary was
proven on a spare port and **not** switched, and no worktree was pruned: `.worktrees/upstream/target/export8` is still
the binary that is serving.

Proven on the spare port (8098, 4B model, this build): a real chat completion returns exactly *staged runtime is alive*;
GET/POST /v1/internal/keep_warm read and set the interval and refuse 50 ms with a 400; /v1/internal/openings answers
(empty for a model without slots); /v1/messages answers.

To finish the cutover, in this order:
1. serve-side preemption: set the yield probe from the queue, park at the chunk end, and re-queue the parked request
   (`AfterRun::Requeue`), with a two-client test where a 10k-token batch prefill yields to a 200-token interactive turn.
2. `LUNATIC_PLAIN_AGENTS` message-start anchors, if a harness's numerics still need the plain chunking.
3. build from `main`, prove on 8098 with the 35B model, switch 8099, prove the tunnel from dbmlinux, then prune.


## 6. Worktree ledger

Every worktree, what it was carrying, and where that work lives now. Nothing below was pruned: the binary that serves
8099 still runs out of `.worktrees/upstream`, so the prune waits on the cutover. Everything unpushed was pushed to the
fork today except the scratch branches, which held nothing unique and were deleted.

| worktree | branch / commit | what it carried | where it lives now |
|---|---|---|---|
| (primary) | `main` | the port: upstream v0.5.10 + origin/main, our merge, keep-warm/openings, classed queue | fork `main` |
| `.worktrees/up510` | `port/v0.5.10` | the port and its build/test tree | same tip as `main`; prune after cutover (it holds `target/` and the release build) |
| `.worktrees/pristine0510` | detached `v0.5.10` | clean baseline used to prove the two suite failures are upstream's | disposable; delete when the note is trusted |
| `.worktrees/upstream` | `feat/vision-chat-metal` 8123841 | **the deployed source**; `target/export8/release/lunatic-local` is PID 35730 on 8099 | fork `feat/vision-chat-metal`; keep until the cutover |
| `.worktrees/upbundle` | `feat/serve-lane-interactivity` 2c534cc | 18 Dec lane work: vision ids-first, usage as the prompt the model saw, SJF, gelu_tanh clamp | fork; the ids-first and usage fixes are still to carry |
| `.worktrees/metal` | `fix/m3-qwen4-prefill` eb80993 | the HC_UP_MIX threadgroup fence and its partial-tile test | fork; the fence is upstream, the test is not |
| `.worktrees/u48tiles` | `feat/qwen4-metal-0.4.8-bank-anchors` 17bb169 | 15 Dec bank/anchor stack, protected banks, message-start anchors, one line per request | fork; the run-time protections are what the cutover still needs |
| `.worktrees/main` | `perf/qwen4-metal-interleave` 8a81fc4 | retained prompt histories (--slots) + M3 Max recipes | fork; upstream PR #28 carried the feature |
| `.worktrees/slots` | `feat/qwen4-metal-branch-ckpts` c064cf9 | branch checkpoints only where prefill pauses, resume retries, 32-token MoE tiles | fork |
| `.worktrees/pr` | `pr/serve-queue-sjf` 8776b4d | SJF queue proposal | fork (was already pushed) |
| `.worktrees/pr-a` | `pr/qwen4-banks-grow` 20a6a39 | banks grow proposal | fork (was already pushed) |
| `.worktrees/pr-b` | `pr/serve-request-logs` aaacd5a | per-request log proposal | fork (was already pushed) |
| `.worktrees/v051` | detached 7b0c56c | `target/export10` and `export11` binaries, referenced by `runs/lunatic/serve_default.sh` lanes ex10/ex11 | keep: the lane script names those paths |
| `.worktrees/up739` | detached 9ce565e | 0.4.8 bank-anchor experiment build | fork via `feat/qwen4-metal-0.4.8-bank-anchors` |
| `.worktrees/red` | detached ba8d1d9 | v0.4.3 baseline checkout | tag v0.4.3 |
| `.worktrees/bis-13d711f`, `.worktrees/bis-88c2e6e` | detached | bisect checkouts from an earlier session | nothing unique |

Deleted as scratch (no commits of their own): `lane/v0.5.10`, `port2/v0.5.10`, `port/vision-chat-metal`,
`port/serve-lane`, `upgrade/v0.5.10`.

## 7. Survey: what v0.5.10 can do that our deployment does not use

Sized for the two consumers: the Paia worker on dbmlinux through the 18099 tunnel to 8099, and consolidate/classify
through the gateway at 8792. Read from the crate surfaces and the upstream commit subjects, not benchmarked here.

**Worth taking, in this order.**

1. **Batched decisions (`/v1/decisions`, `/v1/systemone`).** v0.5.10 added `eval_logits_batch` across engines
   (qwen35 dense and MoE, Flint, Inkling) with sub-batch chunking and slot reassembly, plus Nemotron decision batching.
   Classify and consolidate are decision-shaped: N questions over one state, answered in one batched pass instead of N
   prefills. This is the largest win available to Paia and it is already in the binary we built - it needs a caller, not
   code. Where it lands: `crates/serve/src/decisions.rs`, reached through the tunnel.
2. **The queue starvation bound.** `LUNATIC_QUEUE_MAX_WAIT_SECS` promotes the earliest overdue request, so a flood of
   Paia batch calls cannot starve a long cold prompt. We get it free; it also softens the risk of the classed queue
   starving batch work, which ours had no bound for.
3. **Bank growth with `preserve_rows`.** Upstream grows a slot's bank by copying only the live prefix. At `--slots 8`
   with 20k-token companions that is less GPU copy per growth and less memory held; it also removed our need for the
   compact-banks commit (102a942).
4. **`presence_penalty` is not upstream.** If a caller wants Qwen's recommended sampling, that stays ours to finish
   (field and sampler are in, the route is not).

**Not worth taking now.** Native CUDA engines (Nemotron 3/3.5, NemoChonk, Mistral 5, DFlash-2) need NVIDIA silicon
dbmlinux does not have; Intel XMX/Whisper ASR duplicates what msgvault does elsewhere; the Mistral, Hunyuan, Glimmer and
NemotronDecision dialects only matter if the model changes; the RDNA/Glimmer perf work is AMD. `LUNATIC_QWEN4_TOP_K`
was measured dead upstream-side by us (4 of 8 experts already nonsense) and stays off.


## 8. The parked test work

`test/qwen4-prefill-parity-tests` (e34f3f6) holds what was in the dirty tree: 329 lines added to
`crates/model/tests/qwen4_q4km.rs` for a 3-shard all-quants parity case, and `crates/kernels/tests/qwen4_mm_tiles.rs`,
a synthetic prefill GEMM parity test across N-tile boundaries.

Neither is on `main`, and neither was loosened to get it there:

- the `q4km.rs` additions are written against v0.4.3's test harness, which upstream has since rebuilt (its own
  all-quants and `eval_logits_batch` parity tests now live there), so they need rewriting against the new harness, not
  a merge;
- `qwen4_mm_tiles.rs` **fails on v0.5.10**: fused HC_UP_MIX is off the f32 reference by 5.0e-3 for Q4_K and up to
  5.6e-3 for Q6_K at N=128, against a bound the test author set for Q8 (2.3e-4). The error is identical at N=64 and
  N=70 for Q4_K, so it is f16 accumulation in the coarser quant, not tile-boundary corruption. The right fix is a
  per-format bound with a stated basis, which is a calibration decision, not a silent widening.

`wip/qwen4-prefill-all-barriers` (94d26b4) keeps the single env-var line that was dirty: `LUNATIC_PF_ALL_BARRIERS`
forces a fence on every prefill dispatch. Diagnostic only, off by default, never to be merged as a fix.


## 9. The cutover, 19 Dec 12:24 ET (UTC-05:00)

8099 runs `prod`: the primary tree's `target/release/lunatic-local` built from `main`, started by
`runs/lunatic/serve_default.sh prod` with the lane's own env (batch/plain agents, preemption, sjf, exact verify, safe
mtl math, keep-warm 1000). No worktree path is named by the live lane any more; `ex8v` stays as the rollback tag and
`mtp|sjf|old` still resolves to it.

| check | result |
|---|---|
| ready from launch | 7-10 s (qsc warm), banner unchanged: `metal4 (mtp+burst+f16gdn), vision=mmproj` |
| image prompt, 2 x 768 px | content and usage byte-identical to ex8v (1205 prompt tokens, 16 generated) |
| 30.5k-token cold text turn | 63.3 s wall, against 79.2 s on ex8v for the same input text |
| two-client (8.2k batch vs 200-token interactive) | preemption fired, `prefill yielded at N of M tokens; re-queued` x4 |
| interactive first token under a running batch prefill | 2.48 s - the acceptance said 2 s, so this is a miss, and it is a chunk-size question |
| tunnel from dbmlinux | `18099 http=200`, same `started_ms` as `/health` |
| rollback | exercised for real: ex8v served the same prompt identically, then `prod` went back on |

Soak runs from 12:25 ET to the same hour tomorrow; the worktrees keep the rollback binary until it passes, then S6d
prunes them.

### Evals, 12:36 ET

`cargo test --workspace --locked --features metal` on `main`: **exit 0, 126 suites ok, 0 failed, 326 tests passed**,
with the cut-over server live on the same GPU. That includes the MTP/anchor parity test that blocked this morning
(fixed in 9a3f7d3) and the two serve suites that grew the preemption, anchor, usage and sampler tests.

The last time this suite ran before the cutover it had one failing suite and a flake. Both are gone: the MTP one is
fixed, and the Flint batch-order case passed here and passed on pristine v0.5.10 when run alone - it flaps under
parallel GPU load, which is a fixture-contention fact, not a green-washed test.

## 10. Speed after the cutover, measured 12:40-13:05 ET (UTC-05:00)

Method: the same 3.5k-char prompt five times in a row, streamed, reasoning_effort none, 200 tokens, temperature 0.
Decode = chunks after the first over wall time after the first chunk. The lane carries live traffic throughout, so these
are contended numbers, not a clean bench.

| | prod (main) | ex8v (rollback) |
|---|---|---|
| best decode | 77.5 tok/s (85 in a quieter moment) | 82.2 tok/s |
| warm first token | 3-6 ms | 3-18 ms |
| first reps after a switch | 6-9 tok/s for 2-3 reps, then ~80 | same ramp |

Same speed within noise. The ramp is pages faulting back in, not the binary: swap sat at 16.8 of 18.4 GB through the
measurement, which the day's own builds and test runs put there. Anything measured in the first three requests after a
restart at midday is a page-in measurement, not a decode measurement.

Cold prefill, same input text: **63.3 s on prod against 79.2 s on ex8v** for a 30.5k-token turn.

### Reasoning on and off, on the live lane

| request | output | wall | thinking |
|---|---|---|---|
| reasoning_effort none | 2 tokens | 4.3 s (cold) | no |
| reasoning_effort high | 34 tokens | 13.6 s | yes |
| enable_thinking false | 2 tokens | 0.48 s (cached) | no |
| Anthropic thinking disabled | 19 tokens | 5.0 s | no |
| Anthropic default | 65 tokens | 12.0 s | thinking + text |

So the switch is real and per request on all surfaces. What does not exist is a router that flips it by itself, or a
second lane for background work - the batch/interactive class is a priority lane, not a reasoning lane. The mlx lane
that served alongside 8099 in mid-December was retired when 8099 took over.

## 11. `reasoning_effort: "auto"` - thinking only when the turn needs it

Built in the engine, not around it (13:30-13:55 ET). A request asking for `auto` - or a lane started
`--reasoning-effort auto`, which is now the `prod` lane's default - runs one Boolean decision over the last user
turn before the prompt is rendered:

> "Does answering this message correctly require step-by-step reasoning, arithmetic, or multi-step inference?"

That is the same calibrated `noul` primitive `/v1/systemone` exposes (`decisions::auto_needs_reasoning`), and the
render choice is `high` above `AUTO_REASONING_P` (0.5) and `none` below it. One named number, no keyword list, no
length rule, no per-caller table. It applies to that request only, so the next turn decides again.

Measured on the live lane, 8099 with the 35B:

| turn | decision | thinking | wall | tokens |
|---|---|---|---|---|
| "What is the capital of Japan? One word." | p=0.025 | no | 0.30 s | 5 |
| same, explicit `reasoning_effort: none` | - | no | 0.07 s | 5 |
| "3 pens for $5, what do 12 cost? Show the arithmetic." | p=1.000 | yes | 5.11 s | 304 |
| same, explicit `none` | - | no | 1.42 s | 82 |
| "I have 40 minutes, errands of 9/14/22 minutes plus 5 between; which do I drop?" | p=1.000 | yes | - | - |
| "Rewrite this in lowercase: THE HARBOUR CLOCK IS EARLY." | p=0.025 | no | - | - |

So a fast turn costs 0.23 s more than it would with thinking forced off, and a turn that needs the reasoning gets it
without anyone deciding by rule. An explicit `reasoning_effort` from a caller always wins over the lane default.

Restarts for this measurement: 13:26, 13:34, 13:52 ET. The soak clock (S6c) restarts from 13:52.

## 12. Where our work stands against upstream, 13:45 ET (UTC-05:00)

`main` is **0 commits behind `origin/main`** (everything upstream has, we have) and 56 ahead, of which 10 are code.
v0.5.10 is still the newest tag.

**Ours only, upstream does not have it, and it runs in production:**

| what | commit |
|---|---|
| an interactive request goes before a batch one in the queue | 085bcbb |
| a batch prefill parks at a chunk end when his turn is waiting | c2ba818 |
| message-start and divergence anchors, harness keeps plain chunking | 0eb51c8 |
| keep-warm and the openings export | a296ac9 |
| usage reports the prompt the model saw, image tokens included | 7174963 |
| the chat route accepts presence_penalty | 1565a46 |
| reasoning_effort auto: one calibrated decision decides thinking per turn | 48ad777 |

**Fixes upstream still needs:** the unlimited-draft sentinel (718a93b - `(n_draft + 1)` wraps to 0 in release builds and
leaves MTP loaded but never drafting), and gemv_kq's K=256 path, which is faster but breaks exact-verify parity
(9a3f7d3 keeps it off; S1e/S1f would restore it with a measurement).

**Ours, not deployed, and honestly unported:** `feat/qwen4-metal-branch-ckpts`, four commits - resume a conversation
branch from message-boundary checkpoints (ce00eae), keep checkpoints only where prefill already pauses (db7be79),
32-token MoE tiles above 768 tokens for prefill (74d976d), and size history banks to the history they hold (c064cf9).
None of it is on `main`, none of it is measured against v0.5.10, and prefill tiles and branch resume are the two that
would show up as speed.

**Ours and superseded, nothing to do:** the vision-chat-metal serve behaviours (re-derived on main as the seven above),
the slots PR #28, the HC_UP_MIX fence, safe_tanh. Their branches stay only as the rollback lineage until the soak ends.

**Ours, parked:** `test/qwen4-prefill-parity-tests` (rewrite against the new harness), `wip/qwen4-prefill-all-barriers`
(diagnostic, never a fix). The five `pr/*` branches are proposals to upstream, untouched today.

### 11a. The decision reads the conversation, 14:35 ET

The first cut fed the decision only the last user line, and it misread a greeting: "Say hello in six words" came back
**p=0.731 -> high**, so her first turn paid a thinking span it did not need (39 s). Widening the state to the last four
messages (2000 chars) fixed it without touching the threshold:

| turn | before | after |
|---|---|---|
| "Say hello in six words." | p=0.731 -> high | **p=0.019 -> none**, 0.6 s |
| "What is the capital of Japan? One word." | p=0.025 | **p=0.002 -> none**, 0.6 s |
| "Rewrite in lowercase: THE HARBOUR CLOCK IS EARLY." | p=0.025 | **p=0.036 -> none**, 2.0 s |
| "3 pens for $5, what do 12 cost?" | p=1.000 | **p=0.998 -> high**, 2.4 s |
| "40 minutes, errands 9/14/22 plus 5 between; which do I drop?" | p=1.000 | **p=1.000 -> high**, 5.5 s |

### 11b. Paia's own calls never reach it

The 14:07 wake measured 117 chat calls through the lane and **zero** decisions: the caller sends its own
`reasoning_effort` on every request (near-certainly `none`), and an explicit level beats the lane default, as it must.
So the switch is built, on, and reachable, but the agents cannot escalate until their client sends `auto` - one field in
a repo that is not this one.

## 13. The speed swings: three seats, four tests, and what is still standing (21:45 ET)

Three read-only seats on the code, then four measurements on the live lane.

**Seat 1 (kernel path).** Speculation is never switched off for long; the swings are inside the generation. Fast requests ride
BurstEdit (copying a continuation it already knows) and accepted MTP drafts; slow ones keep proposing and have the drafts
rejected, so each round costs a full verify to advance one token. Discriminator: count burst rounds, MTP rounds and accepted
drafts per request.

**Seat 2 (state between requests).** Speculation is chosen fresh per request, so an abandoned call cannot switch it off. It did
find a real defect: `prefill_fast_ex` bails on cancel before publishing the prompt-end checkpoint (`qwen4_gpu.rs:3835`), the
error propagates past every `save_prefix_ckpt*` call, and the worker clears its probes without resetting live state
(`lib.rs:3024-3091`). A later request with a matching prefix can bind the stale banked `PendingLive` anchor. Cost is a wasted
read, not wrong tokens; the numerical risk is unproven. **Worth fixing regardless of the speed question.**

**Seat 3 (OS and residency).** The strongest fit: on macOS 15+ the IOGPU wired-memory collector unwires idle GPU memory, and
under swap pressure the kernel reclaims the file-backed weight pages; every decode step then pays re-fault and re-wire cost
scaling with the model. Self-heals when the working set is faulted back. The MTLResidencySet protects only what fits under
`recommendedMaxWorkingSetSize - 64 MiB - pinned`, and the OS can still unwire what is in the set.

**Tests run after the seats reported:**

| test | result |
|---|---|
| sampling shape (greedy, presence_penalty, temperature 0.7, top_p) | 36-48 tok/s every way: not the caller's options |
| 5 s gaps vs 75 s idle, same prompt | **5.2, 5.7, 15.4 tok/s** during a busy stretch, then **71.0, 72.4** after 75 s quiet |
| page-ins per request | 405, 230, 63 MiB on the slow ones; 19 MiB on the fast ones |
| 8 GiB of deliberate memory pressure | 69-71 tok/s, unchanged |

So idleness is not the trigger (the idle test was *faster*), sampling is not the trigger, and plain memory pressure does not
reproduce it. What does stand: the slow requests each page in hundreds of MiB of the model, and the fast ones do not - the
seat-3 mechanism, triggered by something that is not a simple allocation.

**Still to do:** add the per-request counters seat 1 asked for (burst rounds, MTP rounds, accepted drafts) and the page-in
delta, so every request in the log carries why it was slow. That turns this from a story into a record.

## 14. GLM 5.4 review (20:55 ET) - what it caught, what I fixed, what is open

Verdict it opened with: the port is real and the parity stopgap is defensible, but `reasoning_effort: auto` as shipped
was unsafe as the lane default. Three of its findings were confirmed in the code and are fixed in this commit:

1. **The decision ran on the engine mutex outside the queue** (`http.rs:2444` before `enqueue_prepared` at `:2487`;
   `decisions.rs:1594` locks). A turn waiting for the lock is not in the queue, so `queued_interactive` never saw it and a
   running batch prefill could not park: the exact guarantee `c2ba818` was built for, bypassed on every auto turn.
   **Fixed:** `auto_needs_reasoning` now `try_lock`s and returns `None` when the lane is busy, so a busy lane makes the turn
   fast instead of making it queue behind the mutex, and the skip is logged.
2. **`auto` meant "always think" on `/v1/messages` and `/v1/responses`** - `prepare_prompt` passed the literal through and
   `normalize_qwen4_effort` drops unknown levels into `"high"`. **Fixed:** any route that does not run the decision maps
   `auto` to `none` and says so on the log line.
3. **User text reached a control-token-parsed prompt.** `format_shared_prefix` interpolates the state into a string that
   `tok.encode` parses with special tokens enabled (`decisions.rs:1719`), so a quoted `<|im_end|>` inside a message could
   close the turn and steer the decision. **Fixed:** `neutralise_control_tokens` spaces out `<|` and `|>` in the state,
   with a test on a hostile string.

**Open, and it is right about all of them:** the threshold is untested against real traffic (five hand-picked turns, all
saturated at 0.019/0.998 - 0.5 is any number, not a tuned one); on tool-result turns the four-message window contains no
user turn, so the decision is close to arbitrary; `presence_penalty` with temperature 0 makes sampling non-greedy and drops
the greedy fast path, which is a cost we took without measuring; and the note's S1b mechanism for the gemv_kq parity break
does not match the shader, so the commit message for 9a3f7d3 overstates what was proven. S1e (the two-row strategy left
enabled under exact verify) is still open.

## 15. Scoring the decision against real turns (22:00 ET)

Sixty user turns pulled from the companion session transcripts, replayed through the live lane with `auto` and labelled
by hand against one rubric: needs step-by-step reasoning, arithmetic or multi-step inference, or does not. No turn text
left the machine and none is quoted here.

The first rater I tried was the local 4B on a second port; it answered "no" to all sixty, so it was not rating and is
discarded. The labels are mine - one rater.

| threshold | turns that thought | missed (needed it, ran fast) | over-called | agreement |
|---|---|---|---|---|
| 0.15 | 26 | 2 | 10 | 80% |
| **0.20** | **22** | **3** | **7** | **83%** |
| 0.25 | 22 | 3 | 7 | 83% |
| 0.30 | 17 | 7 | 6 | 78% |
| 0.50 (as shipped) | 13 | **9** | 4 | 78% |

Separation is real but overlapping: median probability 0.56 on the turns that need thinking against 0.08 on the ones that
do not, with nine turns inside 0.3-0.7.

**Changed:** `AUTO_REASONING_P` 0.5 -> 0.2, because at 0.5 the decision missed half the turns that actually needed
reasoning. A miss costs a wrong or thin answer; an over-call costs four to ten seconds.

**Caveats that stand:** one rater; companion chat only, with no agent tool loops - the case the review called weakest;
and the probabilities came from the same model family that serves the lane. The lane restarted at 22:06 ET to pick this
up, so the soak clock (S6c) starts there.

## 15. Scoring the decision against real turns (22:00 ET)

Sixty user turns pulled from the companion session transcripts, replayed through the live lane with `auto`, and
labelled by hand against one rubric: needs step-by-step reasoning, arithmetic or multi-step inference, or does not.
No turn text leaves the machine and none is quoted here.

The first rater I tried was the local 4B on a second port; it answered "no" to all sixty, which means it was not
rating, so it is discarded and the labels are mine, one rater.

| threshold | turns that thought | missed (needed it, ran fast) | over-called | agreement |
|---|---|---|---|---|
| 0.15 | 26 | 2 | 10 | 80% |
| **0.20** | **22** | **3** | **7** | **83%** |
| 0.25 | 22 | 3 | 7 | 83% |
| 0.30 | 17 | 7 | 6 | 78% |
| 0.50 (as shipped) | 13 | **9** | 4 | 78% |

Separation is real but overlapping: median probability 0.56 on the turns that need thinking against 0.08 on the ones
that do not, with nine turns inside 0.3-0.7.

**Changed:** `AUTO_REASONING_P` 0.5 -> 0.2, because at 0.5 the decision missed half the turns that actually needed
reasoning. A miss costs a wrong or thin answer; an over-call costs four to ten seconds, which is what he asked to spend
only when it buys something.

**Caveats that stand:** one rater, companion chat only (no agent tool loops, which the review flagged as the weakest
case), and the probabilities came from the same model family that serves the lane.

### 10:07 ET check (Sunday)

Since the 08:27 ET restart: 172 requests, 142 done, 48 `gone=1`, 0 re-queued, 0 panics, health ok. All 48 abandons are
`python-httpx` with a 5.2 s median and none past 200 generated tokens, so the caller's budget is still the story - but
34% is up on the 20-28% overnight, and it is worth watching rather than dismissing: a caller whose budget is shorter
than a 9k-token prefill will keep abandoning, and that is a prefill-cost problem on their side or an expectation
problem on ours.

**The gate moved and both the plan and the wake script now say so.** Avery restarted the lane at 08:27 ET with one word
changed (`prod --reasoning-effort none`), so the 24 h line that counts runs to **08:29 ET on 21 Dec**. The wake prompt
carried the old 12:25 text and would have pruned worktrees at noon today; it is corrected, and nothing was pruned.
