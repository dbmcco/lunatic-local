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

## Escalation instead of prediction

Added 20 Dec 08:12 ET, after watching a companion turn churn: her seat was pinned at high, so a
"make me a picture" turn paid a thinking span, then a tool call, then a gateway `504 upstream-timeout`, then retried with
another thinking span, and by turn twelve she was still grepping her own knowledge base for a proposal that never
existed. Predicting "does this need thinking" up front would not have helped - the first attempt was simple, and the
thing that went wrong was the *outcome*.

So the default path is not a prediction. It is:

1. **Every turn runs fast first** - `none`, no thinking span.
2. **Escalate on evidence, not on guesswork.** A turn escalates to `high` and runs exactly once more when the outcome
   says it did not land:
   - the answer came back empty, or stopped before any content with a non-content finish reason;
   - a tool call or tool result came back as an error, including an upstream or gateway failure the caller marks
     retryable;
   - a requested artifact is missing - an image call that returned no image, a file write that produced no file;
   - the caller explicitly asks for a retry.
3. **The retry is cheap and honest.** It reuses the same queued slot, so the prefix is already cached and only the
   assistant turn is re-rendered at `high`. It happens once; a second failure is reported as a failure, not escalated
   again.
4. **Every turn's line says which attempt it was and why it escalated**, so "she thought about that one" has a reason
   attached instead of a guess.

### What this does to the earlier decision

The calibrated noul is no longer the lane default. It stays available: a caller can ask for `auto` and get the
prediction, and the threshold work stands. But the default is the cheaper, more truthful rule - start fast, escalate
when the first attempt fails. A decision can only guess; an outcome knows.

### The turn that produced this

For the record, the turn that prompted it: companion seat on the gateway, thinking pinned high, turn twelve, 15m23s in
- a "make a picture" request had already spent a thinking span, hit `gateway 504 upstream-timeout retryable=true`, and
was grepping for a proposal that came from her own earlier message rather than from anything he asked.
