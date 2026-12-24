# 0.7.0 integration candidate — 24 December 2026

Local merge of the 0.6.2 deployment source c844b81 and v0.7.0
(tag 0461d12, commit 16fb91b). Not a service change. No proxy, draft,
context, sampling, or hardware configuration changes to the running lane.

## What to preserve

- Set **--default-temperature 0** explicitly on the next candidate server
  to match current omitted/null behavior. The upstream CLI now defaults to
  1 on four generation surfaces. Explicit request temperatures still win.
  Keep upstream semantics in the binary; compare sampling separately.
- Preserve native queue ownership: one compact capture on the scored
  reply across yields, not two buffers. Upstream carries #174 and #186.
  Kept upstream validation and context-budget tests, the local zero-room
  assertion, the keep-warm and openings routes alongside new discovery
  endpoints, proxy address reporting, and the local preemption scheduler.
- The prefetch and execution paths now apply the same ring limit before
  splitting at a local anchor. With position 3 and cap 4096 the test
  failed at 4096 instead of 4093; a nearer anchor still wins. Kept the
  relocated streamer field only once. Preserved saturating draft-width
  arithmetic alongside upstream's new CUDA peer type. CUDA is untested.
- New grouped Metal prefill, attention and speculative verification work
  warrants measurement, not an inferred gain on this machine. The three
  recorded graphs in one submission are for DFlash-2, not a full
  Neutrino token. No FV51 reader detected in upstream crates. A merge-tree
  check of the separate Neutrino branch against the tag reported no file
  conflicts. No change made to that branch; not a runtime test.

## Verification

Offline locked Cargo with two build jobs. The portable serve baseline was
140 library + 38 pure. Post-merge results (passes; builds overlap):

| Suite | Passes |
|---|---:|
| serve, no default features, library + pure | 140 + 40 |
| serve, Metal, library + pure | 147 + 42 |
| real Qwen4 vocabulary score round-trip, synthetic logits | 1 |
| model, Metal, excluding Glimmer | 188 |
| model, Metal, Glimmer | 19 |
| CLI library, Metal | 113 |

The first full model run timed out. In addition to the ring assertion,
nine Glimmer tests explicitly failed device initialization when GPU access
was disabled. Reproduced those failures separately. Re-ran the full
library in two disjoint groups, enabling the GPU only for Glimmer. No
failed tests in those groups; ten ignored model tests remain. The CLI
binary test target ran zero tests; the CLI library counts above are separate.
The release build has warnings. Apple signature verification passed and
the release binary printed lunatic-local 0.7.0. SHA-256:
f19a6c933cfed84b062119a9a93163f705f7337c768b7139478af56a4620f378

The independent review reported no regression in the scoring, defaults
and yield interactions it examined; not an exhaustive GPU or CUDA audit.
The merge introduces no whitespace diagnostics beyond the parent diffs.

Next: in an authorized isolated comparison, check the full Qwen4 weights,
262144 context and eight slots; compare cold and warm prefill, short wait
during a long read, score and continuation parity, ordinary decode,
vision, and memory. Validate launcher and rollback pins before any
replacement. No promotion on unit tests alone.

## Superseding deployment record — 24 December 2026

Subsequent explicit authorization: upgrade production, then continue the
separate experiment. Port cd7f7d7, outer launcher c49c515, same release
hash as above. The only launcher behavior changes are the qualified
executable and an explicit --default-temperature 0. Rollback launcher
a1e7bc6 and matching 7ba0084f artifact retained. No proxy enabled.

All times ET (UTC-05:00). Saved openings, checked idle again, drained
and stopped at 16:40:18. Launched at 16:40:24, new epoch 16:40:54.
Four openings and the warm answer passed by 16:41:35. Verified both
scored examples against raw completions, literal continuation, and exact
top-20 on a fully cached repeat. Supervisor restored at 16:41:43;
handback passed at 16:41:44. Verified sole owner, guard, binary hash,
signature, vision enabled, 262144 context, eight slots, streaming of MoE
weights disabled, default temperature zero, gateway health. Swap-outs
unchanged at 30,457,125. Thirteen requests after launch through handback,
12 done and one dropped (client gone). No attribution to the switch.

Two launcher assertions failed against the prior script and passed on
the new one. All 22 production-tree launcher, guard, warm openings and
deployment reporting tests passed. Dry rollback dispatch and supervisory
handback exercised at stop, install, launch and verification failures;
no live rollback needed. This was a monitored production cutover, not
a separate isolated performance A/B. Vision inference, long-context
saturation and comparative speed remain unmeasured on this release.

### First production traffic sample, not a speed comparison

Fixed ten-minute windows around the change on 24 December, ET (UTC-05:00).
Count done events with more than one generated token, positive elapsed
time after the first, and no gone=1. The pooled rate divides the sum
of subsequent tokens by the sum of those per-request seconds; overlapping
requests can contribute time more than once. It is neither machine
throughput nor a hardware benchmark.

| Interval | Eligible | Subsequent tokens / ms | Pooled tok/s | Median tok/s | Median generated | Median uncached prompt |
|---|---:|---:|---:|---:|---:|---:|
| 16:30:18–16:40:18 | 8 | 2257 / 26677 | 84.60 | 82.07 | 379 | 5568 |
| 16:41:44–16:51:44 | 168 | 8430 / 133073 | 63.35 | 88.94 | 38 | 631 |

The populations differ sharply; these numbers cannot establish a gain
or regression. At 16:54:33 the same epoch and supervisor were healthy
and swap-outs unchanged, but host memory pressure was at warning.
Keep the trial workloads out until pressure and traffic allow them.
