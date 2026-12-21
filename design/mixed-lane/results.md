# Mixed-lane evidence • 21 Dec 2026

**The scheduling reversal reproduces on CPU. The candidate fixes that choice. No measured GPU latency improvement yet.** The M3 Max has one GPU and the production server is resident. A second port is not a second GPU. No live requests, restarts, changes to the launch script or changes to the gateway.

## What ran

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

117 Rust tests passed, one unrelated translation checkpoint test ignored. 33 Node tests passed. Strict TypeScript checking passed. This is the serve suite, not the full workspace suite.

## Still to measure • isolated GPU only

Follow [trial.md](trial.md). On an otherwise idle test host, start a fresh instance per condition with the specified model, port **18099**, eight banks, 131072 context, 16-token slices, SJF and `LUNATIC_AGENT_HEADER=x-gw-agent`. Test `batch` and `prefill` separately; use the pre-change binary at 6f55b6a for the old prefill comparison. Set the test batch list to editor, reader, both or neither for the class swaps. Do not run a second model beside production.

Use the test server's exact model ID for MODEL_ID. Each example is a **separate fresh-server invocation**; digest files must not already exist.

```sh
node scripts/lane-checks/mixed.ts --condition collision-edit --row 2 --edit cold --expect-model "$MODEL_ID" --digests target/edit-alone.json
node scripts/lane-checks/mixed.ts --condition collision --row 2 --edit cold --expect-model "$MODEL_ID" --compare target/edit-alone.json
node scripts/lane-checks/mixed.ts --condition control --expect-model "$MODEL_ID" --digests target/alone.json
node scripts/lane-checks/mixed.ts --condition mixed --expect-model "$MODEL_ID" --compare target/alone.json --json
```

Repeat for rows 1–4 and warm edits. Also run short, writer and cancel. Check real cache usage and actual arrival times before comparing. A digest match for collision-edit checks the shared edit only. A zero exit is not proof of a handoff.

For diagnostic runs set `LUNATIC_TRIAL_TRACE=1` on the **test** server. The `lunatic: trial` lines give a local sequence with microseconds since enqueue, not a cross-request clock. In log order, verify the short request enqueued during a read, a chunk with work remaining and a successful save, the edit selected, then the reader restored at the saved position and advanced to completion. Compare client first content separately from the server's first generated token. A soft overlap without a trace proves nothing about preemption. Repeat timed runs without tracing to separate logging overhead. No rollout until correctness, progress, cancellation and latency hold together.
