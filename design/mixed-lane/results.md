# Mixed-lane evidence • 21 Dec 2026

**The short edit finished in 6.55 s instead of 26.19 s; the long read took 49.07 s instead of 43.12 s.** One matched cold collision per setting, not a general speed estimate. The first version improved only time to first content. No change to the regular server binary, launch settings or gateway.

## Rotation measurement • 21 Dec 2026

**Matched original workload: the slowest edit closed in 2.74 s instead of 9.33 s, 71% less waiting.** This compares 85de9c1 against 1d78878, not against the 10.30 s historical trace or the default batch policy. The old and new servers each ran the same current client with tracing off. One run per setting, not a distribution. [CSV](metal.csv) rows `rotation/*` retain per-owner answers as equality groups, not text.

All times below are seconds from **scheduled arrival**, including late sends. Use the unrounded client values: event duration from send + actual send time − intended arrival. Priming excluded. The edit and chat columns are the maxima across three edits and nine chat turns respectively. The reader is one 24,000-token input.

| Mixed run | Edit first | Edit done | Chat first | Chat done | Reader done | Correct |
|---|---:|---:|---:|---:|---:|---:|
| before • original | 6.83 | 9.33 | 1.99 | 2.36 | 32.89 | 12/13 |
| after • original | 2.66 | 2.74 | 2.05 | 2.41 | 33.59 | 12/13 |

- **Where time went:** the original edits closed in 6.06 / 8.20 / 9.33 s before and 2.74 / 2.51 / 2.28 s after. Worst delay sending fell from 4.20 s to 2 ms. The first answer's 3.40 s stall disappeared; the longest editor gap across the three edits was 57 ms after. The reader finished 0.70 s later and the slowest chat started 53 ms later. This is a latency result, not a throughput gain.
- **Same work:** all 13 original input lengths, cache hits, output lengths and answer digests matched across builds. The original first edit was still wrong in both (two extra backticks). Counting only the two correct edits, worst scheduled completion fell from 9.33 s to 2.51 s. The original runs remain failures.
- **Handoffs:** the old server sliced the editor three times; the new one never did. Both sliced chats six times. In a separate candidate diagnostic, each wave of four requests was already waiting when the reader saved. The editor ran last with only the reader waiting, finished in one segment, and kept its prefix (1361 / 1400 / 1449). The reader saved and restored at 2061, 4109 and 6157, then completed with 16 output tokens and zero entry cache. The diagnostic's worst edit was 3.14 s; trace timings are not pooled with trace-off runs.
- **Limits:** fresh process per condition, one M3 Max, loopback 18099, SJF + relative prefill, eight banks, 16-token decode slice, only the synthetic editor classed batch, greedy output. GPU activity sampled at handoff, not continuous thermal isolation. Cold prompts, sustained arrivals, longer answers and other class mixes may differ.

**Explicit plain-text fixture (different prompts; correctness only).** New build: control 13/13, short 12/12, mixed 13/13. Nine edit responses were exactly ten bytes. Both comparison sets matched the new control. All non-edit digests also matched the historical standalone fixture; the edits matched the literal expected bytes independently. Across all six conditions, 74/77 workload turns correct, none missed, aborted or timed out. Entry cache usage matched the server log for every recorded turn and prime.

Do not use the plain control as isolated timing evidence. A separate GPU client started at 15:40:06 ET (UTC-05:00), after the original comparison and diagnostic. It was observed on the GPU during the short condition; its contribution was not measured. The control log also shows one extra, unattributed request during the reader and two reader yields. There were 18 requests but only 17 completion lines; the 17 expected calls all completed. The plain mixed run had 17/17 including priming and no editor slices. Its worst scheduled edit completion was **6.46 s** (chat first 3.65 s, reader done 39.37 s). The time budget precluded a previous-build plain run. No speed comparison on this variant. Repeat it with uncontested hardware and a private test listener before a rollout decision.

## The 10.30 s edit • 21 Dec follow-up, offline

The third edit in mixed1 was sent 4.93 s late because earlier edits were still running. Once sent it took 5.38 s to close. It wrote all four visible tokens, then the server let the reader run another 2048-token chunk before checking for the end of the answer. The reader had already received service but still had 13,747 tokens to read. It was taking the early handoff meant for first words.

