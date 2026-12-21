# Essence: decode slice
PROVISIONAL

## Asked
- "local multi parallel agent capabilities that can have different loaded prompts (eg a companion prompt; a Manuel tessera prompt coding agent, a search prompt, etc) to function blazing fast and well"
- "Pick some goal adherent target for me to personally test (as a human) in the morning at 5:30 with an agent"
- "Design it, work through it, test it"
- "Don't build guards or rails but do it from a principles perspective"

## Does
A writer steps aside every few tokens for a waiting agent whose prompt is already loaded, so every loaded agent starts speaking within about a second.

## Maths
- time slice: one GPU serves one sequence at a time, so parallel means taking turns in quanta short enough that nobody notices the turn
- resume is a request: a paused answer is the same prompt plus the tokens written so far, and the prefix cache already restores that; no new saved state
- ready: a waiter is worth stepping aside for only if it can speak soon, which is when little of its prompt is uncached
- rotation: among ready agents the one that has waited longest goes next, so writers alternate and none stalls

## Blocks
- have prefix cache: history banks restore a prompt's cached prefix and report what is uncached (crates/model/src/qwen4_gpu.rs)
- have request queue: class first, then order, with re-queue after a yield (crates/serve/src/lib.rs)
- make crates/serve/src/slice.rs: the slice rule and the pick rule as pure functions (next: prefill yields and batched decode admission use the same ready and rotation rules)

## Decides
- code order: which waiting request runs next (class, ready, waited longest)
- code step aside: whether the writer pauses at a slice boundary
- person quantum: how many tokens a slice is (LUNATIC_DECODE_SLICE; unset keeps today's behaviour)
- person exactness: whether a resumed answer must be token-identical to an uninterrupted one before this serves his chat

## Language
One environment variable on the launch line: LUNATIC_DECODE_SLICE=<tokens>.

## Forbids
- changing any request's tokens: a sliced answer is the same request resumed, never a different sampler, prompt or limit
- pausing for a waiter that cannot speak soon
- pausing an interactive writer for a batch waiter
- pausing an image request
- any effect when the variable is unset

## Example
```
LUNATIC_DECODE_SLICE=64 runs/lunatic/serve_default.sh prod
```
