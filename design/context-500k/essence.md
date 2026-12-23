# Essence: Half a million tokens on the shared Mac
PROVISIONAL

## Asked
- “We also need to figure out a way for us to optimize for up to 500k context window on this machine.”
- “work our way up to as large context as possible on this machine, tweaking as we go”

## Does
Find the largest demonstrated usable input on the 96 GiB M3 Max alongside seven independent shorter histories, working toward 500,000 tokens.

## Maths
- window: at 524288 context, 500000 tokens including all wrappers leave 24288 for generation or additional framing. No compaction is a substitute for this test.
- capacity: live KV plus history capacities, index ring, recurrent state, fixed allocations and transient copies all count. A new buffer coexists with the old during growth. Only charge shared storage once.
- reuse: reuse requires identical tokens and matching state. Measure uncached suffix, checkpoint bytes restored, time until first content, maximum gap and completion separately.
- workload: one deep history is the first workload, not a permanent assignment. Measure fully cold, repeated, corrected and growing histories separately. Contention needs a warm control and observed overlap.
- comparison: change one factor at a time. Measure the original and edited register in both orders. Count literal digit runs and position matches separately from the exact reply. Neither replaces the exact test.
- append: compare one fixed three-message transcript cold vs after a matched read and repeat. Count exact rendered input, common prompt tokens, actual hits, remaining input and changed answer separately. A copied prior answer fails. Match the synthetic request body by digest across processes. Measure cache deltas against both the prompt and the canonical assistant text; do not infer checkpoint provenance.

## Blocks
- have kernel: Tessera grants, meters and revocation on synthetic calls.
- have model: Tessera streaming provider with reported usage.
- have crates/serve/examples/context_register.rs: synthetic fixed facts, correction, exact Qwen4 HTTP token IDs.
- have scripts/lane-checks/context.ts: prior controls and one-reader mixed schedule, per-case synthetic measurements.
- have crates/model/src/qwen4_gpu.rs: growable banks, exact checkpoint matching, leases and byte accounting.

## Decides
- person owner: desired workload and acceptable interruption. No standing outage.
- model reader: one local general text model reads the facts and resolves the correction. The context and exact restored state are its only memory.
- model operator: interpret evidence, select a workload and weigh memory, quality and responsiveness. No automated promotion.
- code measurement: one coordinator constructs records, counts exact tokens and literal answers and records actual usage, time, resource peaks and transport failures.
- code storage: arithmetic for peak allocation, reference ownership, exact restore, release and cancellation. No content judgment or identity-based sizing.
- policy window: one exclusive GPU process only under a coordinated handover, eight histories, no lost live claims. Stop on swap growth or display stalls.

## Language
A CPU register command selects vocabulary and wrapped length (120000 to 500000 by 1000) and the direction of the single-code edit; later trial rows pair a valid window, load, history edit and expert placement with exact answers, usage, timings and failures; optional append and append-cold modes measure the same changed-answer transcript.

## Forbids
- Silent shortening, summaries in place of source text, fabricated progress, implicit retries or moving a caller deadline to hide a failure.
- Replacing seven histories with fewer slots, assuming eight full histories fit or discarding a pinned checkpoint to save space.
- Live prompts, uncoordinated GPU starts, production changes or a claim about Pi from a direct test.
- Logging replies, treating a substring as a correct answer, assuming failures are monotonic in length or calling a warm start cold.
- Crediting a late correction as a middle rewrite, treating a canonical prior reply as proof of live conversation fidelity or equating the common token count with an actual restore.

## Example
```sh
target/debug/examples/context_register "$GGUF" 500000 | python3 -c 'import sys,json; d=json.load(sys.stdin); print(d["size"],d["positions"],d["shared"])'
```
