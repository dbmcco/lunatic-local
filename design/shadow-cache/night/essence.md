# Essence: Keep the conversation moving while a long read runs
PROVISIONAL

## Asked
- “Let's build our evals and run them over night tonight.”
- “Are there others we should try? What other strategies should we employ for speed, concurrency, optimization? Backgrounding?”

## Does
Run reproducible, CPU-only admission and background scheduling experiments beside a read-only count of actual demand, without making an inference request.

## Maths
- cache: same ordered compatible checkpoint IDs and fixed bank count for each control. Compare 72 seeded traces per workload for uncovered input after warm-up, reset and lost reuse separately, by workload. No clock inferred from token counts.
- queue: one executor. Conserve work and charge switch overhead. Compare time to first short service, short completion, long completion and remaining work at the 300 s deadline. Two historical anchors: 266898 and 281249 ms. A 213518 ms sensitivity case assumes a 25% faster reader, not an achieved speed.
- evidence: static contrasts plus a later arrival window per round. Observed timestamps can drive hypothetical jobs; measured counts are not measured policy effects. Empty and incomplete windows are explicit.

## Blocks
- have shadow: scripts/lane-checks/shadow.ts, compatible prefix replay and two named controls.
- have Node: local TypeScript runner and tests; no service or spend. Tessera register checked.
- have Python: standard library process, file and time primitives for one scheduled local observation.
- make scripts/lane-checks/night-queue.ts: single-executor timing simulation (next: isolated observed-service replay)
- make scripts/lane-checks/night-cache.ts: paired workload sweep (next: candidate admission research)

## Decides
- person purpose: protect short interactive turns and still finish long work. No owner's quality thresholds inferred.
- model interpretation: I choose experimental contrasts and judge tradeoffs, not a weighted winner. No model runs inside the eval.
- policy controls: fixed synthetic admissions, work costs, scheduler disciplines and seeded arrival processes as interventions only. No caller classification or live actions.
- code evidence: enforce identity, count and conservation; numeric local aggregate observations only. No request data, identities, learned policy, changing behavior or automatic promotion.

## Language
A window × a deterministic synthetic seed × cache workload and budget × scheduler and assumed cost. Output paired rows with units, failures and provenance.

## Forbids
- Model calls, network, active probes, restarts, GPU contention, cron changes, writes to production, raw lines, prompt text, durable identities, repeat on error, or automatic tuning.
- Calling generated costs observed, treating capacity as release coverage, or claiming quality or throughput from a simulation.

## Example
```
8 banks × scan then return × always vs repeat vs frequency vs reconstruction cost
200k read + 7 short arrivals at 1–7 s × blocking vs idle vs fair × 2048 vs 1024
```
