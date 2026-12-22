# 500k on the shared M3 Max — decision record, 22 Dec 2026

**Recommendation:** keep all eight histories, give them a shared memory budget, and compare it with 0.6.2's stock expert streaming before changing the serving default. The workload is one 500k-token conversation beside seven shorter ones. The large conversation is not a fixed seat: the bytes follow the history. Eight simultaneous half-million-token histories are a different request.

## What we know

- Earlier 524288 × 4 run (20 Dec, PLAN-prod-cutover.md:109–111; aggregate terminal counters in the outer server log): prompt 516210, cached 393403, first token 235437 ms; two identical full hits 60 and 58 ms. This demonstrates execution with a **122807-token uncached suffix**, not cold performance or verified recall. Twenty other requests dropped during the measurement. Do not repeat that rollout.
- The 22 Dec 250k run (design/context-250k/trial.md) kept seven other histories responsive at 120k. At 250k solo the client disconnected at 301543 ms, gen=0. No swap growth or panic. A failed stream isn't an answer. Prove delivery before any hardware remeasurement.
- Integrated upstream v0.6.2 (tag peeled c30cd85, local port 17e7e5b) in isolation. It includes #146. Keep the existing equivalent shared claims for both local prefill and decode; the independent upstream prefix-cache tests still run. Keep typed text decisions out of the new multimodal protocol. Combined upstream shutdown and MoE stats with local keep-warm and batch routing. Upstream added direct Metal prefill writes and a separate NVMe path for routed experts. No serving comparison yet. The Apple8 verify change targets M2, not this M3 Max.
- New CPU fixture under `crates/serve/examples/context_register.rs`: 500000 tokens **including** chat framing with reasoning off, facts at zero-based offsets 25004 / 249892 / 474765, first changed token 249896. The real-vocabulary test checks every ID against the HTTP renderer on both versions of each prompt, including 120k and 250k controls. No 500k inference, Pi call or production change. The network runner deliberately still only accepts the earlier cases.

## Why the current capacity decision is expensive

The local 0.6.2 Metal candidate reports a 77.76 GiB GPU working set on 96 GiB unified memory. These are `info` estimates, not measured peaks.

| Context × histories | KV + index GiB | Total GiB |
|---|---:|---:|
| 131072 × 8 | 13.93 | 45.06 |
| 262144 × 8 | 27.85 | 58.98 |
| 393216 × 8 | 41.78 | 72.90 |
| 524288 × 8 | 55.70 | 86.83 |
| 524288 × 4 | 30.95 | 61.37 |

**Sizing model, not an allocation guarantee.** With the same Q8 assumptions as `crates/cli/src/budget.rs:12–16,340–348`, one row costs 11 × (2 × 2 × 272 + 128 × 2 / 4) = 12672 bytes. Add one 11 MiB index ring. Reproduces all five KV estimates. For eight banks retain 29.43 weights + 1.41 state + 0.29 fixed GiB. Actual MTP residency, PLE mode, bonus anchors, allocator details, vision, scratch, other running work and copies must be measured separately.

- Full reservation: nine 524288-row buffers including live. This is what explicit slot admission budgets even though the banks begin small.
- Mixed case: live + one full bank + seven at 65536 tokens, each rounded to 73728 rows including growth slack. (2 × 524288 + 7 × 73728) × 12672 / 2³⁰ + 11 / 1024 = **18.48 GiB** KV and index. **49.61 GiB** modeled total. Retaining a previous 512000-row allocation during one growth raises this to **55.65 GiB** before omitted costs.
- A second full-length saved bank in place of a short one raises the steady estimate to 54.92 GiB. One full plus seven at 131072 tokens would be 55.02 GiB. These are example workloads, never per-caller limits.

## Decisions before the next GPU window