| Prior GPU trace | Reader position at writer pick | Visible tokens before / after pause | Pause until next pick | Pick to end |
|---|---:|---:|---:|---:|
| edit 1, seq 9 | 2061 | 4 / 2 | 3571 ms | 44 ms |
| edit 2, seq 13 | 6157 | 4 / 0 | 2461 ms | 21 ms |
| edit 3, seq 17 | 10253 | 4 / 0 | 2443 ms | 20 ms |

Durations are differences of same-request trace timestamps. The first pause also contained the next chat wave. **These are measured waits on 85de9c1, not savings.** Removing one pause changes later arrivals and cache pressure.

At fcee94d, in relative prefill + SJF only, a saved reader still above the existing readiness limit gets the regular handoff from a batch writer at a full slice (16 here). A ready or new unspoken interactive waiter still gets the early opportunity (4 here). No prediction of answer length. Replay of the three queue states failed on the old fourth-token decision, then passed for all three. The tests also check the full handoff, a competing arrival, cancellation, restored readiness and the previous policy. This does not bound the wait under continuous arrivals.

At 9878b18, 153 Rust tests passed, three ignored; 39 client tests passed. The CPU-only serve configuration now also passes 75 overlapping tests. The release built, strict TypeScript and Metal/Vulkan checks passed and 128 workspace test binaries compiled. A separate timing regression (a75f49b) preserves intended offsets rather than adding and subtracting an absolute clock epoch; measured send and event times are not rounded.

**Next isolated test:** run the original mixed trial against 85de9c1 with tracing and the same arrival schedule. Check each handoff against who was waiting, including normal reader progress. Separately run fresh control, short and mixed with `--plain-edit` and a new digest file. Compare scheduled-to-completion, chat gaps and reader completion with tracing off. No live measurement of the new slice rule yet.

## Verification • 21 Dec 2026, 15:02–15:09 ET (UTC-05:00)

**The editor kept its history. It still waited too long behind a reader.** One fresh process per condition, tracing on throughout, same GPU, weights, loopback endpoint, eight banks, slices of 16, SJF. Only the editor was batch class. Compare 0c0d115 (0) with 85de9c1 (1), not the older policy baseline. [CSV](metal.csv) rows prefixed `verify/`. First content and completion below are worst **scheduled arrival → event**, including any delay sending; the CSV's first and done columns start at actual send. Seconds, one observation per workload, not throughput estimates.

| Run (in order) | Mode | Chat first | Edit first | Edit done | Reader done | Edit cached tokens |
|---|---|---:|---:|---:|---:|---|
| short0 | prefill | 0.81 | 3.25 | 3.31 | — | 1361 / 0 / 0 |
| short1 | prefill | 0.80 | 1.42 | 1.48 | — | 1361 / 1400 / 1449 |
| mixed1 | prefill | 2.33 | 7.78 | 10.30 | 33.82 | 1361 / 1400 / 1449 |
| mixed0 | prefill | 2.37 | 10.59 | 13.60 | 40.75 | 1361 / 0 / 1449 |
| batch1 | batch | 30.67 | 33.95 | 34.02 | 34.71 | 1361 / 1400 / 1449 |

- **Correctness:** 58/63 correct. Every workload exited 1 on the first edit, with the same extra backticks as the historical standalone control. All 63 digests matched that control by owner/turn. None missed, timed out or aborted. No passing reference inferred. Trace overhead and run-to-run variation are uncontrolled.
- **Cache:** mixed1 saved the 24k reader six times. After the last restore at 12,301, client usage correctly showed zero cached at entry. mixed0 wrongly showed 12,301. The candidate's stream counts agreed with the completion logs and initial restores, including priming. Mixed1 kept the editor on bank 0 with prompt ends 1400, 1445, 1490 despite slice extensions. Second input reused 1400; the fixed history does not contain the model's backticks. Third reused 1449. This supports the fix; it does not isolate every earlier eviction.
- **Outstanding wait:** mixed1's first edit had a 3.59 s gap. Its third edit was sent 4.93 s late behind earlier turns and took another 5.38 s to finish. Reporting only 2.85 s from send to first text would hide that delay.
- **Shared opening (separate diagnostic):** start the control's 24k reader. After its 13-token chunk enqueue a second copy with 7896 filler words (8000 tokens). It restored the first save at 2061. On that restore submit the cold row-2 editor. Revoke the second caller after its acknowledged save at 4109. Both saves used bank 0. The trace recorded queued cancellation; the survivor restored 4109, saved and resumed at 6157, reached zero pinned banks and matched the standalone reader bytes. The edit and its repeat matched, reporting 0 then 1113 cached. This checks compatible extension, not all eviction or cancellation races.
- **Formatting (separate diagnostic):** after the editor prime, run the original first edit, then append the explicit plain-text instruction, then instead remove inline backticks from the original question. All three restored 1361 tokens. The original returned 12 bytes; each alternative returned the required 10 bytes exactly. One sequential probe, not a passing concurrent control. The new `--plain-edit` option reproduces the explicit variant without relaxing grading or mixing references. Repeat control, short and mixed with this option and a new reference path on fresh servers before rollout.
- **After the live run:** the cancellation exposed an inaccurate “before it ran” message. b243ee6 distinguishes never-started, partially read and partially written requests. 7f673dc adds the separate fixture. Neither change was in the measured binaries. The original service was restored, not upgraded; see main's PLAN-prod-cutover.md §25.

