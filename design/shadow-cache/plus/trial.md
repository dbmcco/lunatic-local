# Companion trial · 23–24 Dec 2026
The card remains provisional. These are six independent evals, not a
replacement server. Neither model weights nor the two first-content
deadlines are changed. No inference requests. The real tokenizer reads
the local GGUF vocabulary only. Run one CPU comparison group 90 seconds
after each hour closes, in its own private working directory. The first
experiment's immutable copy is separate.

## Controls and preview

12:25–13:25 ET (UTC-05:00) on 23 Dec. 296 arrival timestamps, including
earlier validation traffic, in twelve five-minute windows. 247 done, 35
of those gone, 22 served, 27 drops. Not a normal-load sample or a live
test of the proposals. Private results: target/plus-1223/matched.json.

1. **Background prefill.** Independent arrival pairs within each bucket,
   never a claim that a gap was idle. Assume a fixed 250 or 2000 ms previous
   foreground cost, a known stable candidate and uniform 266898 ms / 200k.
   Start only in a remaining gap. Finish an in-flight slice on arrival;
   count its full wait, and credit only complete matching state. Keep
   speculative and excess busy time separate from user wait. At 1024 and
   250 ms, 284 pairs saved a mean 10.05 s with a fully stable prefix;
   no common prefix instead added 0.69 s mean wait and 3050.235 s total
   wasted work. No costs for contending readers, copying or eviction;
   summing those independent opportunities is not a throughput forecast.
2. **Pipelining.** Four synthetic prompts, 36291 rendered Qwen tokens in
   total. Compare full ID sequences and common prefix on both paths. Warm
   vs displacing the tokenizer's 16-entry segment cache outside timing.
   The parallel path overlaps preparation with a sleeping stand-in for
   the preceding request, not the device processing its own next input.
   It includes thread start and join; zero delay is an overhead check.
   No claims about measured GPU overlap. Sleep jitter can exceed CPU work.
3. **Continuous batching.** Use identical synthetic ragged lengths and
   actual arrival offsets, plus bursts and sparse controls. One 16 ms step
   plus either 25% or 100% per extra sequence. No prefill, cancellation,
   lease or restore overhead. At full cost, serial and width four both
   spent 49120 ms busy. Worst per-window p95 to first token: 416 vs 46 ms.
   Rotating one sequence every token gave 32 ms; every 16 tokens gave
   272 ms. Both rotations assume free switching. Worst p95 completion
   was 624 ms in all four. Measure actual switching before buying batching.
4. **Tiered memory.** RAM copy vs write, fsync, reread and verify raw
   or zlib-1 synthetic state (1/8 MiB, noise vs repeated blocks). Both
   orders rotate. No-cache hint where available; not uncached SSD speed.
   Restore time includes equality, RAM copy does not. Files are private
   temporary scratch; no real checkpoint spilled. No scaling to GiB.
5. **Predictive admission.** Logistic model fitted on seeds 1–12;
   choose cutoff on that training set only. Terminal return labels before
   reset, no labels at scoring. Features use observed history only.
   Novelty uses the deepest observed prefix in tokens, not anchor count.
   Identical LRU replacement and warm prefix. Same synthetic generators,
   not independent user populations. Daytime seeds 721–732: learned vs
   repeat 49 wins / 159 ties / 8 losses on uncovered tokens, over 216
   cells. Overnight held-out range 1201–1272; no online retraining.
6. **Speculative decoding.** Toy target with perturbed drafts, exact
   greedy parity over 257 outputs. Charge all drafted and verified
   positions even after disagreement. Sweep widths 2/4/8; agreement
   0/50/90/100%; draft cost .10/.35 and verifier marginal .15/.5/1.
   Ratios are assumed target-step economics, not MTP speed or Qwen parity.

## Acceptance

Six hourly JSON files, then morning.md. Per hour: 144 prefill, 4 pipeline,
140 batch, 8 file, 216 admission and 72 decoding rows. Missing cells,
bad control arithmetic, token or byte mismatch, or a truncated run fail.
The same observation limitations as ../night/trial.md apply. A cleared
deadline is not evidence of answer quality. CPU-only rehearsal uses an
accelerated clock and synthetic timestamps. It is not tonight's result.

The first parallel Node run during Rust compilation failed the old
mixed.test.ts:258 timer test (unknown vs read). The unchanged test and
suite passed serially and on a standalone parallel rerun. No timeout or
assertion was relaxed. No inference, production launch or remote push.

### Launch receipt, not overnight evidence

At 14:12:13 ET (UTC-05:00) on 23 Dec, both detached observers were
waiting at nice 15. Verified the six file pins on the original 27300a1
and twelve on the companion b3f6bfb. Same production epoch and guard.
The companion staged copy completed all 3504 cells in a six-window
fake-clock rehearsal. No nightly cells claimed yet. Report destination
target/plus-1223/run/morning.md, separate from target/night-1223/run/morning.md.
Observe 22:00–04:00 ET (UTC-05:00); companion analyzes at +90 seconds
after each closed hour. STOP in its directory stops further rounds.
Neither observer wakes the host or survives reboot.

Final validation: 109 Node, 38 Python, 131 serve library and 9 example
Rust tests passed; strict ESM type check, rustfmt and codesign passed.
