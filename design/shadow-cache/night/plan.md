# Overnight cache and concurrency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkboxes.

**Goal:** Compare background scheduling and admission strategies without using the live executor.

**Architecture:** Isolated CPU kernels consume deterministic synthetic events and relative arrival times. One local observer counts numeric fields and supplies timing only. Each hourly result is immutable; the closing report separates real demand from hypotheses.

**Tech Stack:** Node 26, TypeScript, Python standard library, local detached process.

**Spec:** design/shadow-cache/night/essence.md

## Global Constraints

No server changes, external services, private text or IDs in evidence, no active requests. Single low-priority job, bounded capture and execution. All dates ET (UTC-05:00). One local run 2026-12-23 22:00 through 2026-12-24 04:00 plus closing analysis, stop by 04:20. No inference around the morning desk.

## Review Focus

Independent arms. A cold start must not vote twice; never count a stopped reader as fast. Unknown checkpoint is not necessarily new text. No combined score. Inspect synthetic cost assumptions and missing observations before using comparisons.

## Task 1 — scripts/lane-checks/night-cache.ts and night-cache.test.ts

- [x] Red: paired controls must conserve work across resets, fallback, scan and phase switch.
- [x] Green: export cacheSweep(seed:number) returning JSON-safe aggregate rows, comparable budgets and a held-out phase. Compare against shadow.ts for both existing controls.
- [x] Check via node --test scripts/lane-checks/night-cache.test.ts and review before local commit.

## Task 2 — scripts/lane-checks/night-queue.ts and night-queue.test.ts

- [x] Red: deterministic single executor conserves work, accounts for swap overhead, distinguishes starvation and completion.
- [x] Green: export queueSweep(arrivalsMs:number[]) returning JSON-safe aggregate rows. Observed first five minutes, synthetic matched bursts and sustained pressure. No trace copied to output.
- [x] Check via node --test scripts/lane-checks/night-queue.test.ts and review before local commit.

## Task 3 — scripts/lane-checks/night.ts, night.py and tests

- [x] Red: count boundaries, bad/absent data, scope, schedule, private output, timeout and one-shot claims. Prove six rounds and closing output on a short synthetic clock.
- [x] Green: existing local log only; fixed timestamps and bounded reads. Open observation at 22:00 and run a fresh CPU replay at each hour-end, publish hourly totals and a morning comparison. No request content on disk.
- [x] Check with Python unittest, full lane Node tests, ESM type-check, review, commit selected paths. Rehearse six accelerated windows.
- [x] Pinned 27300a1, matched both preview tables and verified the detached process separately at 13:38:24 ET (UTC-05:00). Overnight results pending.
