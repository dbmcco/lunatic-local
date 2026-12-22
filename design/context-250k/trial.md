# A 250,000-token request with seven other active histories

22 Dec 2026 · Preflight only. The shared process is still 131072 × 8, unchanged since 21 Dec 22:00:00.305 ET (UTC-05:00). The first possible 24-hour mark is 22 Dec at that time. Recheck the health start, not just the clock. No service handover is armed by this document.

## Measured without serving

- Separate worktree trial/context-250k off 235d3f7 including tokenizer fix fbbb231. Production executable untouched. Release Metal build SHA-256 010b40b403b623b7fdacbb713b1a586362526edf7587aa495030f825a3dc269f. The candidate's info estimate for 262144 × 8 is 58.98 GiB of 77.76; allocation and resident usage under churn are untested.
- The generic template undercounted the first control by 11 tokens (120011 vs 120000). Qwen4 adds a reasoning system message even at none. The fixture now uses the HTTP path's rich parser and Qwen4 token renderer; the test compares every token ID against the hints-producing path. Final counts include all framing. At 250000 there are 12144 tokens left for output or more framing, not 250000 plus unlimited caller instructions. Test output cap: 32.
- Control, both context settings: 120000 tokens, label offsets 6014 / 59887 / 113745, first changed token 59891. Target: 250000 tokens, offsets 12509 / 124882 / 237255, first changed token 124886. Zero based. Only the middle code changes.
- 47 Node lane checks, 105 portable serve checks, 13 tokenizer checks (2 ignored), 2 example tests including real vocabulary passed; TypeScript no-emit passed. The 31-call mixed path through Tessera also carried the full generated fixture against synthetic streams with external fetch disabled. These are transport and measurement checks, NOT inference or evidence of recall. No second GPU model launched.
- Both matching Pi provider entries still declare 131072. Gateway source can skip a request on configured context or close a slow first response. Verify the actual client route and whether compaction, routing or timeout intervened before advertising the larger limit. Do not overwrite global defaults to make local tests pass.

## Reproduce the safe part

In the isolated checkout, set GGUF to the same local Mix-31G weights. Do not run builds in the production checkout. Set TESSERA_ROOT to the existing Tessera checkout if not discovered.

```sh
export CARGO_TARGET_DIR="$PWD/target"
QWEN_TEST_GGUF="$GGUF" cargo test --offline --locked -j 3 -p serve --no-default-features --example context_register -- --include-ignored
cargo build --offline --locked -j 3 -p serve --no-default-features --example context_register
node --test scripts/lane-checks/*.test.ts
node scripts/lane-checks/context.ts prepare 131072 120000 "$GGUF"
node scripts/lane-checks/context.ts prepare 262144 120000 "$GGUF"
node scripts/lane-checks/context.ts prepare 262144 250000 "$GGUF"
cargo build --locked --offline -j 3 --release -p lunatic-local --bin lunatic-local --features metal
target/release/lunatic-local info "$GGUF" --ctx 262144 --slots 8
```

## Hardware window, not automatic

Operator coordinates one GPU and tells the owner before interruption. Preserve the current soak. The short-lived 8099 supervisor may relaunch production when absent: require confirmed exclusive control and a durable restore path first. No second model, no replay of old cutover scripts, no blind swaps. Verify live in-flight traffic, GPU occupancy, baseline swap, sidecar, projection, guard and rollback. Stop on swap growth or WindowServer stall. Keep the current binary, private openings and 131072 × 8 setup intact for restoration. Verify continued health after the launcher exits.

For each row start the SAME isolated Metal candidate fresh at 127.0.0.1:18099 with eight histories, production vision projection, reasoning none and identical queue, slicing and math options. Capture the launch parameters, memory and server counters separately. The models endpoint verifies name and context, NOT slot count. One invocation per fresh process:

```
node scripts/lane-checks/context.ts mixed 131072 120000 "$GGUF"
node scripts/lane-checks/context.ts mixed 262144 120000 "$GGUF"
node scripts/lane-checks/context.ts solo  262144 250000 "$GGUF"
node scripts/lane-checks/context.ts mixed 262144 250000 "$GGUF"
```

Per-call timeout 900 s for measurement, not a proposed product timeout. This is a substantial exclusive window. Do not leave traffic queued behind the measurement. Preserve partial results on failure. No retries. Review actual prefill, first content, streaming gap, completion, misses and cache counts. The first long call may share a tiny common header; inspect reported reuse. Seven unique desk markers test cross-talk. Seven priming calls precede the warm controls. During probes start at +1 … +7 s. Client overlap is measured up to first content, not proof of internal GPU order. Compare with server timestamps.

Exit 1 = wrong text; 2 = trial error, including bad usage or drift; 3 = incomplete evidence. Even exit 0 is not a rollout decision. A correction may restore less than the common prefix if the checkpoint isn't exact. Inspect correctionUnrestored in tokens, especially a tiny header-only hit. Read the fresh/repeat/correction rows separately. Seven short histories and one deep one are not eight fully populated 250k histories. Do not generalize from three exact codes to real document quality.

## Readiness delta — 22 Dec 2026, 09:17–09:18 ET (UTC-05:00)

Not ready for live use. Same healthy process (1797908400305; 677 whole minutes up at check), 131072 × 8. After the latest 8099 start banner, five worker panics at crates/tokenizer/src/lib.rs:1210:48, each splitting at byte 15904 inside a character (server.log lines 60717–60739). These are five events, not necessarily five distinct inputs. The 08:07 wake reported zero. A full day of uptime would not establish a fault-free day. Separately, 205 disconnects, 118 with zero generated tokens; no attribution to the panics.

Production hash still starts 9850a5f9; trial hash matches above. Trial includes fbbb231; reran tokenizer tests (13 passed, 2 ignored) and CPU prepare (250000 exact, offsets unchanged). No model inference. No trial listener, no current handover; the dated approval file is stale and concerns 131k only. Coordinate exclusive access and durable rollback before hardware tests. Validate the tokenizer repair at the current size first; do not promote on uptime alone.
