# Essence: caller identity
PROVISIONAL

## Asked
- "local multi parallel agent capabilities that can have different loaded prompts (eg a companion prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well"
- "3 companion agents I interact with at a time (maybe 2). Then a tessera coding agent running. Maybe other smaller models doing things like triaging transcripts."
- "We just need to do it right."
- "shouldn't the system think about it dynamically?"

## Does
Every request reaches the lane saying whose prompt it is, whichever door it came through, and the lane works out the order itself from what each request needs: whoever can speak soonest goes first, and nobody waits past a limit.

## Maths
- one fact has to travel, one can be measured: whose prompt this is can only come from the caller; how urgent it is can be read off the request itself, as the work left before it can speak (uncached prompt) and how long it has waited
- soonest speaker first: a request that can speak within a second costs everyone else a second, a cold 80k-token read costs them 100 s; running the small one first is right whoever sent it, with no table of who matters
- give way to anyone ready: a reader or a writer pauses for any request that can speak soon, not only for a named class; this is the rule decode slices already use between writers, extended to readers
- the door already knows the owner: the gateway knows the seat or the consumer of every call; that travels with the request instead of being dropped
- owner stability: a loaded prompt is reused only if the same owner key arrives on every call of a seat, so the key is the seat, never the call or the turn
- more owners than banks: once every seat behind the gateway has a name there are more owners than the 8 loaded prompts, so who stays loaded is decided, not accidental: waited-on owners keep theirs, the rest are least-recently-used
- a stated class is a tie-break, not the rule: a caller may still say a person is waiting (his companions do), and that decides between two requests that need equal work; it is not needed for a small request to go first
- no floor, no fairness: with the soonest speaker always first, a steady stream of small requests starves a large one; a bounded wait for any queued request is part of the rule
- what this ends and what it leaves: with the owner arriving and readers giving way to anyone ready, a small request never sits behind a large read, which ends the 13-114 s waits of 21 Dec for every caller; the 2-3 s a request can still wait for a reader's chunk to end is left for the next card
- anonymous is the worst case: a caller with no owner cannot be protected or given way to, and every anonymous caller shares one queue; it has to be rare and countable, not the default for everything behind the gateway

## Blocks
- have gateway caller identity: agent, role, intent, session per call, read from headers and journaled (model-gateway src/identity.mjs)
- have gateway consumer: the authenticated consumer every call arrives as, even one that sends no identity headers (model-gateway src/auth.mjs)
- have gateway pool adapter: a pool's own per-call request headers (model-gateway src/adapters/lunaroute.mjs is the worked case)
- have lane owner header: the caller name read from LUNATIC_AGENT_HEADER (crates/serve/src/http.rs)
- have lane class rule: is_batch_agent over LUNATIC_BATCH_AGENTS (crates/serve/src/lib.rs)
- have lane protected banks: waited-on owners' loaded prompts are not evicted by batch (LUNATIC_PROTECTED_BANKS, crates/model/src/qwen4_gpu.rs)
- have lane bounded wait: a queued request past LUNATIC_QUEUE_MAX_WAIT_SECS runs next (crates/serve/src/lib.rs)
- have lane give-way: a batch reader stops at a chunk end for a waited-on request (LUNATIC_PREEMPT=batch)
- make model-gateway src/adapters/lunatic.mjs: the lunatic pool's request header, the owner (next: any other local engine pool that keeps prompts loaded)
- have ready and pick rules: who is worth pausing for and who runs next, built for decode slices and now used by readers too (crates/serve/src/slice.rs)

## Decides
- code order: the lane, from work left and time waited; a stated class breaks ties
- code give way: whether a running reader or writer pauses for a waiter, by the ready rule
- code owner at the door: the seat the caller sent, else the authenticated consumer; never anything else
- person floor: how long any queued request may wait before it runs next (his word, 21 Dec: about 3 minutes)
- person trust: whether a caller that comes straight to the lane may state its own owner. The lane listens on loopback only and every local process is his, so today it is taken at its word
- policy loaded prompts: least recently used goes first when all 8 are taken, with the current half kept for callers that state a person is waiting, until eviction counts say otherwise
- policy seen: the lane reports how many requests arrived anonymous since it started, in /health, so a gateway that stops sending names shows as a number and not as slowness

## Language
One request header at the lane: `x-gw-agent: <owner>`. One line of gateway config: the lunatic provider's `adapter: "lunatic"`. One launch variable: `LUNATIC_QUEUE_MAX_WAIT_SECS=180`.

## Forbids
- forwarding anything else about the caller (role, intent, session, turn) or reading the request's content to decide
- an owner that is not a fact the gateway holds: the seat the caller sent or the consumer it authenticated as, nothing derived from content or timing
- changing a request's body or its answer
- a table of which callers matter: order comes from the request, not from a list
- any change in what other pools are sent
- pausing a request for a waiter that cannot speak soon
- any request waiting past the floor

## Example
```
POST /v1/chat/completions
x-gw-agent: m3:w6A:pK
```
