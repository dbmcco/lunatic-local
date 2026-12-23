# 22 December 2026 — local 0.6.2 trial stopped for live traffic

All times ET (UTC-05:00). Trial commit 43d9a3d. Not a release.

## Impact and recovery

I took the sole production endpoint offline after an idle check. Idle described
the preceding 15 seconds, not the next several minutes. The isolated test
listener did not serve normal requests. The gateway continued to receive them.

- 17:38:09 release began; 17:38:14 production confirmed stopped.
- 17:39:15–17:43:18 the gateway recorded nine distinct Lunatic requests from
  one session, all HTTP 502 connect-error in 1–2 ms, zero output tokens.
  Other routes continued serving. These are attempts, not nine distinct tasks.
- 17:43:05 I requested a controlled stop. At 17:43:08 the trial exited and
  handback began. The 250k disconnect was operator-induced.
- 17:43:32.177 production started again with the staged tokenizer repair
  (SHA-256 656d7b7a151190dbecc25aef309bbc4dcb4454a259f41e483175b9a14687270d).
  17:44:01 launcher exit 0, expected answer present, four warmups, zero failures.
  17:44:06 supervisor reloaded. 17:44:15 same production start after supervisor
  exit. The controller's end-window result marks the stop, not a failed recovery.
- 17:45:09 a new, tool-free Pi request via lunatic-gw returned exactly Tokyo.
  Gateway journal: HTTP 200, two output tokens, 524 ms. This was an independent
  check, not a replay of any user's turn.
- 17:46:29 second supervisor run exited 0. Same production start, one
  server at 131072 × 8 with vision, one matching guard, test port closed.
  No successful retry from the affected session observed at this check.

No further exclusive run based on observed quiet. Coordinate a real outage
window or use separate hardware. Do not silently move local requests elsewhere.

## Control only

262144 × 8, resident experts, elastic history off, vision enabled. Mixed 120000:
31/31 exact. Fresh, repeat and middle correction: 152910 / 64 / 77913 ms
to first content, 0 / 120000 / 59405 cached (486 short of shared for the edit).
Seven warm controls, seven overlapping probes and seven revisits fully cached.
Overlapping first content median 886 ms, worst 1838 ms; worst gap 137 ms,
worst close 2264 ms. No control disconnect, panic or failed bank save.
Sampled swapouts unchanged, no sampled WindowServer stall.

No 250k answer, mixed 250k or 500k comparison. No change to production limits.
Local evidence: target/bench-1222-1728/{quiet.log,control.jsonl,samples},
aggregate trial server counters and read-only gateway calls journal.

## 18:20 ET (UTC-05:00) — coordinated retry withheld

Production was busy during preflight. At 18:20:19 the in-flight count was
zero, but two more requests arrived at 18:20:58 and 18:21:09. At 18:21:11
one was in flight. By 18:21:20 both had completed (156 → 158 requests,
149 → 151 done, seven drops unchanged). The gateway journal alone would
have missed this: its last completed Lunatic call at the busy check was
18:16:57. No attribution inferred from the difference.

No handover, new trial process or supervisor change. Same production start,
vision and guard, eight histories at 131072. No additional 250k evidence.
A later gap between requests does not extend this maintenance window.

## 18:26 ET (UTC-05:00) — 250k solo completed, exact-answer check failed

The owner opened a new maintenance window. Production drained at 18:28:15;
the isolated 0.6.2 server loaded at 18:28:40 (262144 × 8, vision, resident
experts, elastic history off). All three 250000-token requests completed.

| Case | Cached tokens | First content ms | Total ms | Output tokens | Exact |
| --- | ---: | ---: | ---: | ---: | --- |
| Fresh | 0 | 333293 | 333494 | 13 | No |
| Repeat | 250000 | 18 | 215 | 13 | No |
| Middle correction | 122893 | 184116 | 184296 | 11 | Yes |

The fresh stream survived the previous five-minute failure point. The repeat
restored all tokens; the correction restored 1993 fewer than the shared prefix.
The check compares trimmed text with the expected string. The aggregate record
cannot distinguish a formatting mismatch from an incorrect value. At 18:37:21
the client exited 1 for the two mismatches. No mixed or 500k test ran.

No observed disconnect, panic, bank growth failure, swap growth or display
stall. Minimum sampled system free: 43%. No Lunatic calls were recorded in
the gateway journal between drain and production restart.

Handback began at 18:37:22. Production start 18:37:46.294, launcher exit 0
at 18:38:15 with the expected answer present and four warmups, zero failed.
At 18:40:21 the supervisor had run twice, last exit 0. Same production start,
one guarded 131072 × 8 server with vision, test listener closed. Production
binary SHA-256 remained 656d7b7a151190dbecc25aef309bbc4dcb4454a259f41e483175b9a14687270d.
At 18:40:29 a separate short Pi check via lunatic-gw answered correctly
(HTTP 200, 525 ms). This verifies service recovery, not 250k through Pi.

Evidence: target/maintenance-1222-1826/{resume.log,solo.jsonl,samples},
aggregate server counters and read-only gateway calls journal.

## 20:03 ET (UTC-05:00) — 160k original passed solo and mixed

Trial dc7b306. Drained at 20:04:25. Two fresh 0.6.2 processes, 262144 × 8,
resident experts, elastic off, vision on. Both clients exited 0. Strict
matches: 3/3 solo and 31/31 mixed. All six long replies had three digit
runs, each in the expected position. Both cold reads reported zero cached.
Each edit restored 79885 of 79886 common tokens.

| 160000 input | Cached | Solo first / close ms | Mixed first / close ms |
| --- | ---: | ---: | ---: |
| Fresh | 0 | 224769 / 224941 | 212087 / 212246 |
| Repeat | 160000 | 13 / 186 | 67 / 227 |
| Middle edit | 79885 | 115673 / 115837 | 107838 / 108002 |

All seven short histories had full hits on warm controls, concurrent
probes and revisits. Server timestamps confirm all seven probes arrived
1003–7002 ms after the long request and finished by 8359 ms, before the
reader's first content. Each restored 1736/1736 tokens. Client median /
worst first content was 6 / 7 ms before, 1263 / 2215 ms during and 5 / 6 ms
after. Worst concurrent gap 223 ms, close 2515 ms. One run per condition;
the difference between reader timings is not a speedup claim.

