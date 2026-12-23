# Essence: What did a lost checkpoint cost?
PROVISIONAL

## Asked
- “Step back and think about it from a cache eviction point”
- “ok how do we do that - I like this” after the ghost cache and shadow simulator proposal.

## Does
Replay exact checkpoint histories on CPU to separate lost reuse from work with no known checkpoint and compare admission without changing service.

## Maths
- bounds: before each read, longest restorable checkpoint resident R ≤ seen since reset E ≤ ever seen H ≤ input.
- opportunity: input−R = (E−R) missing this epoch + (H−E) reset gap + (input−H) no known checkpoint. Count tokens, not seconds. A surviving shorter fallback reduces the gap. Unlimited history is infeasible, not additive blame.
- comparison: equal preallocated banks (one complete snapshot each), serial completed snapshots, no future knowledge. Report cold and warmed results separately across opposing workloads.

## Blocks
- have Node: built-in test runner and scripts/lane-checks synthetic context register.
- have banked state: crates/model/src/qwen4_gpu.rs defines the attention and recurrent state an ID must witness.
- make scripts/lane-checks/shadow.ts: pure offline replay (next: synthetic checkpoint event captures)

## Decides
- person goal: Braydon asked for eviction economics. No live deployment here.
- model interpretation: I choose the experiment and interpret evidence. Later predictions belong to a model evaluated on subsequent arrivals.
- code accounting: validate shapes, match exact compatible IDs, count. Single finite in-memory trace; no service, inference, external code or spend. Tessera register checked.
- policy research: always admit LRU vs admit on prior sight of the exact terminal in this epoch under pressure. Only full restores refresh recency, most recent backing bank on ties. Named counterfactuals only, neither infers intent or importance.

## Language
Bank count × admission control × ordered snapshots or resets. Each snapshot lists ascending [compatible checkpoint ID, token position] pairs ending at input length, including all shared restorable ancestors with consistent parentage. A reset clears residency, not historical evidence.

## Forbids
- Prompts, raw tokens, agent names, production hooks, GPU or I/O in replay.
- Inferring compatibility from length or recency; IDs are trace-local and witness a restorable prefix.
- Claiming concurrency, pin or engine parity, learned behavior, or measured latency.

## Example
```
replay(1, 'always', [[[1,4000],[2,12000]], [[1,4000],[3,8000]], [[1,4000],[2,12000]]])
// Last return: 4000 restored, 8000 missing, not 12000.
```
