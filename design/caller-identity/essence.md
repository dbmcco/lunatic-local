# Essence: caller identity
PROVISIONAL

## Asked
- "local multi parallel agent capabilities that can have different loaded prompts (eg a companion prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well"
- "3 companion agents I interact with at a time (maybe 2). Then a tessera coding agent running. Maybe other smaller models doing things like triaging transcripts."
- "We just need to do it right."
- "shouldn't the system think about it dynamically?"

## Does
Attribute local requests to a stable caller when known, without requiring a name for prompt reuse or a fair turn.

## Maths
- attribution: the gateway knows the seat or, failing that, the authenticated consumer. A consumer may represent many conversations.
- reuse: Qwen4 checks compatible tokens and live saved state, not caller equality (crates/model/src/qwen4_gpu.rs, best_prefix). Names can influence what stays loaded through class policy, not establish a hit.
- independence: an unnamed request can still be cheap. Work and progress govern scheduling; see ../shared-model/essence.md. This narrows the earlier combined proposal in HANDOFF.md §4.
- count: count missing or empty owner headers at intake before user-agent fallback, not just dashes in logs. Count cache evictions separately. Neither is a count of people.

## Blocks
- have gateway caller identity: agent, role, intent, session per call, read from headers and journaled (model-gateway src/identity.mjs)
- have gateway consumer: the authenticated consumer every call arrives as, even one that sends no identity headers (model-gateway src/auth.mjs)
- have gateway pool adapter: a pool's own per-call request headers (model-gateway src/adapters/lunaroute.mjs is the worked case)
- have lane owner header: the caller name read from LUNATIC_AGENT_HEADER (crates/serve/src/http.rs)
- make model-gateway src/adapters/lunatic.mjs: the lunatic pool's request header, the owner (next: any other local engine pool that needs local attribution)

## Decides
- code attribution: the gateway forwards the stated seat, else the authenticated consumer, only on the local pool.
- policy trust: a local caller label is self-reported. Never grant access, bind a conversation or infer user intent from it.
- policy visibility: report anonymous arrivals and bank evictions since startup in /health. No prompt content or caller names in these counters.
- person scope: only the local pool receives this metadata. No changes to other providers.

## Language
One optional request label at the engine: `x-gw-agent: <owner>`. One gateway setting: the local provider's `adapter: "lunatic"`.

## Forbids
- Forwarding role, intent, session, turn, or changes to the request body or other pools.
- Deriving an owner from content, timing or a User-Agent string.
- Treating a seat as a permission, a unique conversation or a required condition for a short turn to run.
- Promising a latency improvement from naming alone.

## Example
```
POST /v1/chat/completions
x-gw-agent: m3:w6A:pK
```