## Metal run • 21 Dec 2026

Apple M3 Max, 30 GPU cores, 96 GiB, Metal 4. I drained 8099 and saved the openings before each exclusive window. Fresh 18099 process per condition, GPU guard enabled, same Qwen4-35B-A3B Mix-31G, context 131072, eight banks, SJF, 16-token decode slices, MTP exact verification, safe math, reasoning off. Synthetic fixtures only. Editor in the batch list; reader and chats interactive. This exposes the conflict, not necessarily the original callers' classes.

The [per-turn measurements](metal.csv) use client elapsed milliseconds. Intended and sent are offsets from condition zero. First, last and done are relative to send. Gap is the longest gap **between content chunks**; it excludes a stall after the last word. Blank means unavailable. The content group is an equality label assigned from the full output digest, not a score. Rates use the whole condition after priming, so compare per-turn times rather than rates across differently staged controls. The server's initial cache estimate comes from its done line; streamed usage can instead report how much of the request was restored on the last resume. For example, 32,781 reported cached tokens on a fresh 35,441-token read came from this read's own checkpoints. Do not count those as warm tokens.

### Cold collision (row 2)

One 1,113-token edit arrived 18.49 s into a 35,441-token read. Times in seconds, tracing **off**. Each row is a single run.

| Run | Build / preemption | Edit first | Edit done | Reader done |
|---|---|---:|---:|---:|
| pilot/solo | 31b703e / prefill | 1.51 | 1.56 | — |
| pilot/batch | 6f55b6a / batch | 26.14 | 26.19 | 43.12 |
| pilot/before | 6f55b6a / prefill | 27.55 | 27.60 | 44.53 |
| pilot/after | 31b703e / prefill | 2.22 | 27.85 | 46.31 |
| repair/fixed | 937a4e0 / prefill | 3.66 | 6.55 | 49.07 |

In pilot/diag, the first scheduler fix handed the GPU to the edit at token 16,397. The editor wrote four tokens, then parked for the reader. Eight further saves immediately reselected that same reader: the picker treated parked writers as ineligible after they stepped aside. The stream had all the visible text but the request could not finish. This is why inter-content gaps alone missed the stall.

The new regression reproduces the second choice, using the real requeue. The repair leaves hold, overdue and ready turns alone. In the remaining fallback the shortest reader gives way to a writer already ahead of it in the queue. A reader that just progressed goes to the back.

In repair/diag, both requests restored at zero initially. The reader saved at 16,397, the editor wrote four tokens and parked, then the reader restored at 16,397 and saved at 18,445. The editor resumed at 1,116 of 1,117 tokens and finished at 6.42 s. The reader restored at 18,445 with zero pinned banks on the next chunk and finished at 48.40 s. No immediate self-selection. Traced runs establish order, not the timing comparison. Both answers matched across the cold collision runs.

Separate checks on **31b703e**: abort at 3.00 s, engine confirmed cancellation at 4.53 s with zero written. This was a read, not a disconnect immediately after a save. In the writer test a chat triggered by the first word got content in 431 ms, and the writer resumed, completing 479 tokens in 7.05 s. Longest writer gap 429 ms.

### Three chats, editor and 24,000-token reader

