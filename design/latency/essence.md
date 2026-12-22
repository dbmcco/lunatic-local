# Essence: One turn for a short decision
PROVISIONAL

## Asked
- "Can we work those?" Long-request timeouts and SystemOne latency under load.
- "And any pr for upstream" — isolate a portable defect and its proof, locally.

## Does
Make a waiting text decision visible to the existing Qwen4 scheduler, and locate the clock that ends a long read before changing its budget.

## Maths
- latency: Time to a result = caller overhead + wait + execution. Execution alone cannot prove a deadline fits.
- cost: Shared state is read once; the per-question suffixes are additional work. Schedule from actual rendered tokens, not HTTP bytes or a route label.
- continuity: A prefill can step aside at a confirmed checkpoint. A held writer resumes first. A cancelled waiter has no remaining demand.
- attribution: Only an observed disconnect is a fact; attributing a deadline needs client-side evidence.

## Blocks
- have kernel: Tessera grants remain in the external test caller; no new service.
- have model: one resident model, bounded synthetic comparison.
- have generation queue: existing single worker, probes, classes, rotation, admission, cancellation and lease lifetime.
- have decision evaluator: existing renderers, engine lock owner and API-specific results.
- have reference fixtures: two overlapping checkpoint claims form the upstream regression test.

## Decides
- model meaning: Qwen4 alone scores state and criteria. No semantic routing or new exceptions.
- person purpose: what to ask and how long an answer is useful; the caller owns any explicit deadline.
- code mechanics: tokenize, compare remaining reads under existing policy, retain checkpoints, report waits, stop on cancellation.
- policy scope: local Qwen4 text decision requests from either API. No new orchestration, durable memory, model, API or grant. Keep other backends and image handling intact.

## Language
Use the existing OpenAI or SystemOne state, questions and response shapes. Compose a rendered state with one or more question suffixes. A queued operation either generates tokens or returns the evaluator's structured result. Decisions own a typed one-shot reply. Its receiver and HTTP cancellation guard live through the await. Skip closed replies in both probes and the pre-dispatch check, and install the existing engine cancellation scope during evaluation. Estimate read work with one rendered state plus the active suffixes; never infer question cost from the route. Time admission to worker entry separately from evaluation.

## Forbids
- No guessing deadlines, retrying, editing prompts, manufacturing tokens to reset a timer, changing models, forcing an agent to the front or logging content. No upstream publication or live restart during the soak.

## Example
```
While a 42,664-token prompt is reading, a short choice arrives. Its actual rendered work enters the same pick as chat. Once the read can park, the worker scores the choice and resumes the read. If the choice client already left, discard that work rather than spending a turn on it.
```
