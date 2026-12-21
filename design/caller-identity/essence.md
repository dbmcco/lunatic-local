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
- anonymous is the worst case: a caller with no owner cannot be protected or given way to, and every anonymous caller shares one queue; it has to be rare and countable, not the default for everything behind the gateway

## Blocks
- have gateway caller identity: agent, role, intent, session per call, read from headers and journaled (model-gateway src/identity.mjs)
- have gateway scheduling class: the per-call priority the scheduler already computes (model-gateway src/scheduler.mjs)
- have gateway pool adapter: a pool's own per-call request headers (model-gateway src/adapters/lunaroute.mjs is the worked case)
- have lane owner header: the caller name read from LUNATIC_AGENT_HEADER (crates/serve/src/http.rs)
- have lane class rule: is_batch_agent over LUNATIC_BATCH_AGENTS (crates/serve/src/lib.rs)
- make model-gateway src/adapters/lunatic.mjs: the lunatic pool's request headers, owner and class (next: any other local engine pool that keeps prompts loaded)
- make crates/serve/src/caller.rs: owner and class of a request from its headers, an explicit class before the pattern list (next: prefill give-way and batched decode admission read class from here)

## Decides
- code class at the door: the gateway's scheduler says whether a call is waited-on, from what it already knows; the lane does not second-guess an explicit class
- code order: the lane's queue, unchanged
- person which roles are waited-on: the table in gateway config that maps role and intent to class
- person trust: whether a caller that comes straight to the lane may state its own class (loopback only today)
- policy fallback: a request with an owner and no class is classed by the lane's pattern list, as now; a request with neither is anonymous batch and is counted

## Language
Two request headers at the lane: `x-gw-agent: <owner>` and `x-lane-class: interactive|batch`. One line of gateway config: the lunatic provider's `adapter: "lunatic"`.

## Forbids
- forwarding anything else about the caller (role, intent, session, turn) or reading the request's content to decide
- the gateway inventing an owner for a caller that sent none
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
