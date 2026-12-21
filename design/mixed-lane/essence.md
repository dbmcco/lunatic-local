# Essence: how many specialists can share one local model?
PROVISIONAL

## Asked
- "Let’s build toward that."
- "Part of my vision is having different specific agents doing different things."
- "Like the fast coding Tessera agent, or my companion agents, or maybe a transcrip agent or email triage agent.  Unsure."

## Does
Measure how much slower each specialist gets when the others are working, and whether each still finishes the same task correctly.

## Maths
- residency: an agent is not a model. Start with one model, distinct stable instructions and separate histories. A caller name labels a stream; it is neither proof of identity nor a guarantee of prefix reuse.
- controls: compare the same requests alone and together. Record cold setup separately; measure the same small edit cold and warm, keep chat prefixes warm and make the long input genuinely new. Verify actual cached and new token counts rather than trusting the setup.
- latency: time from client send to first nonempty content, longest gap between content chunks, and send to completion. Count timeouts, missing content, wrong answers and unfinished readers separately. Server execution time omits waiting.
- useful work: count correct completions by task per elapsed minute. Ten short replies cannot offset one lost transcript. Show the individual trials, not a single blended score.
- overlap: distinguish waiting behind a read from waiting behind a writer. The cold edit is based on the four observed collisions in baseline.md. A trial only tests read interruption if the long read was underway when a short turn arrived and had not yet produced text. Verify with server events or mark overlap unknown.

## Blocks
- have model: Tessera's metered model access (tessera/services/model/model.ts); the stock OpenAI adapter buffers the reply and omits caller and cache detail.
- have scripts/lane-checks/stream-provider.ts: local test-only Tessera adapter with stream event timing, checked in stream-provider.test.ts. This consumer-specific adapter stays in this repository.
- have scripts/lane-checks/base.py: client-side stream timing pattern, not its empty-stream fallback or production default.
- have scripts/lane-checks/gate.py: compare isolated and contended greedy output.
- have crates/serve/src/lib.rs: done, dropped and yield events, plus the opt-in per-turn trace with crates/model/src/qwen4_gpu.rs. See results.md for interpretation.

## Decides
- person purpose: which specialists are worth keeping and what responsiveness feels acceptable. No commitment to a mail or transcript agent yet.
- model answers: each task's answer, from its own instructions and synthetic context. A reviewer judges usefulness, not the scheduler.
- code measurement: play the declared workload, preserve per-owner history, record event times, usage, exact fixture checks and byte parity. No inferred roles, priorities, routing or pass thresholds.
- policy scope: isolated test server only, fixed request and output budgets, synthetic inputs, no external actions. No persistent agent memory, mail access or content logging.

## Language
A trial names owners, fixed instruction prefixes, turns, arrival offsets and output budgets. These describe clients, never scheduling classes. Substitute one long-input fixture without changing the engine.

## Forbids
- No agent roster in Lunatic, per-role priority list, extra model or automatic deployment.
- No real mail, conversations, transcripts, code execution or sends. No replay of raw service logs.
- No calling an empty HTTP success a fast answer, ignoring a timed-out turn, or reporting speedup without comparable work.
- No production load test, implicit network fallback or restart.

## Example
```
chat-a, chat-b, chat-c : distinct warm backgrounds, recall at 1/5/9s, cap 96 each
editor : warm code prefix, single-line replacements at 1/5/9s, cap 64 each
reader : new meeting at 0s, final owner and date, cap 128
collision : new 35.4k read at 0s, short edit cold or warm at 18.5s, same caps
```
