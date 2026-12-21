# Mixed lane Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Verify the short-read handoff, then measure the mixed workload without touching production.

**Architecture:** First exercise the real pick order on CPU. A synthetic client exercises the server separately through Tessera. Change scheduling only on evidence, and do not change the live launch mode.

**Tech Stack:** Rust, Node 24 TypeScript, Tessera kernel + model, Metal only for isolated runs.

**Spec:** design/{shared-model,mixed-lane}/essence.md and design/mixed-lane/trial.md

## Global Constraints

Synthetic only. No port 8099, production target, other providers, restart, real inputs, content logs or push. Preserve chunks and token parity. Use an isolated GPU or report missing evidence, never treat mock measurements as real.

## Review Focus

- A parked interactive reader takes the turn it gave away.
- Empty streams or failed calls counted as fast successes.
- Short inputs may be cold and above 1,024 tokens.
- A cancelled client leaves a stalled stream or a leaked pin.
- A trial could target production through a redirect or an unsafe default.

### Task 1: Replay the observed read collisions

**Files:** crates/serve/src/lib.rs, crates/serve/src/slice.rs as needed.
**Interfaces:** extract CPU pick over batch flags, remaining work, slice states and waiting ages. Reuse existing pick helpers.

- [ ] Test all 4 observed lengths × 4 classes after a relative handoff: `assert_eq!(picked, Some(0))` for [edit, requeued reader] with 20,000 tokens remaining. Check old mode, writer/hold, cancelled and aged work separately.
- [ ] Run `cargo test --locked --features metal -p serve --lib`, record baseline failures. Repair only the proven mismatch in the relative mode. Keep existing writer safeguards.
- [ ] Repeat, review diff, commit only tested code.

### Task 2: Trial client (independent)

**Files:** scripts/lane-checks/{stream-provider,mixed}.ts and adjacent .test.ts files.
**Interfaces:** test-only Tessera provider, fixed local endpoint and owner, content events and usage; runner as in trial.md.

- [ ] Fail tests first for unsafe destination, redirect, abort, empty content, bad answer, gaps and dropped/late turns.
- [ ] Implement synthetic scenarios; test with local fakes via `node --test scripts/lane-checks/*.test.ts`. No live inference in unit tests.
- [ ] Check budgets, actual arrivals, separate cold/warm controls and no output text persisted. Commit reviewed client.

### Task 3: Evidence

**Files:** design/mixed-lane/results.md.
- [ ] Check isolation and capacity before running. Compare batch, relative and any candidate on identical fixtures where safe. Confirm interruption vs mere overlap. If no isolated GPU is available, record the unrun comparisons.
- [ ] Run both suites, independently review changes, document measurements and limitations, commit locally.
