# 0.8.1 integration — 29 December 2026, 08:20 ET (UTC-05:00)

Local merge of port/v080 (942c3d1c) with upstream v0.8.1 (6604b561, released
2026-12-28 21:50 UTC) in worktree `.worktrees/port-v081` on branch `port/v081`.
Merge commit ebd3843e, parents 942c3d1c + 6604b561. Not a service change:
the live server on port 8099 (0.8.0, prod-c7a2a0ca) was not touched. Nothing pushed.

## What merged

132 files changed, 21,563 insertions. Upstream commits v0.8.0..v0.8.1:

- 6604b561 chore(release): bump version to 0.8.1
- 81094ac3 feat(metal,caramel2): incremental chunk streaming (#256)
- c062f58b feat(metal,glimmer): DFlash-2 best-first tree speculation (#253)
- 3b34b5be feat(metal,voice-id): native Apple Silicon Metal Voice ID (#244)
- 921a1360 feat(metal): Muse Glimmer 1.5 mmproj vision on Apple Silicon (#275)
- f738430f feat(vulkan,qwen35): concurrent decode slots (--slots N) (#258)
- fda867c9 / 28fa5a48 / 61e5f6b0 / 4774f680 feat(vulkan,qwen4): concurrent decode slots (#248, #247, #252, #254)
- 41d12437 perf(cuda,qwen4): 4096-token prefill chunk, chunk16 GDN scan (#257)
- 8f19e502 cuda(qwen4): --kv-snapshot on CUDA (#249)
- 5b850560 feat(asr,diar): min_speaker_s (#259)
- 1843ef00 / a38d0ff8 / 7caa5b0c / 7a65832d / de23ebdc / 27e5b916 / 6808a976 docs and other-backend work

## Conflicts and how resolved (5 hunks, 2 files)

Both sides changed 7 of the same files. `cli/src/main.rs`, `cuda/src/engine.rs`,
`model/src/qwen35_gpu.rs`, `model/src/qwen4.rs`, `model/src/qwen4_gpu.rs` auto-merged.

`crates/model/src/vision.rs` (2):
- struct init — kept both field sets: ours `i_sub`, `c_patch` and upstream `mm_tiles`,
  `swap_grid`, `p_quant`, `glimmer`. `c_patch` retyped `usize` -> `VitW` (upstream's
  `upload_f16_mat` now returns `VitW`), the one readback site uses `self.c_patch.ci`.
- layer push — upstream's `let (p_ffn, do_ln) = lyr.p_post_ffn_ln...` line kept, our
  `mark_blk0` block kept after it.

`crates/serve/src/lib.rs` (3):
- kept our `requeue_progress` and appended upstream's `BatchedSlotCall` + `drive_batched_slots`.
- queue decision: kept our arm (sjf, `by_work`, our `pop_next` signature) with upstream's
  renamed flag `front_is_sampled_vulkan`.
- Vulkan multi-slot arm: took upstream's `drive_batched_slots` refactor; adapted it to our
  `QueueReply` (req.tx.tokens()) — 2 lines.

## Verification

`cargo check --workspace --all-targets`: 0 errors (warnings only).

`cargo test --workspace --locked --features metal --no-fail-fast`: 1118 passed, 7 failed,
117 ignored across 215 test targets.

The 3 failures from the 27 Dec 0.8.0 baseline are unchanged:
- qwen35_xmx_mm_moe_gqa_and_ops_parity (kernels/tests/qwen35_ops.rs)
- qwen35_dense_eval_logits_batch_parity_order_and_interleave (model/tests/all_engines_batch_parity.rs)
- live_http_moe_streaming_headers_and_sigterm_profile_persistence (serve/tests/moe_streaming_http.rs)

Four new failures, all upstream's own tests in files byte-identical to v0.8.1
(`git diff --stat v0.8.1 -- crates/kernels crates/vk` shows only our added
`vk/tests/bandwidth_probe.rs`), so they are not from this merge:
- qwen4_multislot: multislot_state_ops_match_single_sequence_runs / multislot_splitk_decode_attention_matches_single_rows / multislot_qsa_dense_and_sparse_match_single_sequence_runs (header says Linux Vulkan only)
- vit_ops_glimmer_pixel_shuffle (kernels/tests/vit_ops.rs)

## Next before any cutover
- build a release artifact from `port/v081`, test on a side port, then swap prod and update
  `serve_default.sh` (prod/v081 tag + LUNATIC_BIN path).
- the lane's supervisor/plist fix from this morning is separate and live.

## Artifact and cutover (08:44 ET)

- `cargo build --release --locked --features metal --bin lunatic-local` in the worktree: 44.45 s.
  sha256 b3bca55b32785934d81c56fe8ccfc11447bd3cab432bbf76aca1eeec5f7a534f; `lunatic-local 0.8.1`.
- Installed at `lunatic/target/prod-b3bca55b/release/lunatic-local` (mode 700).
- Live on 8099 via `serve_default.sh prod`: READY after 9 s, pid 53448, chat ok, four companion
  openings re-warmed, vision answer correct on a synthetic PNG, serving line
  "ctx 262144, metal4 (mtp+burst+f16gdn), vision=mmproj". Rollback: `serve_default.sh v080` (prod-c7a2a0ca).
- No side-port run: the live model held 26.4 GB of the 96 GB machine (91 GB used), so a second
  model was not safe; gated on the test run plus live checks.