No disconnect, panic, bank growth failure, new swapouts or sampled display
stall. Minimum sampled free 43% solo, 41% mixed. Mixed exited 20:16:26.
This validates this synthetic case directly, not a 160k Pi limit.

Restoration began at 20:16:30. Production start 20:16:56.989, launcher
exit 0 at 20:17:25 with the expected answer and four successful warmups.
The supervisor was reloaded at 20:17:30. By 20:20:10 it had run twice,
last exit 0. Same production start, one guarded 131072 × 8 server with
vision on 8099, test port 18099 closed. Unchanged production SHA-256:
656d7b7a151190dbecc25aef309bbc4dcb4454a259f41e483175b9a14687270d.

The gateway recorded no Lunatic requests during the outage. At 20:20:16
one short Pi check via lunatic-gw returned the exact answer (HTTP 200,
536 ms). No change to the production context limit.

Evidence: target/maintenance-1222-2003/{rung.log,solo.jsonl,mixed.jsonl,samples},
aggregate server timing counters and the read-only gateway calls journal.

## 21:16 ET (UTC-05:00) — 200k original passed solo and mixed

Trial d1db41f. Production drained at 21:17:56. Two fresh 0.6.2 processes,
262144 × 8, resident experts, elastic off, vision on. Both clients passed.
Strict matches: 3/3 solo, 31/31 mixed. All six reader replies had exactly
three digit runs with all three positions correct. Both edits restored
98317 of 99896 shared tokens, leaving 1579 shared tokens to read again.

| 200000 input | Cached | Solo first / close ms | Mixed first / close ms |
| --- | ---: | ---: | ---: |
| Fresh | 0 | 281249 / 281415 | 269166 / 269330 |
| Repeat | 200000 | 15 / 175 | 108 / 282 |
| Middle edit | 98317 | 141834 / 141997 | 140333 / 140497 |

All seven warm controls, concurrent probes and revisits had full cache hits.
Server events place all seven probes 1001–7002 ms after the cold request.
Each restored 1736/1736 tokens and all finished by 8121 ms, before the
long answer started. Client median / worst first content: 5 / 6 ms before,
1115 / 2068 ms during and 6 / 8 ms after. Worst concurrent gap 216 ms,
close 2359 ms. One run per condition, with probes early in the read.

No recorded disconnect, panic, bank growth failure, new swapout or sampled
display stall. Minimum sampled free 41% in both runs. Peak sampled RSS
30.28 / 30.29 GiB (not a GPU allocation measurement).

Mixed server exited 21:32:52. Handback began 21:32:56. Production start
21:33:20.107, launcher exit 0 at 21:33:47 with the expected answer and
four successful warmups. Supervisor reloaded at 21:33:52; by 21:37:12
two runs, last exit 0. Same start, one guarded 131072 × 8 server with
vision on 8099, 18099 closed. Unchanged production SHA-256:
656d7b7a151190dbecc25aef309bbc4dcb4454a259f41e483175b9a14687270d.

No Lunatic calls in the gateway journal during the outage. The one short
Pi check via lunatic-gw at 21:37:18 was exact (HTTP 200, 545 ms). This
verifies recovery only. The 200k result is direct, not a new Pi limit.

Evidence: target/maintenance-1222-2116/{rung.log,solo.jsonl,mixed.jsonl,samples},
aggregate server timing counters and the read-only gateway calls journal.

## 22:00 ET (UTC-05:00) — 225k held before launch

The 200k handback held: same production start, supervisor exit 0 after
14 runs, one guarded server, vision on, test listener closed. After a
burst of eight direct arrivals in two minutes the lane drained. At 22:02:01
the preflight saw zero unmatched requests and 95 seconds without log
activity. The final pre-launch idle check then refused with inflight.
At 22:02:19 two more requests had arrived and one was still active. No
controller PID, taken marker, supervisor change, outage or 225k inference.
Do not reuse target/maintenance-1222-2200. The gateway journal alone did
not show this demand. Next capacity test remains 225k original in a new
window; use this one for offline changed-answer latency work.

### 22:06 ET (UTC-05:00) — offline follow-up evidence, not hardware inference

At 200k, the normal middle rewrite shares 99896 input tokens and restored
98317 in the prior run. The synthetic three-message follow-up instead
renders to 200069 tokens with all 200000 original input tokens in common,
in both directions. Only 69 new input tokens **if** the full common prefix
is restored. This is an opportunity to measure, not a cache or speed claim.
The earlier answer and recent correction make the question different.

The CPU renderer used the actual vocabulary and HTTP message rules. A
network-disabled mock through Tessera compared cold and warm final request
bodies: identical 267264 bytes within each direction. Response counts and
cache hits in that mock were simulated. Standard 225k preparation still
gave positions 11264 / 112387 / 213495 and shared 112391. No new GPU run.
53 Node tests and 4 Rust example tests passed (including the two real
vocabulary checks); TypeScript and rustfmt checks passed. See ladder.md
for modes. Next offline work: independently check the control and assess
the prefill chunk/anchor interaction. Next capacity case is still 225k.

## 22:50 ET (UTC-05:00) — append control, CPU only

The two 200k directions each produced a byte-identical final POST within
the cold/warm pair (267264 bytes, matching SHA-256). The rendered input
has 200069 tokens; the first prompt ends at 200000 and the canonical
assistant text at 200011. A hit at 200011 would give offsets +11 and 0,
not a pass for the exact prompt boundary. See ladder.md. The network was
disabled in the mock; neither GPU reuse nor latency has been measured.
At 225k, prepare-append gave 225069 / 225000 / 225011; ordinary prepare
still shared 112391 tokens across the middle edit.

