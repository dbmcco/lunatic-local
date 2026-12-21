# Mixed specialist trial • proposed, not run

The first question is whether a new long read stalls three warm conversations and repeated small edits. Don't build mail access or a transcript product to find out.

## Controlled run

Use an isolated instance, never the serving port or production target, with the same Qwen4 weights, 131072 context, eight banks, 16-token decode slices, batch read preemption and no competing GPU load. Match the remaining flags in ../caller-identity/HANDOFF.md §2. Banks hold prompts; one GPU operation runs at a time. Record version, hardware and flags. No automatic route to another model. Compare current scheduling first, then repeat after a scheduling change with the same fixtures. Test gateway behavior separately.

0. First reproduce [the observed collision](baseline.md). Start a fresh ~35.4k-token synthetic read; at +18.5 s submit a ~1,113-token edit with no cached prefix. Repeat with that edit primed, and run both edits alone. Record actual uncached lengths and whether the read had finished by arrival. If the warm prefix was evicted, record a cache miss, not a warm result. Use the same budgets, isolation and repeats below.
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
