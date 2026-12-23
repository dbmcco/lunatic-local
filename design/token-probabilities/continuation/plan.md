# Scored continuation Implementation Plan
> Test first in the existing isolated worktree; use the existing supervised release process.

**Goal:** Make the supplied string the end of the prompt.
**Architecture:** Remove the partial message before normal chat framing. Append only its ordinary BPE tokens.
**Tech Stack:** Rust, native Qwen4, existing HTTP logprobs.

## Global Constraints
No new inference backend or public submission. Preserve all unflagged traffic and both frozen night observers.

## Review Focus
Compare token IDs with the nonthinking prompt plus literal input. Require stable output and score indexing across changed prefixes.

### Task 1: Contract and renderer
- [x] Test whitespace, ordinary markers, prior turns, empty prefix, incompatible requests and default-off. Run serve library tests red.
- [x] Implement in crates/serve/src/http.rs; run CPU and Metal-enabled tests. Check diff and commit.
### Task 2: Live qualification
- [x] Build isolated release and verify signature. Test pinned launcher and rollback, drain, deploy and verify.
- [x] Check the two examples, empty prefix, long prefix and a forced non-argmax step, with independent raw-prompt controls. Verify supervisor and unchanged observers.
