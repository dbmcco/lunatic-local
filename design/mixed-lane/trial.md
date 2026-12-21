# Mixed specialist trial • client built, live comparison pending

See [results and commands](results.md) for the CPU replay, offline calibration and the GPU isolation requirement.

The first question is whether a new long read stalls three warm conversations and repeated small edits. Don't build mail access or a transcript product to find out.

## Controlled run

Use an isolated instance, never the serving port or production target, with the same Qwen4 weights, 131072 context, eight banks, 16-token decode slices, batch read preemption and no competing GPU load. Match the remaining flags in ../caller-identity/HANDOFF.md §2. Banks hold prompts; one GPU operation runs at a time. Record version, hardware and flags. No automatic route to another model. Compare current scheduling first, then repeat after a scheduling change with the same fixtures. Test gateway behavior separately.

## First test the cheaper alternative

Compare the current batch setting with the existing relative prefill setting on the same build. Do not change the chunk schedule. Use the four rows in overlaps.csv as synthetic input sizes and arrival offsets; they are wall-clock estimates, not proof of remaining tokens. For each, try a cold and primed edit. Swap the two queue classes in both directions and include equal-class controls. Do not assume the historic classes. Check that changing only labels does not silently change the prefix or work measured.

At each safe boundary record a local per-request sequence number, elapsed time, actual remaining work, bank availability, save acknowledgement, next selection, first content, resume position, and completion or cancellation. No request text. Compare the two-job runs to the same edit alone. Expect delay to track the next boundary plus save/restore and isolated edit work, not the rest of the document. If the long read already finished, a save was impossible, or the edit was not yet queued, the run cannot prove the handoff. If it saved for the edit and immediately chose itself instead, reject that policy. Recheck progress with repeated arrivals and with a disconnect.

If the existing mode passes across classes without breaking streaming, progress or parity, no replacement scheduler is needed. If it fails, change only the decision proved wrong, then repeat. See [the design](../shared-model/essence.md).

### Pre-change picker evidence

A CPU-only check on ab61e59 exercised the actual `slice::pick_ready`, `first_interactive` and `pick_next` functions in the order used by `pop_next` (SJF on, no overdue or held requests). The hypothetical queue was [edit, just parked reader], both before first content, with [each observed edit length, 20,000] uncached tokens. Every edit exceeded the 1,024 ready cutoff, but every edit plus the default 1,024 relative margin was smaller than the reader's remainder. Those are two different comparisons.

Of four lengths × four class assignments, all four cases with a batch edit and interactive reader picked the long reader again. The other 12 picked the edit. This isolates an ordering conflict, not a historical diagnosis: no engine, save or real delay was simulated. The live trial must establish whether the checkpoint was actually possible and whether the choice persists once re-estimated.

## Fixtures

0. Example from [the observed collisions](baseline.md). Start a fresh ~35.4k-token synthetic read; at +18.5 s submit a ~1,113-token edit with no cached prefix. Repeat with that edit primed, and run both edits alone. Record actual uncached lengths and whether the read had finished by arrival. If the warm prefix was evicted, record a cache miss, not a warm result. Use the same budgets, isolation and repeats below.
1. Prepare three synthetic chats with different instructions, 2k, 4k and 12k tokens of background and distinct facts to recall. Give the editor a ~1.4k stable prefix and a short change request. Ask for one exact replacement line. Check each chat's own fact and absence of the other fixtures' unique markers; check the line without executing it. A fact check is not a judgment on conversational quality.
2. Generate a ~24k-token synthetic meeting with one decision and one reversal. Require the final owner and date. No real data. No 80k load at first: its cold read alone may exceed the gateway deadline. A synthetic inbox can later replace the meeting with the same input budget.
3. Run five standalone controls, then the four short owners together, then the four with the reader. Start every condition from equivalent empty caches, prime only the short prefixes needed, and record priming separately. Use the same fixed inputs, greedy settings and caps throughout. Repeat three times, alternating control and mixed order. Do not let a previous run prime the transcript.
4. Start the reader at zero, then send one turn per short owner at +1 s, +5 s and +9 s (same offsets in controls). Replay fixed follow-ups, not divergent generated histories. Serialize each owner's turns; record both intended and actual send times so a busy owner cannot hide a missed turn. Keep the reader running to completion. No retries.
5. Separately test a writer: trigger a fresh short turn on the first content event of a long answer, confirming more output followed the trigger. Do not pool this with read trials. Give that writer up to 512 tokens and record actual length.
6. Cap each chat at 96 generated tokens, edit at 64, reader at 128; 90 s per request, 180 s per condition including priming. A timeout counts even if the server later finishes. Confirm a drained server before the next condition.

## Evidence

Use Tessera's model service with a fixed test-only Provider per owner, bound to one allowed non-production loopback address. The provider sends the owner header, streams internally and records content timestamps and cache usage beside the call before returning the normal text and usage. No new service methods. Reject redirects. Use a monotonic clock. No tool use or saved content. Compare output bytes in memory, separately from fixture correctness.

Report every trial by owner: attempted and missed turns, first content, longest stream gap, completion time, new and reused tokens, correct completions/minute from condition zero through the last terminal event, excluding priming, and any parity failures. Missing usage is unknown. Record first-chunk and yield events on the test server to prove phase overlap; if the trace cannot establish it, report inconclusive. A greedy byte mismatch blocks adoption even when the fixture check passes; investigate it separately. Distinguish time spent reading from writing. Keep failures in denominators.

If short turns slow down only with the reader, investigate reader handoff and cache eviction before batching writers. If the reader never finishes, faster chat is not a win. This trial tests five streams on one engine, not a capacity ceiling or the value of a particular agent.
