# Essence: caller identity
PROVISIONAL

## Asked
- "local multi parallel agent capabilities that can have different loaded prompts (eg a companion prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well"
- "3 companion agents I interact with at a time (maybe 2). Then a tessera coding agent running. Maybe other smaller models doing things like triaging transcripts."
- "We just need to do it right."

## Does
Every request reaches the lane saying whose prompt it is and whether a person is waiting on it, whichever door it came through, so the lane keeps that caller's prompt loaded and serves waited-on work first.

## Maths
- two facts, not one name: whose prompt history this is (so it stays loaded and is protected) and whether someone is waiting (so it goes first). Today the lane guesses both from one name against pattern lists
- the door already knows: the gateway derives a scheduling class for every call and knows the seat it came from; knowledge travels with the request instead of being guessed again downstream
- owner stability: a loaded prompt is reused only if the same owner key arrives on every call of a seat, so the key is the seat, never the call or the turn
- more owners than banks: once every seat behind the gateway has a name there are more owners than the 8 loaded prompts, so who stays loaded is decided, not accidental: waited-on owners keep theirs, the rest are least-recently-used
- waiting is per call, not per caller: a companion's background consolidation is not waited on and a coding agent answering his question is; the class has to come from what caused this call, not from who the caller is
- no floor, no fairness: with waited-on work always first, a wide interactive class starves batch; a bounded wait for any queued request is part of the rule
- what this ends and what it leaves: with owner and class arriving, a waited-on call through the gateway goes ahead of batch readers and keeps its prompt loaded, which ends the 13-114 s waits of 21 Dec; batch behind batch and the 2-3 s wait for a reader's chunk to end are left for the next card
- anonymous is the worst case: a caller with no owner cannot be protected or given way to, and every anonymous caller shares one queue; it has to be rare and countable, not the default for everything behind the gateway

## Blocks
- have gateway caller identity: agent, role, intent, session per call, read from headers and journaled (model-gateway src/identity.mjs)
- have gateway consumer: the authenticated consumer every call arrives as, even one that sends no identity headers (model-gateway src/auth.mjs)
- have gateway scheduling class: the per-call priority the scheduler already computes (model-gateway src/scheduler.mjs)
- have gateway pool adapter: a pool's own per-call request headers (model-gateway src/adapters/lunaroute.mjs is the worked case)
- have lane owner header: the caller name read from LUNATIC_AGENT_HEADER (crates/serve/src/http.rs)
- have lane class rule: is_batch_agent over LUNATIC_BATCH_AGENTS (crates/serve/src/lib.rs)
- have lane protected banks: waited-on owners' loaded prompts are not evicted by batch (LUNATIC_PROTECTED_BANKS, crates/model/src/qwen4_gpu.rs)
- have lane bounded wait: a queued request past LUNATIC_QUEUE_MAX_WAIT_SECS runs next (crates/serve/src/lib.rs)
- have lane give-way: a batch reader stops at a chunk end for a waited-on request (LUNATIC_PREEMPT=batch)
- make model-gateway src/adapters/lunatic.mjs: the lunatic pool's request headers, owner and class (next: any other local engine pool that keeps prompts loaded)
- make crates/serve/src/caller.rs: owner and class of a request from its headers, an explicit class before the pattern list (next: prefill give-way and batched decode admission read class from here)

## Decides
- code class at the door: the gateway's per-call priority says whether this call is waited-on; the lane does not second-guess an explicit class
- code owner at the door: the seat the caller sent, else the authenticated consumer; never anything else
- code order: the lane's queue, unchanged
- person which roles are waited-on: the table in gateway config that maps role and intent to class
- person trust: whether a caller that comes straight to the lane may state its own owner and class. The lane listens on loopback only and every local process is his, so today both are taken at their word
- person reserve: how many loaded prompts are kept for waited-on owners
- person floor: how long any queued request may wait before it runs next (prod sets no limit today)
- policy fallback: a request with an owner and no class is classed by the lane's pattern list, as now; a request with neither is anonymous batch
- policy seen: the lane reports how many requests arrived anonymous since it started, in /health, so a gateway that stops sending names shows as a number and not as slowness

## Language
Two request headers at the lane: `x-gw-agent: <owner>` and `x-lane-class: interactive|batch`. One line of gateway config: the lunatic provider's `adapter: "lunatic"`.

## Forbids
- forwarding anything else about the caller (role, intent, session, turn) or reading the request's content to decide
- an owner that is not a fact the gateway holds: the seat the caller sent or the consumer it authenticated as, nothing derived from content or timing
- changing a request's body or its answer
- the pattern list overriding an explicit class
- any change in what other pools are sent
- an unknown class value being treated as interactive

## Example
```
POST /v1/chat/completions
x-gw-agent: m3:w6A:pK
x-lane-class: interactive
```