Each chat and the editor had three turns scheduled at +1, +5 and +9 s. Each owner waited for its prior stream to finish. The old setting delayed later chat sends by up to 28.49 s, so a median measured only after send would hide the stall. Worst time from the **scheduled** chat turn to first content fell from 30.52 s to 2.45 s. All nine chat turns started within 3 ms of schedule on the repair. The whole workload still took about 37 s either way.

| Run | First wave of chats, send to first content | Worst chat gap | Worst edit, scheduled to first content | Reader done |
|---|---:|---:|---:|---:|
| repair/base • 6f55b6a batch | 29.81–30.52 s | 1.61 s | 35.64 s | 34.78 s |
| repair/mixed • 937a4e0 prefill | 1.82–2.45 s | 0.77 s | 9.97 s | 37.02 s |

The editor still stalled. On the repair, its first answer had a 3.67 s gap. Its second turn saw zero of 1,445 input tokens reused; the last turn was sent 7.23 s late. The baseline also lost reuse, on its first edit. The timings alone do not identify an eviction mechanism.

With four short owners and no reader (repair/short), no chat waited more than 0.80 s for content. The editor still had zero cache reuse twice and took up to 3.23 s to start. With owners run one at a time (repair/control), every chat and edit started within 0.26 s. The reader alone finished in 30.36 s.

**Correctness failed in all four conditions.** Nine chats and the reader passed in both mixed runs; only two edits out of three passed. On the first edit the answer was wrapped in backticks instead of being a bare replacement line, confirmed by equality against that exact synthetic fixture. It also happened alone and with just the four short owners. Each client exited 1. The failed control did not emit a reference file. Comparing the recorded digests afterward with `compareDigests` showed zero differences from control across 13 mixed, 13 baseline and 12 short turns. The wrong answer matched too. The correctness check was not changed.

This is a single pass, not the proposed three alternating repeats. No isolated warm collision, other arrival rows, class swaps, sustained arrivals, second simultaneous cold reader or gateway measurement. There is no starvation bound here. Before changing defaults, isolate the editor's cache loss and exact-line failure, then repeat across classes and arrival orders.

### Service check

21 Dec, ET (UTC-05:00): drained and stopped the usual server at 14:02:07 and 14:10:12. The usual launch including warm-up finished successfully at 14:07:44 and 14:18:20 respectively. The first pre-launch utilization sample was still high (99%); no second model client was observed during that trial. Before the repair trial it fell from 98% to 0%, then 0%. These are not continuously monitored GPU isolation or thermal controls.

The regular server log had two drops before the first switch, three between windows and none after the second restore through 14:18:25 ET (UTC-05:00). It cannot count calls that failed to connect while stopped. All 67 measured client turns are recorded, including one intentional cancellation and four wrong edits. No measured timeouts or missed turns. Verified the original binary, guard, health response and a correct test answer on 8099; 18099 closed.

### Follow-up: sliced writers and cache retention (offline only)

The short run is the useful counterexample: the editor lost its prefix twice even without the long reader. Each loss followed a wave in which two chats were sliced. On a resume the server appends the generated tokens to the input. The model's exact save was recording that longer length as the latest *user* prompt. A 2,000-token input resumed after four tokens became a 2,004-token prompt boundary. A follow-up whose assistant history differs at 2,000 no longer qualifies to update that latest turn in place, even when the 2,000-token state is restorable.

The CPU regression assumes eight occupied banks (four priming prompts and four first turns), two unpinned batch banks and two resumed chats whose histories diverge at their original prompt ends. With the old bookkeeping, the real victim selector takes both batch banks, indices 3 and 7 in this example. With the original length from `SliceCarry` both rewrites stay in place. This demonstrates a mechanism, **not proof of which banks the live run evicted**. It changes neither token validation nor eviction policy. No measured timings above include this change.

Next isolated comparison: use the same short and mixed fixtures on 0c0d115 and the new build. With tracing enabled on the new build, check the numerical `bank` events (index, sync_from, rows, prompt_end, prior class and occupancy) alongside restores and slices. Test older branches as well as reserialized history. Compare outputs and actual reuse with and without slices. Keep the exact-line failure separate; no stripping backticks or replacing the failed control.

## Adversarial checks after 1bcc7ae • offline only

No GPU restart or inference in this pass. These changes are **not** in the Metal measurements above.

