# Essence: Six ways to avoid waiting on one executor
PROVISIONAL

## Asked
- “let's build those too and run them as well.” Extend tonight's evals to speculative background prefill, CPU/GPU pipelining, continuous batching, tiered memory, predictive admission and speculative decoding.

## Does
Run six paired CPU experiments now and hourly beside the existing night, isolating what the Mac actually performs from what still needs a device trial.

## Maths
- prefill: common prefix is an upper bound; earn only complete, compatible checkpoints available before use. Debit abandoned work and foreground blocking, not just saved time.
- pipeline: time real Qwen tokenizer and prefix comparison with and without overlap against a sleeping device stand-in, checking identical token sequences. Alternate order.
- batching: ragged sequences join and leave between ticks. Hold arrivals, output lengths and modeled service costs fixed within each comparison. Measure wait, throughput and tail, including drain.
- tiers: round-trip bounded synthetic state from RAM and compressed or raw files, account for encode, write, read and restore; verify equality. Filesystem caching is not SSD throughput.
- admission: learn reuse from prior returns only, compare equal budgets, separate training and later scoring. Predict before observing, including phase changes and retired readers.
- decode: deterministic toy target verifies draft blocks. Accept longest correct run, commit correction or bonus once. Compare exact output and serial costs across acceptance and verifier assumptions.

## Blocks
- have shadow: compatible checkpoint accounting and prior controls, scripts/lane-checks/shadow.ts and night-cache.ts.
- have night: schedule, observation, private publication and local clock, scripts/lane-checks/night.py and night_report.py.
- have tokenizer: crates/tokenizer and serve Qwen4 chat framing used by context_register.rs.
- have runtime: bundled Python and Node standard libraries only. Tessera register checked. No service, inference or external code.

## Decides
- person scope: requested six experiments tonight. No new production cutover.
- model research: I choose scenarios and evaluate evidence. A local fitted statistical predictor owns candidate reuse estimates, never a semantic agent label or serving rule.
- code accounting: timestamps, ancestry, bytes, comparison, arithmetic, aggregation, deterministic fixtures, bounds and checks only. Inputs are synthetic traces and relative arrival times in memory.
- policy isolation: six closed windows, no missed work silently converted to a win, no serving effect or automatic promotion. Each comparison has its own control; no joint speedup.

## Language
Window × seed × experiment × assumption × control/candidate, returning evidence in explicit units and correctness checks.

## Forbids
- No second model, Metal work, production request, deployment, restart, prompt capture, caller identity, saved token sequence, persistent model state, editing the already armed run, or unscheduled retries.
- No calling short gaps verified GPU idle, nominal timings measured device latency, toy equivalence model correctness, or warm filesystem speed physical disk speed.

## Example
```
replay(5-minute offsets, 200k reader, exact-prefix vs early edit)
verify(8 draft tokens, toy target, mismatch then correction) == greedy(target)
```