1. **Prove the client.** Record the actual failure phase and nested transport error. The experiment's deadline must cover both HTTP timing and application cancellation. No invented progress or silent reconnect. Then verify the actual Pi and gateway route, with prompt length before and after wrapping, no unrequested compaction and explicit output space. A client cold load is a separate test from accumulating context through work.
2. **Compare stock first.** `info` says 524288 × 8 can fit via NVMe streaming. It counts a 2.30 GiB pinned trunk, 57.39 GiB KV/state/fixed and a minimum fraction of 15.45 GiB routed weights. This is not measured service behavior. The auto chooser estimates 16 KiB × slots × context (64 GiB here); streaming pool sizing counts a different number of KV/index copies; final slot admission checks full banks against 95% of the heap. Trace all three decisions (`serve/src/lib.rs:1672–1689`, `model/src/qwen4_gpu.rs:2116–2144,3418–3459`, `model/src/moe_stream.rs:965–1036`, under `crates/`). Record actual mode, disk reads, prefill speed and competing latency. Streaming experts is not paging conversation history. If stock performs well, skip the allocator change.
3. **If needed, budget bytes end to end.** Use the same plan at expert selection, explicit admission and every growth. Reserve live, fixed, scratch, projection, anchors and transition peak first. Track actual bank capacity, not just token length: banks grow in 4096-row steps with 8192 slack and do not shrink when reused for short text. Reclaim unused capacity of eligible banks; never overwrite a pinned writer or fork parent. Admit growth before invalidation and report an unretained save rather than calling it a hit. Test full → short → full churn, allocation failure and cancellation. Do not remove the existing working-set check without an equivalent peak guarantee.
4. **Optimize the common path.** Reuse exact stable prefixes across ordinary turns. Compare 500k cold, unchanged, appended and changed-in-the-middle on real clients. A true switch away and back can copy roughly 6 GiB to restore 500k; measure bytes and delay separately from the incremental save. Investigate avoiding copies only if that dominates. Keep short requests able to interrupt long reads. No permanent reserved caller and no automatic shortening.
5. **Evidence ladder.** Fresh isolated process per matched case: 120k baseline, 250k solo and mixed, then 500k solo and mixed. Add at least one growing coding history, multiple deep edits, seven revisits, cancellation and a warm restart. Require observed input lengths, exact retrieval and corrections, no stale substitutions, a real interrupted read, bystander first text/gaps/completion, peak bytes, swap, pressure, restoration and real-client delivery before changing any advertised limit. Check long-range reasoning separately from code retrieval.

Independent review caught growth peaks and restoration copies. Its proposed six-bank fix does not apply: `serve/src/lib.rs:1771–1773` enables automatic banks only for slots == 1. Explicit eight uses a different path. Holding the large request indefinitely would defeat the interactive goal.

## Build evidence

Local release Metal binary SHA-256 `27573300be0eb43b0bc054568894a51fc147dc2422f327ead1d5165f21c60889`. Offline locked build. Rust: 131 portable serve + 60 tokenizer/prefix-cache/moe-cache/cancel + 138 Metal-feature serve + 17 bank + 1 slot budget + 38 pure serve + 2 CLI budget + 2 real-vocabulary fixture tests = 389 passes across configurations, 3 ignored, live HTTP excluded. Qwen4 integration target compiled only. Metal+Vulkan check passed. Node: 47 passes including the existing 250k harness. These are not 436 distinct production scenarios.

## Isolated transport comparison (no model)

Node 26.14.0, bundled Undici 8.12.4. A loopback HTTP fixture sent an SSE role event, stayed silent for 310 seconds, then ended with a DONE frame. Two simultaneous POSTs with 900000 ms application abort timers. Default fetch failed in the body at 301415 ms after one chunk, `UND_ERR_BODY_TIMEOUT`, signal not aborted. With per-request dispatcher header and body timeouts aligned to 900000 ms the other call received both chunks and completed at 310014 ms. No installed settings changed. This reproduces the timing and failure class within 128 ms of the 250k server total, **not** proof of the historical cause; the original client discarded the nested error and the two clocks measure different spans. The isolated dispatcher experiment is not a supported production integration. Use a supported request-scoped transport and verify cancellation through the real route. Never raise the global timeout or send fake tokens.
