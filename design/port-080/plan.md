# 0.8.0 integration — 27 December 2026, 10:50 ET (UTC-05:00)

Local merge of port/v071 (db05468) with upstream v0.8.0 (ba3a155, released
2026-12-27) in worktree `.worktrees/port-080` on branch `port/v080`.
Merge commit 41d83f2, parents db05468 + ba3a155. Not a service change:
the live server on port 8099 was not touched. Nothing pushed.

## What merged

15 upstream commits, base 65b0c75 (what port/v071 already carried) to
ba3a155 (tag v0.8.0):

- ba3a155 chore(release): bump version to 0.8.0
- 05b8dd2 feat(cuda,tts): native zero-cuBLAS CUDA backend for Caramel-2 1.1B TTS (#238)
- 2a1a85d fix(dory2,vulkan): run Dory 2.0 4B on Intel Arc (#236)
- 80796cd perf(cuda,voice-id): ECAPA-TDNN Voice ID optimization (#237)
- af23b25 docs(rtx3090): RTX 3090 support matrix (#235)
- 3c4a405 feat(cuda,glimmer,vision): W8A8 int8 ViT GEMMs default on CUDA (#234)
- 9a37d4f feat(voice-id): native Vulkan ECAPA-TDNN (#229)
- 1c28026 perf(cuda,glimmer,serve): GB10 Glimmer 1.5 NVFP4 prefill (#232)
- 404eaea feat(asr,metal): Apple Silicon Metal support for Nemotron 3.5 Transcribe (#233)
- 8757169 feat(cuda): Qwen4 UVA pinned host-RAM KV (#231)
- 9b12f2c feat(cuda,glimmer,vision): opt-in W8A8 int8 ViT GEMMs (#230)
- b17e10d feat(cuda,glimmer,vision): RTX 3090 tuning for 50L CUDA ViT (#228)
- 8714373 feat(tts,vulkan): Qwen3-TTS-12Hz on Intel Arc (B390) (#226)
- 3b1a091 docs(caramel): Apple Silicon dubbing proxy recipe (#227)
- 025888a feat(tts): native Apple Silicon Metal support for Caramel-2 (#225)

## Conflicts and how resolved

None. `git merge v0.8.0 --no-edit` auto-merged cleanly; no unmerged
paths. The five files both sides touched were checked by comparing the
merge tree against each parent:

| File | ours (base->db05468) | upstream (base->v0.8.0) | merge vs v0.8.0 | merge vs db05468 |
|---|---:|---:|---:|---:|
| crates/cli/src/main.rs | +4 | +51/-3 | +4 | +51/-3 |
| crates/cuda/src/engine.rs | +25/-3 | +102/-32 | +25/-3 | +102/-32 |
| crates/model/src/qwen4_gpu.rs | +906/-97 | +1/-1 | +906/-97 | +1/-1 |
| crates/serve/src/http.rs | +284/-26 | +420/-73 | +284/-26 | +420/-73 |
| crates/serve/src/lib.rs | +1095/-129 | +132/-24 | +1095/-129 | +132/-24 |

(columns: merge vs v0.8.0 shows our changes intact; merge vs port/v071
shows upstream changes intact.)

qwen4_gpu.rs: our symbols kept — CheckpointPin at line 1190, ParkLease
type at 1187, `lease: ParkLease` field on QueuedGenReq at 1182, pin
fields at 1268/2161/4501/6433, `park_turn_end` returning ParkLease at
7655. Upstream's one-line change is kept too: Canonical::Iq4Nl added to
the supports_8rows exclusion at line 1022.

## Verification

`cargo check --workspace --all-targets`: Finished dev in 41.48s, 0 errors
(warnings only).

`cargo test --workspace --locked --features metal --no-fail-fast`:
1085 passed, 3 failed, 110 ignored across 206 test targets. The three
failures are exactly the 26 Dec baseline set, all in test files
byte-identical between 65b0c75, port/v071 and v0.8.0 (git diff empty):

- qwen35_xmx_mm_moe_gqa_and_ops_parity (crates/kernels/tests/qwen35_ops.rs:423, GQA 8/2 err 0.0353)
- qwen35_dense_eval_logits_batch_parity_order_and_interleave (crates/model/tests/all_engines_batch_parity.rs:357, Qwen35Metal suf[1] seq diff 0.00543)
- live_http_moe_streaming_headers_and_sigterm_profile_persistence (crates/serve/tests/moe_streaming_http.rs, unsupported qwen4exp MoE quant Q4K on this backend)

Baseline 26 Dec: 927 passed, 3 failed. Delta +158 passed comes from new
upstream test files (caramel2 CPU/Metal/vocoder/dsp/tts, nemotron
transcribe, gemv_id misc, voice-id). No new failure.

`cargo build --release --locked --bin lunatic-local`: Finished release in
57.61s, warnings only. Binary prints `lunatic-local 0.8.0`.

## Artifact

SHA-256 first 8: c7a2a0ca (full: c7a2a0ca7a3c9dfa70abbd0dac177dbc12b7bfa3f06161349f31681fb2e7c0e0)

Binary: /Users/braydon/projects/experiments/qwen4-local/lunatic/target/prod-c7a2a0ca/release/lunatic-local (mode 700)
Source: /Users/braydon/projects/experiments/qwen4-local/lunatic/.worktrees/port-080/target/release/lunatic-local
