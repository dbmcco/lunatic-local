# Six additional comparisons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkboxes.

**Goal:** Give each proposed optimization a counterexample and a paired control, then run them alongside tonight's original experiment.

**Architecture:** Independent kernels share only a numeric experiment contract. A separate local operator supplies 12 five-minute arrival windows per hour, validates results and publishes a private report.

**Tech Stack:** Python standard library, Node 26 native TypeScript and locked offline Rust, no default GPU features.

**Spec:** design/shadow-cache/plus/essence.md

## Global Constraints

No changes under target/night-1223/run. Local-only, one low priority CPU task at a time for the nightly companion, no GPU models or production requests. Six hours starting 22:00 ET (UTC-05:00) on 23 Dec 2026; cutoff 04:20 ET (UTC-05:00) next morning. Aggregate rows only.

## Review Focus

Causal predictors, no reading future tokens on the candidate path, costs that include failures and recovery, identical inputs per pair. No absolute performance claims from simulated work.

## Tasks

- [x] 1. scripts/lane-checks/extra_admission.ts: chronological reuse model vs fixed policies. Prove no peeking, admission under tight budgets, losses as well as wins. Run node --test on its test.
- [x] 2. scripts/lane-checks/extra_batch.py: ragged decode vs serial. Prove service, late and tied arrivals, no free batch gain and final drain. Local unittest.
- [x] 3. scripts/lane-checks/extra_decode.py: draft verification. Test all wrong, perfect, partial, short tail and correction, validate output token for token. Local unittest.
- [x] 4. crates/serve/examples/overlap_cpu.rs: run real tokenization in overlap with mocked device delay. Assert exact parity, bounded work, locked CPU-only build and matched warm paths.
- [x] 5. scripts/lane-checks/extra_prefill.py and extra_tier.py: replay controls and adverse conditions, verify byte round trips and cleanup. Local unittest.
- [x] 6. scripts/lane-checks/extra_main.py: isolate timed rounds, enforce six comparable results, dry-run all six with compressed clock. Review changes, run combined tests and commit only experiment paths.
- [ ] 7. Stage and verify pinned copy, arm once, check both observer processes independently. No operator launched from a mutable build.

For each unit write and run the failing test first, implement, run again, inspect the diff and retain local evidence.
