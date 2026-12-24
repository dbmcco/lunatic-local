# Essence: short waits during long reads
PROVISIONAL

## Asked
- “Ignore the burst. Focus on what you learned, make updates and deploy to production.”

## Does
Let a competing text request get a turn sooner without changing who goes next.

## Maths
- service interval: min(existing prefill capacity, explicitly configured yield quantum) before shorter final, structural and ring splits. The cap is optional, not a floor.
- evidence: replay with 266898 ms base, 10 ms switches, 250 ms jobs and background service. Outside the opening five and last 45 minutes, median bucket p95 waits 2625 vs 1294.5 ms at 2048 vs 1024. No modeled reader deadline benefit. Measure real contention separately.
- retention: derive periodic anchor stride from original capacity, not yield frequency. No additional scheduled checkpoints per quantum.

## Blocks
- have engine: Qwen4 prefill, chunk splitter, existing bank leases and worker cleanup.
- have Tessera: existing HTTP model probes only. No new service, inference path or scheduler.
- make crates/model/src/qwen4_gpu.rs: request-scoped smaller work unit (next: matched latency and throughput measurement)

## Decides
- person purpose: interactive progress alongside long work. Production deployment requested.
- model judgment: choose one reversible intervention. Reject synthetic cache promotion: cost lost on all retired-reader trials. Do not assume speculative work is free or simulate a GPU gain into existence.
- policy unchanged: existing queue, preemption and harness classification choose service. No semantic decision added.
- code mechanics: accept a numeric limit only on ordinary text with a yield probe. Keep plain, scored, decisions, multimodal and unprobed calls on the existing path. Clear with probe.

## Language
LUNATIC_YIELD_CHUNK is an optional maximum in tokens, at least eight as for the existing chunk setting; unset leaves normal scheduling. Production chooses 1024.

## Forbids
- No new class, score, deadline, prompt rewrite, bank admission change or fixed seat.
- No guarantee of bitwise equality across different GPU batch shapes or of real throughput from a simulation.

## Example
```sh
LUNATIC_YIELD_CHUNK=1024 LUNATIC_PREEMPT=prefill
```
