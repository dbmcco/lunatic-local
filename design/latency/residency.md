# Essence: Keep the next long turn warm
PROVISIONAL

## Asked
- “Let’s work toward that.” Keep more context warm across agents, with interactive first answers.

## Does
When a new history needs an occupied bank, spare the checkpoint that avoids the most re-reading for requests already waiting, within the existing replacement class.

## Maths
- proof: A name, a shared token count or a physical bank length is not a cache hit. Only the normal restore selector can establish one.
- loss: For each waiting text request, find its selected restore length, and ask again excluding that bank. Charge that bank the positive difference. An equal alternative costs zero. Sum across waiters. Independent decision suffixes cost the same either way.
- capacity: Free first. Leased banks and batch-ineligible banks stay unavailable. Spare the live parent as today. Within the same existing eviction class take the smallest loss, then the oldest tick. No waiting demand means exactly the old choice.
- limits: This measures saved input work, not seconds. It cannot make a changing prefix reusable or predict the next turn of a caller that has not arrived. No increase in context, slots or GPU allocation.

## Blocks
- have kernel: Tessera remains the grant boundary for later external trial requests. This change is local arithmetic only.
- have model: Qwen4 bank views and the existing restore selector, including exact-logit, auxiliary, trunk and stale-state rules.
- have mixed-lane: live text queue probe, cancellation, separate suffix cost and the synthetic comparison workload.

## Decides
- person purpose: responsive parallel work with separate histories, not a named agent hierarchy.
- model judgment: agents own content, intent and prompt order. Qwen4 produces the answers. No inference about likely future attention or which caller matters.
- code mechanics: compare token replay with and without an eligible bank at a fresh replacement, using a live snapshot. No content export, durable history or queue reordering.
- policy scope: opt-in relative prefill mode only. Leave extension, same-turn repair, slot thinning, holds, batch protection and writer leases alone.

- code review: The matching pass takes an immutable engine borrow under the existing single worker. It calls the report-free selector, never restore_best or next_tick. No selected bank is changed between the two hypothetical reads. The live queue can change after its snapshot: this can cost reuse, never permission to restore. The current server passes queued_prompts in relative mode (the old port note predates this). Do not permanently shield any waiter; two may share a fallback, and even if all banks have demand an arriving history still needs somewhere to go.

## Language
A waiting request supplies token IDs through the existing probe. A bank supplies restorable checkpoints, eligibility, class and last use. A replacement returns one eligible bank or none. Inactive modes and free capacity need no queue scan. Never hold the queue lock during matching.

## Forbids
- No agent names as cache keys, prediction of future value, role boosts, retries, prompt rewrites, weaker match, new timer or new service.
- Do not change the running instance or start concurrent GPU work. Test the choice on CPU, compile the GPU fixture, then compare first-token time and answer parity in an exclusive window.

## Example
```
Two otherwise eligible histories: A last used first, B last used second.
Waiting A restores 51,000 tokens, or 627 without A. B has no waiter.
The new history takes B instead of A. With no waiter it takes A as before.
```
