# Essence: A quarter million tokens beside seven live conversations
PROVISIONAL

## Asked
- “Yes and I would like to get to a context window of 250k tokens”
- “Great - let’s get to work on it”
- “Don’t build guards or rails”: preserve independent loaded prompts and judge the result under contention.

## Does
Measure whether one 250,000-token read recalls three facts and a correction while seven other histories stay useful at 262144 × 8.

## Maths
- Budget: count actual Qwen chat tokens with reasoning off, not bytes. Reserve output within 262144. Compare identical 120k controls on 131072 and 262144 with the same build.
- Evidence: compare the exact server usage with the offline count, fail on missing counts or any drift. Run 250k alone on a fresh process as well as under contention.
- Recall: three independent codes near 5%, 50%, 95% of a synthetic register. Repeat the request, then replace the middle fact. Check exact replies separately from cached length.
- Contention: seven distinct short prompts alone, then the same seven during a long prefill and again afterwards. Measure actual overlap, first content, longest gap, completion and reused tokens separately. Eight clients do not prove eight resident histories.
- Isolation: fresh process per condition. Compare at constant model, projection, slots, tokenizer and scheduler. Count memory pressure and swap outside the request stream.

## Blocks
- have kernel: Tessera grants scoped to synthetic calls, metering and revocation.
- have model: bounded streaming with the existing test provider and counts.
- have tokenizer: local GGUF vocabulary and serve::Engine chat rendering, CPU only.
- have scripts/lane-checks/mixed.ts: proveIsolated checks localhost:18099, model and context.

## Decides
- person owner: the intended size and workload; explicit operations authority for disruption.
- model reader: general, non-reasoning, text only. Retrieve the three codes; output a space-separated triple. The sole memory under test is exact prompt reuse.
- model operator: interpret latency, resource costs, accuracy and suitability. No automatic promotion or queue policy.
- code measurements: one coordinator, deterministic synthetic fixtures, exact comparison, schedules, usage, no inference from missing telemetry. Failures are results. No semantic ranking, retrieval heuristics or live user data.
- policy window: separate test listener only during a coordinated exclusive window. No current production interruption, external requests or concurrent model server.

## Language
One pair of context and input sizes, one phase (prepare, solo or mixed), fixed synthetic histories, three long variants (fresh, repeat, correction). Record counts, exactness, timings and overlap. No text in the report.

## Forbids
- Private prompts, arbitrary destinations or prompts, retries, inferred cache hits, equating an advertised limit with measured capacity.
- Changing compaction, agent identity, serving settings, deadlines or privacy to make the trial work.
- Claiming first-turn speed from full cache hits, or passing an empty response.

## Example
```
262144 250000 : prepare → 7 controls → long + 7 probes → 7 revisits → repeat → corrected middle
```