- **Checkpoint lifetime (df1404a).** Replayed the old `release_park` loop with synthetic token vectors. A different prefix was safe. A fresh request extending another's prefix, a nested cancellation, and a departure from a shared checkpoint each cleared the other turn's protection. A separate Rust test found the full-bank fallback chose bank 0 even though it was pinned and all other banks were protected. These are loss-of-protection reproductions, not observed answer corruption.
- The queue now holds a claim on the specific saved checkpoint. The last claim's departure releases it. No prefix scan. Tests exercise cancellation, two claims, repeated parks, abandoned yields and queue teardown. A saturated sweep covers 256 bank-class masks × 256 pin masks × two incoming classes = 131,072 cases with four protected interactive banks at most and bank 7 live. No eligible victim means no save; the running job continues. The internal Rust park and yield interfaces changed; all workspace test binaries compiled. HTTP request shapes did not change.
- **Accounting (ce894c2).** The old client usage path reported a cold request's own restored work as cached input. The original measurements retain both values. A regression replays restores at 16,397, 18,445 and 32,781 from cold and warm starts. The server now uses the first actual restore for both the log and client. Confirm over live SSE on the next isolated run.
- **Trial integrity (4a23ad6).** A condition deadline could pass as the planned disconnect, the disconnect check ignored parity failures, and a malformed event could leave the response stream open. Fakes reproduced all three. Truncated streams still fail even with correct visible text. These tests do not invalidate the previously traced 3 s cancellation.

