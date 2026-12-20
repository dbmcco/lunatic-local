# Auto reasoning belongs in the queue

19-20 Dec 2026. Replaces the try-lock-and-skip that shipped in 3204b33.

## The rule this is built on

**Nothing runs on the engine outside the queue.** Every turn of work the engine does belongs to a queued request,
in queue order, under the same class rules as any other request. That rule is what makes his chat go first and makes a
batch prefill park. A decision that runs in the HTTP handler violates it twice: it takes the engine moat before the
request exists, and it disappears (skip) exactly when the lane is busy - which is when it matters.

## Where the decision goes

At the **head of the queue, inside the request's own turn**, before the assistant turn is rendered:

1. The request arrives with `reasoning_effort: auto`. It is enqueued **unrendered**: system, history and user turn
   only. It carries its caller, class, cancel flag and stops like any other request.
2. When it reaches the head and owns the engine, the engine prefills that prefix - work the turn needed anyway.
3. The decision is one probe appended to that prefix: the question and a yes/no readout, about thirty-five tokens.
   The answer is the next-token distribution over the two label tokens, which the engine can already read exactly.
4. The probe tokens are dropped from the slot (the prefix machinery already truncates an overwritten suffix), and the
   assistant turn is rendered with the chosen effort - `none` or `high` - and generated.
5. The turn's log line carries `p` and the choice, so every turn that thought or did not says why.

## Why this is better than the alternatives

- **No contention, no skip, no starvation.** The decision cannot be blocked because the request itself owns the engine
  when it runs. There is no second request, no lock, and no busy case.
- **No queue bypass.** The request is in the queue from the moment it arrives, so `queued_interactive` sees it and a
  batch prefill parks for it - the c2ba818 guarantee holds on auto turns too.
- **Nearly free.** The decision's prefill is the turn's own prefix, so it is cached work; the probe is a few dozen
  tokens, not a second 500-token prompt built from scratch.
- **Better judgement.** The decision is made on the exact context the model is about to answer, not a four-message
  window assembled in the handler.

## What has to change

- `evaluate_decisions` splits into a locked form (`&mut Engine`) used by the queue, and the current unlocked wrapper
  used by the HTTP routes for `/v1/decisions` and `/v1/systemone`.
- `QueuedGenReq` carries `auto: bool` and the decision input (the rendered prefix is built at the head, so it carries
  the message list, not the ids).
- `drain_generation_queue` renders at the head for auto requests, runs the probe, truncates, then proceeds down the
  same path as every other request.
- The HTTP handler never calls the decision, never locks, never skips.
- Tests: (a) an auto request and a batch prefill - the auto turn still preempts and the decision still happens;
  (b) the probe leaves no tokens behind (the generated text matches a request rendered directly at the chosen effort);
  (c) a decision failure runs the turn fast and logs the error on that turn's line.

## What this does not change

The decision itself - one Boolean noul over the conversation, threshold 0.2 set from sixty real turns - is unchanged.
This is where it runs, and who owns it, not what it asks.
