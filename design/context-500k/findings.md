# 500k on the shared M3 Max — decision record

## 24 Dec 2026 — 200k cutover decision and evidence

**Keep the deployed 200k working budget. Do not raise it or promise a fresh
200k response under load.** The model answered the isolated fixture. Two
loaded gateway calls missed first content; a separate same-input call reused
131181 tokens. The old 131072 holds in the [trial ledger](trial.md)
were decisions at the time, superseded by the 23 Dec cutover. The ledger
already contained the measurements; this decision page still ended at
the transport experiment. This is a record correction, not another run.

### Capacity and delivery

First-content times below are milliseconds. References are to trial.md
at dd1ebac unless a different file is named. Each row separates the
observed result from what it can establish.

| Case | Diagnosis | Check |
| --- | --- | --- |
| 20 Dec 516210 input | A deep hit made this look like a cold capacity result. No recall check. | 393403 cached leaves 122807 new; 20 drops. See original evidence below. |
| 22 Dec 120k | Eight histories can coexist at the control size. | 31/31 exact, seven warm, overlapping and revisited histories fully cached. [L32–45](trial.md#L32-L45) |
| 250k transport | The client timed out before model delivery. That alone says nothing about correctness. | A no-model 310 s silence separated the transports; the replacement completed all three actual calls. See transport comparison below and [L59–91](trial.md#L59-L91). |
| 250k answer | Delivery did not fix accuracy. A full cache hit repeated the miss. The mechanism is unresolved. | Fresh 333293 and repeat 18 both wrong; middle edit 184116 correct. No mixed pass. [L59–91](trial.md#L59-L91) |
| 160k and 200k | The synthetic register was recoverable, including under seven other histories. Not a monotonic capacity proof. | Both 3/3 solo and 31/31 mixed. Fresh solo/mixed 224769/212087 and 281249/269166 respectively. [L92–170](trial.md#L92-L170) |
| 225k and 500k | No intervening ceiling can be inferred. Traffic prevented the 225k launch; 500k allocation estimates were not a recall trial. | No 225k trial process or result. [L171–183](trial.md#L171-L183); see allocation arithmetic below. |

### 23 Dec qualification on 0.6.2, resident experts, eight banks

| Case | Diagnosis | Check |
| --- | --- | --- |
| Offline budget | The binary filter selected zero tests, not a pass. | Library target ran both within 38 CLI tests. 462 Rust passes across configurations, 53 Node. [L545–590](trial.md#L545-L590) |
| Native and short controls | No reproduced regression on the measured wording. Do not erase the older wording miss. | HTTP/ordinary/exact/Flint 2/1/9/1; control and plain 13/13 each, short 12/12, historical digests matched. [L591–609](trial.md#L591-L609) |
| Cancellation and writer | Dropping one reader did not destroy its sibling. Short work could finish while a writer continued. | One intentional drop, three completions, survivor restored 4109. Short finished +461 ms, writer +7177 ms, 479 tokens. [L605–609](trial.md#L605-L609) |
| Decision and vision smoke | The fixture wrongly required positive usage for a singleton that does no scoring. Original live answer unavailable. | Changing mock input 1 to 0 reproduced failure. Corrected fixture requires exact choice and zero usage only there. Subsequent live choice, typed, multi, singleton and image 5/5. [L610–650](trial.md#L610-L650), [L672–682](trial.md#L672-L682) |
| 200k solo | Reuse removes most repeat work; the edit restores only a compatible checkpoint. | 3/3 exact. Fresh/repeat/edit 267830/17/142536; cached 0/200000/98317 vs 99896 shared on edit. [L672–700](trial.md#L672-L700) |
| 200k mixed | Hits survived, but interleaving delayed short readers. Not evidence of simultaneous GPU execution. | 31/31 exact. 261203/89/134932 with the same cache counts. Seven early overlaps; median/worst first 902/1851. [L693–703](trial.md#L693-L703) |
| Append | The gate required the prompt boundary; the cache included the 11-token answer. Keep the warm gate **incomplete**, not failed recall or a retroactive pass. | Identical final POST: cold 260320, warm 356; 200011 restored of 200069. All four answers exact. Independent trace, both headers and usage agree on 200114 = 200103 + 11; 44 new. [L704–726](trial.md#L704-L726), [L744–764](trial.md#L744-L764) |
| Isolated Pi | Client framing fit. The cold read alone consumed nearly the entire shared time allowance. | 200103 input, 0 cached, 11 output, exact stop; 267863 elapsed vs 300000 gateway limit. No gateway on this test. [L744–750](trial.md#L744-L750) |

Rechecked the four stored context files in target/maintenance-1223-1110:
solo, mixed, append-cold and append contain 3 + 31 + 1 + 3 = 38 exact
answers. Only append has complete=false. This does not count the separate
Pi or follow-up probes.

### Shared service and decision

- **Outage vs timeout.** An idle check did not reserve the only listener.
  The 22 Dec outage had nine gateway 502s. On 23 Dec two connect failures
  stopped the second attempt before smoke; five more occurred during the
  isolated Pi window. Short routed checks and the supervisor returned on
  0.6.1; neither proves zero direct impact. See [L5–31](trial.md#L5-L31),
  [L637–671](trial.md#L637-L671) and [L765–780](trial.md#L765-L780).
- **Cutover.** The post-launch verifier assumed adjacent flags. Checking
  actual values confirmed the intended 262144 × 8 installation. Both Pi
  registrations allow 216384 minus 16384 reserve = 200000 including framing;
  216384 + 32768 output fits. Four warm-ups, exact answer, guard, supervisor
  and 30 outer tests verified. [L781–802](trial.md#L781-L802)
- **First loaded read.** HTTP headers and a zero client exit hid missing
  content. 200096 input, 36 yields, final call 504 at 300002; server
  dropped at 304794. No backward yield here. [L803–812](trial.md#L803-L812)
- **Same input.** The previous final yield matches 131181 restored;
  68915 new. Exact stop, 115928 to content, 116102 total. Other arrivals
  fell from 72 to three, so this cannot isolate the cache benefit.
  [L813–819](trial.md#L813-L819)
- **Changed opening.** 200107 input, no gateway queue, same 504 at
  300002. No hit count on drop. The yield regressed 86125 → 6253 around
  an image call. The image path clears all text banks and pins. Strong
  evidence of lost progress, not a measurement of lost seconds or the
  sole explanation for timeouts. The short routed control returned exactly
  in 524 ms. [L820–861](trial.md#L820-L861)
- **Later releases.** Outer 41b218a and 258aca9 changed the binary for
  [token scores](../token-probabilities/trial.md) and [continuation](../token-probabilities/continuation/trial.md),
  not the capacity decision. Their short checks did not repeat long qualification.

**Held:** no new hardware case, rollback drill, shared interruption or
promotion. A quiet machine is necessary, not authorization. A shared
interval needs the owner's grant and coordination of direct and gateway
callers. In such a window, compare matched parked readers interrupted by
text vs image, verify the actual restored position and exact answer, and
measure end-to-end first content separately from per-segment time.

## Original 22 Dec 2026 investigation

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