Red: two Node cases and the real-vocabulary assistant boundary check.
Green: 53 Node tests (node --test scripts/lane-checks/*.test.ts), four
Rust tests (serve --no-default-features --example context_register with
QWEN_TEST_GGUF and --include-ignored), example build, tsc, rustfmt and
provisional card check. No model or production changes. At 22:59 ET
(UTC-05:00), the same guarded 131072 × 8 process was healthy with vision;
18099 closed. Traffic was still arriving. Next capacity case: 225k
original only in a fresh quiet window.

### Controlled latency comparison to try separately

Serve --chunk reaches Qwen4 (cli/src/main.rs:481,537; serve/src/lib.rs:1769).
In model/src/qwen4_prefill.rs:14–30,218–225,861–875 the explicit override
precedes QWEN4_PF_CHUNK / LUNATIC_PREFILL_CHUNK and is capped by n_cap.
Check QWEN4_PF_NCAP (default 2048); the wave32 cap of 512 excludes macOS
(kernels/src/qwen4.rs:332). Compare explicit 2048 vs 1024 on identical
mixed inputs, fixing QWEN4_ANCHOR_STRIDE=2048 (otherwise follows chunk)
and QWEN4_ANCHORS_PER_SLOT=16. Record actual restored lengths, exactness,
cold input rate, short-request first token and gaps. Shorter chunks offer
more chances to yield, not guaranteed shorter waits: middle chunk ends,
available banks, pins and queued work matter, and saving can fail
(model/src/qwen4_gpu.rs:5750–5817,5933–5986,6116–6130). Do not assume
identical anchor positions, numerical parity or throughput.

## 23:40 ET (UTC-05:00) — live demand; CPU-only comparison

No outage or 225k inference. Same guarded production start, vision on,
supervisor 64 runs / last exit 0, no competing operator or test listener.
At 23:40:47 ET (UTC-05:00), 52 direct arrivals in the prior hour occupied
11 of 12 five-minute bins; 18 in 20 minutes. No corresponding Lunatic
rows in the gateway journal for that hour. An established connection and
zero in flight were not a quiet window. At 23:43:51 and 23:46:26 ET
(UTC-05:00) one was in flight. Next capacity case stays 225k original.

### Fixed stride does not guarantee matched edit work

Offline diagnostic on d541ab5: real GGUF vocabulary and metadata, HTTP
renderer, seven synthetic short prompts, serve::qwen4_anchor_plan (non-plain),
source split_chunk and safe_idx_ring_chunk. Simulated uninterrupted spans,
not GPU dispatch or checkpoint retention. At 120/160/200/225/250k the
2048 and 1024 caps with stride 2048 give the same candidate positions
without interruption. The nearest candidate before each edit agrees with
all four prior measured hits (59405, 79885, 98317, untested, 122893).
The 225k candidate is 110605 of 112391 shared, not a measured hit.

Both prior mixed 160k and 200k server logs show three yields: 2061, 4109,
6157. At resume, last_periodic_pos starts at the restored cursor
(qwen4_gpu.rs:5755,5948–5960; serve/src/lib.rs:4680–4702). For each size
we simulated six possible last resumes at 13 + k × 1024, k=1..6. An odd
k shifts the subsequent periodic grid by 1024 even with stride fixed.
At 160k this moves the pre-edit candidate from 79885 to 78861 (1025 shared
tokens to reread instead of 1); at 200k from 98317 to 99341 (555 vs 1579).
Actual yield timing, thinning and restoration remain unknown.

Prefer 160k mixed for a separate 2048 vs 1024 comparison. Both caps
leave a 238-row tile before the five-token tail. At 200k this changes
from 1326 to 302, crossing the 512-row reduction threshold. Even at 160k
the first eligible sparse tile starts at 13 vs 1037 (end > 2050;
qwen4_prefill.rs:1022,1268,1280). No parity assumption. Record yield
positions and actual hits; compare concurrent waits and cold throughput
separately from edit time. Existing segmented scoring shares one prefix
and treats suffix KV as scratch (qwen4_gpu.rs:6365–6389,6597–6610);
it cannot simply carry seven independent live decodes.

### Input checks

At all five sizes, both renderings differ in exactly three consecutive
tokens inside the middle fact. At 250k no target line crosses either
cold grid; at 160k the middle line crosses both and recall passed. This
does not explain the 250k miss. Keep the strict digit diagnostics.

The initial append analysis failed its no-structural-hint assumption.
Both 200k directions mark 200013 after the assistant message delimiters
(qwen4_chat.rs:632–634,709–713). That incoming hint differs from text end
200011 and prompt end 200000. It does not prove any prior checkpoint.
For an exact 200000 restore, the 69 new tokens would divide into 13, 51
and a five-token scalar tail; the cold transcript instead reaches 200013
from 199995 in 18. Match bodies, not assumptions about identical math.

Local evidence: target/offline-1222-2340/{phase.rs,phase-evidence,model.log,
serve.log}; prior mixed.server counters in maintenance-1222-{2003,2116}.
All 30 modeled resumption cases checked; 3 model and 6 serve CPU tests
passed (chunk splits, ring, MoE tiles, plain and interactive anchor plans).
No measured speedup or new model answers.

## 00:35 ET (UTC-05:00), 23 Dec — the short readers waited to start

CPU only. No launch, interruption or handback. Production unchanged at
131072 × 8 with vision, same start, guard and binary; supervisor 93 runs,
last exit 0, no test listener. Active demand: at 00:40:03 ET (UTC-05:00)
the preceding seven minutes had 35 direct arrivals, 12 dropped before
running and 23 done lines (five marked gone). No inference about why.
Do not interrupt returning traffic on the strength of an idle snapshot.

### Measured queue delay, not an assumption about memory bandwidth

Matched all 14 synthetic concurrent full hits to their server events in
the 160k and 200k mixed trials, including out-of-order completions. For
these short answers wall_ms minus total_ms estimates time before the
first run. A sliced answer's total starts at its first segment and includes
subsequent pauses. Run to first generated token was 0–1 ms. Adding wait
plus first_ms matched client first content to within 8 ms on every probe.

| Long read | Pre-run median / max ms | Sum before group started / sum pre-run ms |
| --- | ---: | ---: |
| 160k | 1257 / 2209 | 8785 / 9039 |
| 200k | 1111 / 2062 | 7739 / 7988 |

17.027 of 17.104 summed client seconds were spent before running. Of
that wait, 97.0% preceded even the first short start in each group of
2, 3 and 2 after the three yields. Estimate group opening by earliest
done timestamp minus total_ms; enqueue by done minus wall_ms. These
are summed waits, not elapsed GPU time. Intervals from long arrival or
previous group finish to next opening: 2494/2467/2498 and 2411/2407/2433
ms. They include overhead and are not isolated Metal kernel timings.

For the long reads first_ms restarts after prefill requeue, unlike the
client clock. The final segments excluded 8306 / 8063 ms of wall time.
Use the client's full first-content clock, not that server field, for
matched throughput (serve/src/lib.rs:3490,4601,4670–4703,4727,4749–4753).

### What a smaller chunk can and cannot buy

The 1024 cap adds a possible yield inside each 2048 interval. Holding
observed arrivals and interval ends fixed, only 3/7 short requests per
run were enqueued by each respective midpoint. At 40% and 60%, counts
were 2 and 5 at 160k, 2 and 4 at 200k. This sensitivity check is not a
latency prediction. Earlier saves and service move later boundaries.
The work-margin test had ample room even charging all 1736 tokens plus
1024; an actual yield still needs a probe, banks and an acknowledged
save (qwen4_gpu.rs:5962–5983,6116–6150). Prefer the matched 160k mixed
test over changing restore code. Keep the fixed stride and check actual
resume phase as above; compare throughput, strict replies and edit hits.
The trials sampled only early traffic, not a short call deep into a read.

### Restore cost model, checked against the GGUF and copy path

Q8, FP16 recurrent state, inline MTP, exact residual and MTP restored:
34,778,112 bytes of fixed copy payload. Switching back when live KV no
longer matches adds 11 × (1088 × n + 256 × floor(n/4)) bytes. Total
54.15 MiB at 1736, 1.921 GiB at 160k, 2.393 GiB at 200k. Matching live
KV skips the attention copy. These are conditional payloads, not measured
bandwidth or an assertion about which checkpoints were present. See
model/src/qwen4_gpu.rs:2339–2370,4133–4178,5148–5204; vk/src/metal.rs:1104
and vk/objc/metal_rt.mm:1192,1369–1405. The 200k client repeat took
15 ms solo and 108 ms following seven revisits; subtracting them does
not isolate the copy. The 141834 ms solo edit still read 101683 tokens.

Unit correction to inner main 6945c04 §41 (not edited): 850 tokens/s
means 1.176 **seconds** per thousand, not milliseconds. Across the five
160/200/250k cold runs here the client took 1.326–1.406 s per thousand
including contention where present. Neither a timeout nor a memory limit
explains the completed 250k strict mismatch on this evidence. A longer
deadline alone cannot repair a wrong answer. Next capacity case: 225k
original only in a safe window.

Evidence: target/offline-1223-0035/{sensitivity.py,sensitivity,traffic.rs,
bytes} against target/maintenance-1222-{2003,2116}/mixed.{server,jsonl}
and solo client rows including 1826. Checked 11 payload sizes. CPU tests:
54 portable serve, 1 Metal-feature queue test (no device), 23 model,
13 Node context. No new inference, GPU timings or measured speedup.

## 01:30 ET (UTC-05:00), 23 Dec — measured CPU win too small to ship

No exclusive run. At 01:30:12 ET (UTC-05:00) the current log had 357
requests, 299 done and 57 dropped: one unaccounted for despite inflight
reporting zero. At 01:30:28 the preceding hour had 175 direct arrivals,
traffic in every five-minute bin, 47 drop events and 128 done lines.
No corresponding Lunatic rows in the gateway journal. At 01:34:47 the
same production start was healthy with vision and guard, supervisor 121
runs / last exit 0, test listener closed. No takeover or deployment.

### Is the host scanning redundant checkpoints on a long restore?

Yes in a controlled layout, but do not confuse this with the queue delay.
Qwen4 chooses the restore **before** calling build_simple_report; the
scheduler's length-only lookup skips that report (qwen4_gpu.rs:4995–5005,
5130–5145; prefix-cache/src/lib.rs:305–357). Benchmarked just that CPU
report against two isolated alternatives, not a server or cache policy:

1. Compare exact blocks of 64 token IDs, then find the first difference
   within a differing block and handle the tail normally.
2. After a nonempty candidate, skip comparisons whose maximum possible
   match (shorter input length) cannot strictly beat the current best.
   Ties keep the first entry. Do not stop at restored length: a later
   entry can explain a longer overlap. That negative control failed.

Same binary per comparison, rustc opt-level 3, alternating order, two
warmup pairs then 22 timed pairs of batches per direction. Real vocabulary,
synthetic 200k original/revised and 200069 append, seven 1736-token short
histories. Modeled 8 banks plus 7 short and 16 deep checkpoint entries,
not a captured GPU layout. Median microseconds per report in original
order, current / combined; parentheses show reverse:

| Case | Current | Both changes |
| --- | ---: | ---: |
| Repeat | 559.179 (578.883) | 19.267 (19.504) |
| Append | 562.387 (560.062) | 19.375 (19.604) |
| Middle edit | 401.362 (405.421) | 86.317 (87.733) |
| Short hit | 1.317 (1.342) | 0.244 (0.232) |
| Cold, only seven short entries | 0.078 (0.077) | 0.109 (0.108) |

On append the block comparison alone was about 3× and the length bound
alone about 9× faster in this layout. Combined saved ~0.54 ms; on an
exact repeat without checkpoint entries it saved only ~0.04 ms. All
22 combined pairs won in each direction for the long hits, all 22 lost
on cold divergence. No end-to-end gain measured. Leave the shared library
alone; this cannot explain seconds of waiting. Next engineering comparison
is still the matched 160k prefill test if demand genuinely clears.

Scratch only: target/offline-1223-0130/{compile.py,arms.py,check.rs,
coverage.rs,candidate.rs,measure.rs,prune,measure,bound-results,both-results}.
Compared all report fields, not just lengths: 106632 boundary/flag and
357504 ordered comparisons passed for the combined candidate; 34 stock
prefix-cache unit tests passed. No model inference, no server code change.

## 02:25 ET (UTC-05:00), 23 Dec — seven-history scheduling sensitivity

No exclusive window. One request in flight at 02:25:13, confirmed by
414 arrivals less 353 done and 60 dropped. At 02:25:23 ET (UTC-05:00)
14 arrivals in ten minutes, three in two minutes. No takeover or test
listener. Production retained its original start, guard, vision and hash;
supervisor 148 runs, last exit 0 at the 02:29:22 check. Rechecked both
160k and 200k: 34/34 exact each, two uncached starts and seven overlapping
full hits each. Highest confirmed remains 200k. No new GPU evidence.

### Shorter prefill intervals: test the trade, do not change the default

Offline only. Used the three historical mixed trials, observed enqueue
times, and the measured gaps between short groups, including the initial
gap from the long arrival. Used the real slice.rs pick_classed and
Waiter::needs_turn with all seven warm, one cold reader and decode slice
16. Modeled each 11-token short answer with 160k first-group service
times: 50 ms to hand off after four tokens, 115 ms uninterrupted, 87 ms
for a resumed tail. Interpolated within segments. Assumes successful
parking, no cancellations and no new inputs beyond those seven. This
models queue timing, not the whole dispatcher, Metal or recall.

Control checks: same groups and slice counts, maximum start and finish
errors below 50 ms against the original server events. At 160k errors
were 3/7 ms; at 200k 15/23 ms. **120k failed** (66/216 ms), excluded.
The first extraction counted slice lines rather than cuts; three lines at
120k represented four cuts. Corrected that and accounted for pending stop
discovery after a last visible token. Even fitting service times separately
from each first group missed 120k (69/70 ms). No claim of general fit.

Split each measured 2048 interval in two and let intervening short work
move subsequent openings. With equal time per token and no extra overhead,
modeled worst pre-run wait fell from 2209 to 1165 ms at 160k and from
2065 to 1157 ms at 200k. Six rather than three prefill handoffs; **three
and four individual callers respectively waited longer**. These are
counterfactuals, not measured improvements.

Shifted all seven arrivals together from −500 to +500 ms by 50 ms at
three assumed interval cost / extra midpoint handoff cost pairs: unchanged
/ 0 ms, +10% / 25 ms and +20% / 50 ms. In all 63 scenarios at each size,
peak and summed waits fell; in none did every caller do as well. This is
one early arrival pattern, not independent samples or a probability.

At the unshifted equal-rate assumption, summed waits fell by 4835 and
3519.5 ms. If all eight first responses count equally and other costs
stay fixed, slowing the long reader by just 2.28% of 212087 ms or 1.31%
of 269166 ms respectively consumes the entire gain. Compare each caller,
long first content, edit hits and actual yield positions on hardware
before choosing. Keep 160k matched mixed as the first engineering test;
225k original remains the capacity step. Neither warrants interrupting
current demand.

Evidence: target/offline-1223-0225/{extract-cuts.py,cuts,constant.rs,
per-run.rs,sweep.rs,scenarios,serve.log}; inputs bench-1222-1728/control
and maintenance-1222-{2003,2116}/mixed under target. 56 CPU queue/slice
tests passed with Metal features compiled. No engine or scheduler edits.

## 03:15 ET (UTC-05:00), 23 Dec — experiments closed for the night

No final launch. At 03:15:15 ET (UTC-05:00) production was healthy,
unchanged since 21:33:20.107 ET (UTC-05:00), guarded with vision on
8099 at 131072 × 8. Supervisor 171 runs / last exit 0. Test port closed,
no active operator, no pending handback. A direct request arrived 12
seconds before the check. Leave production up through the morning.

**Why not wait for 90 quiet seconds?** From 22:00 ET on the 22nd to
03:15:15 ET on the 23rd (UTC-05:00) there were 394 arrivals and 73
intervals with zero outstanding log events for at least 90 seconds.
Only three then had another 674.91 seconds, twice the measured 160k
mixed client span. They would have left 97, 21 and 3 seconds for both
model loads, transitions, recovery and any slowdown. None had room for
even the two 200k client spans (850.32 seconds) after the 90 seconds.
This is retrospective demand, not a probability or a claim of future
availability. Depth from the current banner reconciled at the cutoff:
443 requests, 383 done lines, 60 drops; done is not a success count.

Final cross-check of saved timings and strict results: 120k mixed 31/31;
160k and 200k each 3/3 solo and 31/31 mixed. At 200k the seven concurrent
full hits finished within 8.121 s of the long arrival. The 250k solo
read and repeat failed exact matching despite complete transport; only
the edit passed. No digit breakdown for that run, no mixed 250k, no
225k inference and no 500k claim. No measured GPU gain from the follow-up
or chunk hypotheses. The scheduling model missed the 120k timing control;
the CPU reporting improvement was sub-millisecond and regressed short
prefix divergence. No serving code or settings promoted.

Next: arrange a genuinely quiet interval before testing 225k original
or the paired 160k mixed chunk comparison. No additional starts tonight.
Audit and report only. Evidence: target/offline-1223-0315/{activity,
exposure,results} and matching .py extractors; aggregates reproduced.
53 Node and four real-vocabulary-enabled Rust fixture suite tests passed
(57 reruns, not new cases); TypeScript, rustfmt and provisional card
checks passed. Trial release digest unchanged. All evidence retained.

## 04:15 ET (UTC-05:00), 23 Dec — recovery and ledger audit only

No recovery needed. At 04:15:15 ET (UTC-05:00) the production process
still had the recorded 21:33:20.107 start and SHA-256, one guard, vision,
131072 × 8 on 8099. Gateway health OK, 18099 closed, supervisor 201 runs
and last exit 0. No active controller or abandoned test process found.
No new inference, timing trials or retries.

Saved client rows agree with the ledger: 120k mixed control passed;
160k and 200k passed solo and mixed, including every full short hit.
The 120k scheduling simulation failed, not the hardware control. No
225k launch evidence. Completed 250k solo failed fresh and repeat but
passed the edit. The journal confirms nine earlier 502s in the 17:39
incident and a separate 200 at 21:37:18 ET (UTC-05:00), 545 ms, after
the last handback. That recovery check was not a long-context Pi run.

Reviewed d1db41f..9035116: nine local commits, scoped to the fixture,
trial client, tests and evidence. No engine or server-source changes
in this range. Cross-process append digest comparison remains an operator
check. Only the morning draft and report remain scheduled.

## 23 Dec 2026, 08:29–08:42 ET (UTC-05:00) — 200k cutover qualification, offline only

Candidate 84d3d5f, release SHA-256
bde10c9cd32426f177465ba925d740e279a596580f4e15ced2478d40b3ba3653.
Private evidence: target/qualify-1223-0829. No change to production,
the launcher, clients, supervisor or other workloads.

- 462 Rust passes across configurations, not unique tests: 55 library,
  4 real-tokenizer register, 131 portable serve, 138 Metal-feature serve
  (one unrelated translation fixture ignored), 38 pure (two live cases
  excluded), 24 policy, 38 CLI library and 34 model CPU. The CLI binary
  budget filter ran zero; the two budget tests passed under --lib and
  are included in the 38, not added again. 53 Node passed. Type check,
  example formatting and dual-backend serve check passed. Metal workspace
  --no-run built 140 test executables; this is not a workspace pass.
- Fresh offline renders in both directions: 200000 wrapped, positions
  10004/99892/189765, 99896 shared. Append 200069, 200000 shared,
  assistant boundary 200011. In each direction cold and warm final POST
  digests matched (267264 bytes, mocked transport). No GPU reuse measured.
- Listed 2 HTTP, 1 ordinary verification, 9 exact-policy including
  full-bank pressure, 1 Flint isolation case. No execution credit.
  Rechecked the old mixed validator against Dec 21 evidence only, including
  the original wording miss (12/13). Prepared the sibling probe with only
  the expected context changed to 262144. Offline check passed.

**Window held back.** At 08:41:07 ET (UTC-05:00) the preceding hour had
112 arrivals, longest arrival-free interval 136.09 s including edges.
Established sockets included direct memory and Tessera clients as well
as the gateway. Connections are not a count of requests. No verified
common pause. The last solo + mixed window alone took 15 min 56 s from
drain through supervisor handback. An idle snapshot cannot reserve it.
Both Pi routes still advertise 131.1K. No tested long Pi path.

Next exclusive run: preserve fixed 0.6.1 and 131072 launcher for rollback.
Drain direct and gateway traffic together, check ownership, guard,
swap and display health. Run native cases serially. Compare standalone,
short, mixed chat/edit/reader and sibling cancellation; check decisions,
vision and writer progress. Use fresh 262144 x 8 processes, resident
experts, elastic off, for 200k solo, seven-history mixed and matched
append-cold/append. Require exact answers, usage and confirmed overlap;
compare final POST digests and actual cache counts. Keep the route test
separate: confirm framing, output reserve, actual deadline, no truncation
or fallback and end-to-end Pi completion before raising either limit.
Abort on live impact or a failed gate. Restore and verify service,
supervision and a real routed reply. No automatic promotion.

## 23 Dec 2026, 10:00 ET (UTC-05:00) — 200k battery stopped before long cases

**Hold at 131072.** One approved attempt, 4ff0ceb (candidate bde10c9c…).
Private evidence: target/maintenance-1223-1000. All times ET (UTC-05:00).
Original 0.6.1 intact, production settings unchanged. No second take.

- At 10:00:58, 1250 arrivals = 1123 done + 126 dropped + 1 served since
  the banner. Zero outstanding, one known gateway socket pair. Verified
  seal 7fe0bb2a…, original epoch, guard, sole server and recovery tests.
  Operator started 10:01:05, confirmed drain 10:01:08, released 10:01:13.
- Native: HTTP 2, ordinary 1, exact 9, Flint 1 passed serially. HTTP
  activity and 1/9/1 fixture witnesses. At 262144 × 8, resident, elastic
  off, vision loaded: control and plain 13/13 each, short 12/12 plus four
  primes each, historical digests matched. This is the plain edit, not a
  rerun of the prior wording miss. Cancellation: one intentional drop,
  three completions, sibling save and survivor restore at 4109. Writer
  2/2: short finished at +461 ms, writer continued to +7177 ms (479 tokens).
  259 server samples: min free 42%, swap used 4850.62 MiB and swapouts
  unchanged, no sampled display stall. No trial server panic or gone=1.
- 10:06:31 smoke exited 1 on the single-option case. First three answer
  checks passed (choice, typed predicate, multi); four served ok=1,
  gone=0, prompt counts 109/97/204/0. No completed client usage file.
  crates/serve/src/decisions.rs:1628–1634,1738–1740,1888–1895,1957–1982
  resolves one option without scoring. smoke.mjs:33 requires input > 0.
  Tessera masks provider exceptions as provider_failed. Offline only,
  changing the fourth mock input count 1 → 0 reproduced the exact failure
  with a correct answer. The live fourth answer was not persisted. This
  points to my test assertion, not evidence of a wrong model answer.
- Not run: blue image, 200000 solo, mixed with seven histories, append
  cold and warm, long isolated Pi. No long gateway evidence. No retuning.
  Next: test exact zero usage for the sole-option shortcut with answer
  and server accounting intact; require positive input on scored cases.
  A new exclusive window is required to rerun the battery.
- Recovery started 10:06:31. Fixed 0.6.1 (656d7b7a…) started 10:06:56.452,
  answer and four warm-ups verified 10:07:31. Supervised by 10:07:36;
  trial worker failure reported after handback. Original 131072 × 8,
  vision, one guard and server, trial port closed, trial group gone.
  Short routed Pi probe at 10:07:53 matched exactly, HTTP 200, two tokens,
  548 ms, no fallback. Same epoch after supervisor run 2, exit 0, checked
  10:09:43. This verifies the short route only.
- Impact: no Lunatic gateway rows from drain through supervised return.
  Direct refusals while down may be invisible. From original restart to
  10:09:34, 14 arrivals including checks, 13 done (three gone=1 with zero
  generated), one dropped. Cannot attribute these to the outage from this
  evidence. Only the short probe appeared in the gateway over that period.

## 23 Dec 2026, 10:31 ET (UTC-05:00) — renewed attempt stopped for live impact

**Hold 131072.** After renewed approval at 10:27, used a fresh operator
and independent sidecar in target/maintenance-1223-1031 at 9d26eda.
Same candidate, rollback dependencies and absolute 10:50 cutoff. Scope:
continue from smoke, not repeat earlier passed groups. The remaining
time did not guarantee the full battery. No other callers were paused.

The private smoke fixture reproduced the old failure, then passed the
five synthetic answers including the one-option shortcut, ten rejection
paths and a separate nonzero shortcut cache rejection. It now requires
zero input and output for that case, zero cache when reported, the same
exact winner, and positive input for scored cases. See http.rs:4799–4805.
26 operator tests passed. This is offline evidence only.

All times ET (UTC-05:00). Drain at 10:31:07, released at 10:31:12. The
test server was starting when two live gateway calls failed at 10:31:18
and 10:31:20 (HTTP 502, connect-error, 1 ms each, no output). Direct
refusals are not visible in this journal. The operator stopped for
gateway impact. No trial request, no completed live smoke, no new 200k
solo, mixed, append or Pi measurement. No inference about model quality.

Return started 10:31:28; original 0.6.1 started 10:32:02.167, answer and
four warm-ups verified 10:32:41, supervisor restored 10:32:47. One
precheck at 10:32:57 found traffic and sent nothing. After drain, the
only short Pi probe matched exactly at 10:33:15 (HTTP 200, no fallback,
two tokens, 532 ms). No further attempt. A safe repeat needs a confirmed
pause covering gateway and direct callers or separate hardware.

At 10:34:45 the second supervisor run had exited 0, same start, one
original 131072 × 8 server and guard, vision enabled, test listener and
trial group gone. Through that check: 13 requests since restart including
checks, 13 done, one marked gone=1; cause unknown. Do not repeat the
post check or start another operator from either directory.

## 23 Dec 2026, 11:10–12:00 ET (UTC-05:00) — 200k continuation

**Hold 131072.** All 38 direct context answers were exact. The warm
follow-up reported 200011 cached, not the predeclared 200000. The last
case therefore exited 3 (incomplete), not 1 (wrong answer). Long Pi was
not run. No promotion or second attempt. All times ET (UTC-05:00).

One approved continuation at f28c40a; private target/maintenance-1223-1110.
Same candidate bde10c9c…, separate sidecar, 262144 × 8, vision, resident,
elastic off. Fresh processes per case. Earlier native and regression
groups not repeated. The new operator records but does not stop on
zero-output connection refusals for the intentionally offline model.
29 operator and 53 client tests passed. Controller started 11:10:53 with
one outstanding, waited for drain at 11:11:02, released 11:11:07.

- Smoke 5/5 live: choice, typed, multi, singleton and blue image.
  The singleton returned the correct choice with zero input/output/cache.
- Solo 3/3, mixed 31/31; first content/close ms below, client clock.
  All six reader replies matched all three digit positions. Middle edit
  restored 98317 of 99896 shared tokens in both (1579 short).

| Reader | Cold | Repeat | Middle edit |
| --- | ---: | ---: | ---: |
| Solo | 267830/268000 | 17/184 | 142536/142706 |
| Mixed | 261203/261371 | 89/250 | 134932/135092 |
| Cached tokens, both | 0 | 200000 | 98317 |

Seven distinct 1736-token histories had full hits before/during/after.
All seven arrived +1000–7000 ms and completed by +7877 ms within cold
prefill. Median/worst first ms before 6/8, during 902/1851, after 5/5;
worst concurrent gap 246, close 2209. Early overlap only.

Append cold 1/1, warm sequence 3/3 exact, with matched server usage
and identical final POST hashes. Final 200069-token transcript: cold
first/close 260320/260500 ms, cached 0. Warm sequence first/close
265519/265709, 16/181, 356/530 ms; cached 0/200000/200011. Only 58
tokens remained on the final request. All four replies matched three
digit positions. This uses a canonical prior answer, not a live replay.

scripts/lane-checks/context.ts:166–176 requires the original prompt
boundary. context.test.ts:169–176 explicitly rejects the assistant-end
case. The extra 11 coincide with the rendered canonical assistant tokens
(crates/serve/examples/context_register.rs:118–132) and repeat output
length. Count alone cannot identify the checkpoint. Offline replay of
the frozen validator reproduced both results; changing only the count to
200000 in memory flips complete (append-analysis.log). Do not rescore.
Next: distinguish verified assistant-prefix reuse from prompt-only reuse
with direct checkpoint evidence; finish the isolated long Pi comparison
before changing either installed limit. No 200k gateway evidence.

Across 1161 server samples, minimum free 34%, peak process RSS 31.20 GiB
(not GPU allocation), swap used and swapouts unchanged, no sampled display
stall. No trial panic, disconnected request or generation error observed.
At 11:34:49 append exited 3. Handback began 11:34:50, fixed 0.6.1 started
11:35:14.175; answer and four warm-ups verified 11:35:42, supervised
11:35:48. Original hash, vision, eight slots, guard, 131072 context,
closed trial port and worker exit verified. Same start after supervisor
run 3, exit 0. Short Pi exact at 11:39:37, HTTP 200, 524 ms, no fallback.
No Lunatic gateway rows from controller start through supervised return;
direct refusals can be invisible. Restart to 11:40:00: 13 requests, 13
done including two gone=1, cause unknown.

## 23 Dec 2026, 11:46 ET (UTC-05:00) — isolated Pi and exact turn-end restore

**Both checks passed on the candidate. No cutover.** This was the
11:42 request for two final checks, inside the approved window ending
at noon. Private target/maintenance-1223-1146, b15c95b, same candidate
bde10c9c…, 262144 × 8, resident experts, vision, trial tracing enabled.
Fresh private sidecar and operator. 29 operator checks plus mock follow-up
positive/negative and wrong-restore rejection. One isolated process,
two requests. All times ET (UTC-05:00).

- At 11:46:07 one active request; drained 11:46:29. Test ready 11:46:56.
  Pi 1.11.0 in the isolated direct profile sent the full synthetic
  fixture plus framing. Server and client agreed on 200103 input,
  zero restored, 11 generated. Exact answer, normal stop, 267.863 s CLI
  elapsed. Server first 266898 ms, wall 267088 ms. No tools, retries,
  compaction, gateway or fallback. This is not a production route SLA.
- A separate Tessera client reconstructed the synthetic template with
  the canonical prior answer, appended a correction and requested a
  nonstreaming response from that same instance. Exact corrected answer.
  Input 200158, output 11, server first 358 ms, wall 552 ms. Not a
  second Pi turn or a real coding session.
- The trace records restore 0 then 200114. Both prefix hit and longest
  common prefix HTTP headers, usage and server done agree on 200114.
  That is 200103 input + 11 answer tokens; 44 new tokens. The second
  request restored through the answer, not just the original prompt.
  There was no intervening request. This independently explains the
  earlier +11 without changing the original incomplete score.
  See crates/model/src/qwen4_gpu.rs:5021–5026 (actual restore),
  5060 (token equality), 5148ff (state), 6271/7047/7160/7910 (turn-end
  saves) and crates/serve/src/http.rs:43–45 (headers). The trace does
  not identify a particular internal branch or anchor label.
- 248 samples, minimum free 35%, peak server RSS 30.06 GiB, no swap
  growth, display stall or trial error observed. Trial ended 11:51:27.
  Five Lunatic gateway requests from one session failed with 502
  connect-error, zero output, 11:51:00–11:51:30. The same session had
  a 200 at 11:52:36, not proof each request was retried. Direct refusals
  may be invisible. Two post-restart done events had gone=1 by 11:53:40;
  cause unknown.
- Fixed 0.6.1 started 11:51:53.336. Answer and four warm-ups verified
  11:52:56; supervisor restored 11:53:02. Short routed Pi answer exact
  at 11:53:22 (HTTP 200, 534 ms, no fallback). Both installed Pi routes
  still advertise 131.1K. Long shared-gateway completion remains untested;
  the measured 268 s cold wait matters for caller deadlines.
  At 11:55:00, same start after supervisor run 2, exit 0. Original
  binary and launcher pins, one server and guard, 131072 × 8 with vision,
  closed test port and exited trial group verified.

## 23 Dec 2026, 12:22 ET (UTC-05:00) — production 200k and the shared route

**Installation.** Outer local main 977a0f7 (includes 7d5a4c2), signed 0.6.2
bde10c9cd32426f177465ba925d740e279a596580f4e15ced2478d40b3ba3653.
Drained 12:22:44; launched 12:22:50; four warm openings and answer check
by 12:24:00; supervisor restored 12:24:06. Neither calls nor legs recorded
Lunatic traffic in that 82 s interval. This is not proof of zero impact
on direct callers. The initial verifier expected adjacent flags and failed
after launch. Corrected the verifier, not the running command; verified
the exact flag values, executable, model limit, vision, guard and ownership.
No second switch. Epoch 1798046586580, 262144 × 8, resident, elastic off.
The original launcher, fixed 0.6.1 binary and client backup remain pinned or
retained. Restoring the previous default requires a coordinated drain,
launcher and client rollback, not just a one-off v061 start.

Only the two Pi limit pairs changed against the backup. Both list as
216.4K / 32.8K: 216384 less the 16384 default reserve gives 200000;
216384 + 32768 = 249152 < 262144. This is a working budget including
framing, not a latency guarantee. No gateway or global timeout edits.
Rechecked zsh syntax, five scoped outer suites (30 passed), three
operator tests and pin checks. Private evidence: target/cutover-1223-1210.

**Installed gateway route.** Synthetic, isolated Pi clients, retries off.
Below, other arrivals and terminal counts use the open interval from
server terminal minus wall_ms to terminal. A completion can include work
started earlier; done includes gone. Never sum wall times as GPU time.

- 12:24:51 first attempt: Pi exited zero without an answer. Gateway 504
  first-token-timeout after 300002 ms (leg headers 200), no retry.
  Server dropped 200096 at 304794 ms wall after 36 yields. Other traffic:
  72 arrivals, 62 done (3 gone), 6 decisions served, 2 other drops.
  The 62 had 432089 input, 395258 cached and 5121 generated tokens.
- 12:31:07 independent client, same input: exact answer, stop, 200,
  requested model, no failover/retry. Gateway 115928 ms to first content,
  116102 ms total. Server 116046 ms wall, 200096 input, **131181 cached**,
  68915 read, 11 generated, one further yield. The reported usage agrees
  with the server and the previous last yield. The last segment's 48283 ms
  first_ms is not the end-to-end wait. Three other arrivals, three done
  (one gone). Less traffic and reuse both changed; no isolated speedup claim.
- 12:36:25 changed opening, 200107 tokens. The launch check was idle;
  the run was not. Gateway estimate 63430, HTTP 504 at 300002 ms,
  first-token-timeout, one leg, zero gateway queue, no answer. Server
  dropped at 310673 ms wall. No cache count on drop: **not** a verified
  zero-hit control. 37 arrivals during server wall, 27 done (7 gone,
  135692 input, 34528 cached, 3315 generated), 10 other drops. Of the
  26 done with wall_ms, median 5208, worst 43280. These counts do not
  attribute bystander cancellations or latency to the trial.

**A lost checkpoint, distinct from the deadline.** The 13 yield positions
for 200107 were 2157, 4205, 8301, 12397, 14445, 18541, 32877, 34925,
36973, **86125, 6253**, 8301, 10349. Between the two requeues: the
only first-image encoder initialization of the epoch, one completed
12420-input / 49-output multimodal call (no wall_ms), six drops.
One 200107 terminal in the drained epoch at the end of this probe.
Yield lines are keyed by length, not a trace ID. The ordering plus the
code strongly supports loss of progress; it does not measure the exact
restore length, lost seconds or the outcome without that interruption.

At qualification source 84d3d5f, crates/serve/src/lib.rs:4550–4594 and
2553 dispatch image chat to Qwen4 generate_stream_mm. In
crates/model/src/qwen4_gpu.rs:6780ff that calls prefill_fast_mm, which
calls reset_state at 6701. Lines 3982–4005 clear **all** bank histories,
checkpoint tokens and pins, including a reader queued with a lease
(serve/lib.rs:4700; model/qwen4_gpu.rs:6132–6145). This is not normal
replacement pressure. No backwards yield in the earlier timeout and
no image initialization before it; preserving text alone is insufficient.

**Timing.** Both 200096 legs were estimated at 63416. The deployed gateway
uses ceil(chars/4) (server.mjs:523–524); scheduler.mjs:121ff selects the
measurement band from that estimate. The synthetic register skews the
ratio. Do not rescale all calls by 3.16. The observed 300000 ms gate was
the same on all three long calls; mis-sizing is not proof of a shorter
deadline here. The isolated 267863 ms Pi run left only ~32 s for other
work. A short post-check at 12:41:51 was exact, 124/2, 524 ms total,
500 ms to content, deadline 90000 ms, no retry or fallback.

At 12:43:33 same epoch and pins, one model and guard, no test listener,
supervisor run 10 exit 0. Swap 4682.62 MiB and 29569970 swapouts unchanged
at sampled checks during the controls; WindowServer not stalled on samples.
Since drain, 12 exact-route HTTP 200s and the two probe 504s in the gateway
journal. Direct service has separate traffic and drops.

**Priorities for a separate experiment, not live edits:**
1. Replay a parked reader with a matched text vs image interruption. Keep
   committed text banks independent of image scratch state. Never let an
   image embedding or its placeholder tokens match text or another image.
   Verify the saved and restored positions, answer, second distinct image,
   cancellation, later text hit and bystander latency under real pressure.
2. Measure actual uncached work, competing reads and writes, and progress
   across requeues. Compare fair shares against the current shortest-read
   policy with the same arrivals. Time since last progress resets at each
   requeue (serve/lib.rs:4249); that alone cannot bound completion.
3. Use observed progress and remaining work for a caller-specific wait
   estimate within its budget. No fake content, blind retries, or global
   timeout increase. Profile cold prefill by position if service time itself
   remains limiting. Wider context does not shorten the read.
