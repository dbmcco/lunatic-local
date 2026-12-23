# Token probabilities Implementation Plan
> Execute test first in the existing isolated trial/context-500k worktree.

**Goal:** Opt-in OpenAI-compatible content scores for buffered Qwen4 text replies.
**Architecture:** Extend the existing single-step path only on request. Project scores onto parser-owned token positions; no re-tokenizing or replaying answers.
**Tech Stack:** Rust, serde_json, existing Metal/Vulkan Qwen4.

## Global Constraints
Offline CPU tests, no live server change or extra GPU load. Keep the overnight runs frozen.

## Review Focus
Raw logits vs filtered sampling, restored first token, cancellation, hidden tokens, bytes, disabled path.

### Task 1: Arithmetic
- [x] Write failing distribution tests in crates/serve/src/logprobs.rs; run cargo test -p serve --lib logprobs.
- [x] Implement full log softmax, chosen and top-k. Check ties, extreme scores and malformed input. Rerun.
### Task 2: Generation
- [x] Test request-scoped capture with stop and resumed token boundaries; verify red.
- [x] Wire crates/model/src/qwen4_gpu.rs and crates/serve/src/lib.rs; keep normal speculation untouched. Check Metal build and tests.
### Task 3: Transport
- [x] Test flags, unsupported combinations and actual tokenizer projection in crates/serve/src; verify red.
- [x] Wire http.rs and qwen4_chat.rs, run offline suites and verify emitted JSON.
- [x] Review against the card, record hardware limits, commit only scoped paths locally.