At ce894c2: 150 Rust tests passed (serve, quant, tokenizer, gguf and the model library's Qwen4 GPU module CPU tests), three model-dependent tests ignored. All 36 client tests passed five consecutive times. Strict TypeScript and release build passed. The workspace compiled 128 test executables with `--no-run`; this was not a full hardware test run. The original exact-edit mismatch remains open. On hardware, also cancel one of two requests with a shared opening and check the survivor restores and finishes with identical bytes.

## Offline evidence

- Baseline: class-first dispatch could return a recently parked reader instead of the edit it yielded to. In the five-request regression, the last two selections were reader then edit. The new test failed on that order before the fix.
- Candidate: `9ca072f` changes the Qwen4 text path for **both** `LUNATIC_PREEMPT=prefill` and `LUNATIC_QUEUE=sjf` together. Among competing reads, it compares restorable work and uses class only to break ties. The existing production `batch` policy did not switch. No change to prompt chunks. A save failure still holds the live writer; an acknowledged save followed by disconnect now releases its pin.
- The real queue picker, with injected remaining work, selected the edit first across all four observed lengths plus a 15-token warm case, four class assignments and slicing on/off (40 combinations). The reader ran next. The five-way case selected two ready chats, one parked writer, the cold edit and the long reader. These are dispatches, not generated answers. A review also caught an interactive waiter losing to a parked batch writer; that test failed before the repair and passes now.
- `7f65b76` exercises the actual Tessera kernel and model service with fake streaming inputs. Its client is confined to 127.0.0.1:18099 and does not follow redirects. Neither its tests nor the Rust queue tests exercise live Metal checkpoint restoration.
- Offline check: rendered the first messages from `buildScenario` through `serve::qwen4_chat::render_qwen4_tokens` with effort none and `Tokenizer::from_gguf` on the local 35B-A3B Mix-31G file. After adjusting for template overhead the (reader, edit) counts were (34513,1109), (35441,1113), (36197,1121), (36938,1112), matching all four rows of overlaps.csv. The mixed inputs measured 24000, 2000, 4000, 12000 and 1400 tokens. These are full input lengths, not cache misses.
- `8fd948c` adds opt-in trace correlation. The tests check opt-in, sequence stability and format, not actual hardware tracing.

## Repeat locally, no GPU inference

From this worktree with Node 24 and the Tessera checkout alongside qwen4-local (or TESSERA_ROOT):

```sh
export CARGO_TARGET_DIR="$PWD/target"
cargo test --locked --offline --features metal -p serve
node --test scripts/lane-checks/*.test.ts
```

118 Rust tests passed at 937a4e0, one unrelated translation checkpoint test ignored. 33 Node tests passed. Strict TypeScript checking passed. This is the serve suite, not the full workspace suite.

## Reproduction and remaining comparisons • isolated GPU only

Follow [trial.md](trial.md). On an otherwise idle test host, start a fresh instance per condition with the specified model, port **18099**, eight banks, 131072 context, 16-token slices, SJF and `LUNATIC_AGENT_HEADER=x-gw-agent`. Test `batch` and `prefill` separately; use the pre-change binary at 6f55b6a for the old prefill comparison. Set the test batch list to editor, reader, both or neither for the class swaps. Do not run a second model beside an active server.

Use the test server's exact model ID for MODEL_ID. Each example is a **separate fresh-server invocation**; digest files must not already exist.

```sh
node scripts/lane-checks/mixed.ts --condition collision-edit --row 2 --edit cold --expect-model "$MODEL_ID" --digests target/edit-alone.json
node scripts/lane-checks/mixed.ts --condition collision --row 2 --edit cold --expect-model "$MODEL_ID" --compare target/edit-alone.json
node scripts/lane-checks/mixed.ts --condition control --expect-model "$MODEL_ID" --digests target/alone.json
node scripts/lane-checks/mixed.ts --condition mixed --expect-model "$MODEL_ID" --compare target/alone.json --json
```

Repeat for rows 1–4 and warm edits. Also run short, writer and cancel. Check real cache usage and actual arrival times before comparing. A digest match for collision-edit checks the shared edit only. A zero exit is not proof of a handoff.

For diagnostic runs set `LUNATIC_TRIAL_TRACE=1` on the **test** server. The `lunatic: trial` lines give a local sequence with microseconds since enqueue, not a cross-request clock. In log order, verify the short request enqueued during a read, a chunk with work remaining and a successful save, the edit selected, then the reader restored at the saved position and advanced to completion. Compare client first content separately from the server's first generated token. A soft overlap without a trace proves nothing about preemption. Repeat timed runs without tracing to separate logging overhead. No rollout until correctness, progress, cancellation and latency hold together.

## 21 Dec 2026 — 0.6.1 local cutover (04ae5fa)

Two failed checks changed the port. First the 24k control reader missed its exact answer.
The upstream minimum cacheable length suppressed the 13-row tile boundary and admitted a
16-row hit. Splitting from the actual cursor, independently of what can be saved, reproduced
the original digest and zero entry hit (8db87f8). Next the third opening evicted the first
and the fourth, batch, could not save despite free slots. An isolated selector replay assigned
0,1,0,none. With 04ae5fa surplus bases stay ordinary structural anchors: 0,1,2,3 with only
two protected. A new Metal test restores all four through a fork. No protection limit changed.

Final window 16:28:01–16:35:44 ET (UTC-05:00). Fresh process per condition on the same Mac,
Mix-31G, exact verify, safe math, 8 slots, 131072 context, editor batch, 16-token slices.
Same synthetic plain-edit fixture (three chats, three edits, one 24k read; 13 turns after
four primes). Max scheduled-to-event seconds, including send delay, not server execution time.

| Mixed run | Exact | Chat first content | Chat close | Edit first content | Edit close | Reader close |
|---|---:|---:|---:|---:|---:|---:|
| Previous live 0.6.0 batch | 13/13 | 30.131 | 31.989 | 34.999 | 35.047 | 34.205 |
| 0.6.1 remaining work | 13/13 | 2.006 | 2.376 | 2.622 | 2.673 | 33.389 |

Both matched the fresh standalone 13/13 control. No-reader short run 12/12. First chat
hits 1982/3982/11982 on both; first editor 0 vs 1361. The comparison includes cache and
scheduler changes; one pair is not a latency distribution. Request, terminal and entry
usage matched including primes. The separate original wording still failed the first edit
(12/13, exit 1): verified the same two extra backticks as before, not counted as a pass.
The separate traced cancellation ran two related reads; the sibling resumed at 2061,
saved at 4109 and left. The survivor restored 4109 and matched the independent digest;
the intervening edit reported 0 then 1113 cached on repeat.

Locked offline: 220 passed, three model-dependent skips; separate overlapping portable
serve 103 passed, Metal+Vulkan check and 135 workspace test executables compiled, not all
run. Node 39 passed, strict TypeScript passed. Hardware: both live HTTP tests, ordinary
live-logit verification, eight exact-policy Qwen4 tests including parked churn and growth,
and isolated Flint interleave passed. The initial merge received independent review;
follow-up review of the two repairs timed out. Direct diff and hardware checks above.
