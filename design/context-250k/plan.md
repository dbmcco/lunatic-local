# 250k trial implementation plan
Goal: distinguish usable context from possible allocation and from caller caps. No live trial during the soak.
Use the existing Qwen4 template and tokenizer in a CPU example; use Tessera and the existing stream test provider for isolated hardware calls only. Test with the vocabulary on disk and with recorded shapes of synthetic streams, not real traffic.

1. crates/serve/examples/context_register.rs — red: missing CPU example. Test 120k and 250k after chat wrapping; exact prefix lengths, three unique keys and a fixed-length correction. CPU validation only.
2. scripts/lane-checks/context.test.ts then context.ts — red: missing runner. Prove no network on prepare, reject wrong server and count drift, verify controls, overlap, timeouts, stale answer detection and per-turn usage with mocked SSE. Bound sends and cancel siblings on transport failure. No pasted prompt or answer.
3. Check both sizes without loading another model. Run tokenizer tests, portable server tests and lane checks. Compile the exact candidate separately from production, check its estimate. Review. Document commands, measured limits and what remains untested.
4. Only in a coordinated exclusive window after the soak: use a fresh process per condition, watch memory and bystander costs. Restore the unchanged service after trials. Do not widen client defaults until evidence from the actual route supports it.

Review amendment: the independent model identified template drift and contention confounding. Exact reported prompt counts, not tolerance. Include an isolated 250k case as well as the matched mixed cases. Do not infer a cause from timings alone.
